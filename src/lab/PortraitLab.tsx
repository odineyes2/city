// 실험: 3D 프로필 사진. 주소 끝에 ?lab=portrait 로 연다(게임과 분리, 이 화면만 따로 불러온다).
// 공개 샘플 VRM(pixiv, VRM Public License 1.0 · docs/assets/LICENSES.md)에 게임과 같은 색표(피부·머리·역할 옷)를 입혀
// 가슴 위 사진을 찍는다. 게임 안 2D 인물·SVG 초상화와 같은 사람으로 보이는지, 휴대폰에서 얼마나 걸리는지 확인한다.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, type VRM } from "@pixiv/three-vrm";
import { HAIRS, SKINS, UNIFORM } from "../game/building/residentLook";
import ResidentPortrait, { BACKDROP } from "../game/building/ResidentPortrait";
import type { Role } from "../model";
import "./lab.css";

const MODEL = "/lab/sample-avatar.vrm";
const ROLES: Role[] = ["farmer", "engineer", "scavenger", "guard"];
const ROLE_NAMES: Record<Role, string> = { farmer: "농부", engineer: "기술자", scavenger: "회수자", guard: "경비" };
type Mood = "happy" | "calm" | "low" | "hurt";
const MOODS: { id: Mood; name: string; morale: number; injured: boolean }[] = [
  { id: "happy", name: "밝음", morale: 80, injured: false },
  { id: "calm", name: "보통", morale: 55, injured: false },
  { id: "low", name: "침울", morale: 25, injured: false },
  { id: "hurt", name: "부상", morale: 55, injured: true },
];
interface Look {
  skin: number;
  hair: number;
  role: Role;
  mood: Mood;
}
/** 사진 크기(CSS 픽셀 기준, 실제는 2배) — 지금 초상화 비율(120:136)과 같게 */
const SHOT_W = 120,
  SHOT_H = 136,
  SCALE = 2;

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

/** 텍스처를 회색조로 바꾼다(밝기 평균을 맞춰 두고, 재질 색으로 원하는 색을 입힌다) */
function grayTexture(src: THREE.Texture): THREE.Texture | null {
  const img = src.image as CanvasImageSource & { width: number; height: number };
  if (!img || !img.width) return null;
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height),
    d = data.data;
  let sum = 0,
    count = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    count++;
  }
  // 평균 밝기를 230 근처로 끌어올려, 곱하는 색이 거의 그대로 나오게 한다
  const k = count ? 230 / (sum / count) : 1;
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.min(255, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * k);
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  g.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = src.flipY;
  t.colorSpace = src.colorSpace;
  t.wrapS = src.wrapS;
  t.wrapT = src.wrapT;
  t.needsUpdate = true;
  return t;
}

type Tintable = THREE.Material & {
  color?: THREE.Color;
  shadeColorFactor?: THREE.Color;
  map?: THREE.Texture | null;
  shadeMultiplyTexture?: THREE.Texture | null;
};

/** 재질 무리: 피부·머리·옷(상의). 이름은 VRoid 규칙(…_SKIN, …_HAIR, Tops_…) */
function groupMaterials(vrm: VRM) {
  const groups = { skin: [] as Tintable[], hair: [] as Tintable[], tops: [] as Tintable[] };
  vrm.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Tintable[]) {
      const n = m.name;
      const list = /_SKIN/.test(n) ? groups.skin : /_HAIR/.test(n) ? groups.hair : /^Tops_/.test(n) ? groups.tops : null;
      if (!list || list.includes(m)) continue;
      // 처음 한 번: 원래 텍스처를 회색조로 바꿔 둔다
      if (m.map && !m.userData.gray) {
        const gmap = grayTexture(m.map);
        if (gmap) m.map = gmap;
        if (m.shadeMultiplyTexture) {
          const gs = grayTexture(m.shadeMultiplyTexture);
          if (gs) m.shadeMultiplyTexture = gs;
        }
        m.userData.gray = true;
        m.needsUpdate = true;
      }
      list.push(m);
    }
  });
  return groups;
}

function tint(list: Tintable[], color: number, shade = 0.72) {
  const c = new THREE.Color(hex(color));
  for (const m of list) {
    m.color?.copy(c);
    m.shadeColorFactor?.copy(c).multiplyScalar(shade);
  }
}

/** 가슴 위 사진용 자세: 팔을 내리고 고개를 살짝 */
function pose(vrm: VRM) {
  const bone = (n: Parameters<NonNullable<VRM["humanoid"]>["getNormalizedBoneNode"]>[0]) =>
    vrm.humanoid?.getNormalizedBoneNode(n);
  const l = bone("leftUpperArm"),
    r = bone("rightUpperArm");
  if (l) l.rotation.z = -1.2;
  if (r) r.rotation.z = 1.2;
  const head = bone("head");
  if (head) head.rotation.set(0.04, -0.12, 0);
}

function applyMood(vrm: VRM, mood: Mood) {
  const e = vrm.expressionManager;
  if (!e) return;
  for (const n of ["happy", "sad", "relaxed", "angry", "surprised"]) e.setValue(n, 0);
  if (mood === "happy") e.setValue("happy", 0.65);
  if (mood === "calm") e.setValue("relaxed", 0.25);
  if (mood === "low") e.setValue("sad", 0.6);
  if (mood === "hurt") {
    e.setValue("sad", 0.35);
    e.setValue("angry", 0.25);
  }
}

export default function PortraitLab() {
  const host = useRef<HTMLDivElement>(null),
    three = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      vrm: VRM;
      groups: ReturnType<typeof groupMaterials>;
    } | null>(null),
    [look, setLook] = useState<Look>({ skin: 0, hair: 1, role: "engineer", mood: "happy" }),
    [status, setStatus] = useState("모델을 불러오는 중…"),
    [stats, setStats] = useState<{ load: number; size: number; tris: number } | null>(null),
    [shots, setShots] = useState<{ src: string; look: Look; ms: number }[]>([]),
    [busy, setBusy] = useState(false);

  // 처음 한 번: 장면을 만들고 모델을 불러온다
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(SCALE);
    renderer.setSize(SHOT_W * 2, SHOT_H * 2);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.position.set(0.6, 1.2, 1.4);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(18, SHOT_W / SHOT_H, 0.05, 20);
    const t0 = performance.now();
    let size = 0;
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    let disposed = false;
    loader.load(
      MODEL,
      (gltf) => {
        if (disposed) return;
        const vrm = gltf.userData.vrm as VRM;
        scene.add(vrm.scene); // VRM 1.0은 +Z가 정면이라 그대로 카메라(+Z 쪽)를 본다
        pose(vrm);
        vrm.update(0);
        // 머리 높이에 맞춰 가슴 위로 잡는다
        const head = vrm.humanoid?.getNormalizedBoneNode("head");
        const p = new THREE.Vector3();
        head?.getWorldPosition(p);
        // 머리 꼭대기부터 가슴까지 들어오게(지금 초상화 구도)
        camera.position.set(p.x, p.y + 0.04, p.z + 1.75);
        camera.lookAt(p.x, p.y - 0.06, p.z);
        const groups = groupMaterials(vrm);
        three.current = { renderer, scene, camera, vrm, groups };
        renderer.render(scene, camera);
        setStats({
          load: Math.round(performance.now() - t0),
          size,
          tris: renderer.info.render.triangles,
        });
        setStatus("");
      },
      (e) => {
        size = e.total || e.loaded;
        if (e.total) setStatus(`모델을 불러오는 중… ${Math.round((e.loaded / e.total) * 100)}%`);
      },
      () => setStatus("모델을 불러오지 못했습니다."),
    );
    return () => {
      disposed = true;
      three.current = null;
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  /** 지금 외모를 입혀 한 번 그린다 */
  const render = (l: Look) => {
    const t = three.current;
    if (!t) return;
    tint(t.groups.skin, SKINS[l.skin], 0.88);
    tint(t.groups.hair, HAIRS[l.hair], 0.6);
    tint(t.groups.tops, UNIFORM[l.role], 0.7);
    applyMood(t.vrm, l.mood);
    t.vrm.update(0);
    t.renderer.render(t.scene, t.camera);
  };
  useEffect(() => {
    render(look);
  }, [look, stats]);

  /** 역할 배경 위에 3D 그림을 얹어 사진(PNG)으로 */
  const shoot = (l: Look) => {
    const t = three.current;
    if (!t) return null;
    const t0 = performance.now();
    render(l);
    const c = document.createElement("canvas");
    c.width = SHOT_W * SCALE;
    c.height = SHOT_H * SCALE;
    const g = c.getContext("2d")!;
    const [top, bottom] = BACKDROP[l.role];
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(t.renderer.domElement, 0, 0, c.width, c.height);
    return { src: c.toDataURL("image/png"), look: l, ms: Math.round(performance.now() - t0) };
  };
  const shootOne = () => {
    const s = shoot(look);
    if (s) setShots((list) => [s, ...list].slice(0, 24));
  };
  const shootMany = async () => {
    setBusy(true);
    const out: { src: string; look: Look; ms: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const l: Look = {
        skin: Math.floor(Math.random() * SKINS.length),
        hair: Math.floor(Math.random() * HAIRS.length),
        role: ROLES[Math.floor(Math.random() * ROLES.length)],
        mood: MOODS[Math.floor(Math.random() * MOODS.length)].id,
      };
      const s = shoot(l);
      if (s) out.push(s);
      await new Promise((r) => setTimeout(r, 0));
    }
    setShots((list) => [...out, ...list].slice(0, 24));
    render(look);
    setBusy(false);
  };
  const avg = shots.length ? Math.round(shots.reduce((n, s) => n + s.ms, 0) / shots.length) : 0;
  const mood = MOODS.find((m) => m.id === look.mood)!;

  return (
    <main className="lab">
      <header>
        <span>EXPERIMENT · 3D PORTRAIT</span>
        <h1>3D 프로필 사진 실험</h1>
        <p>
          게임과 같은 색표(피부 4·머리 5·역할 옷)를 공개 샘플 모델에 입혀 사진을 찍어요. 오른쪽은 지금 게임의 SVG
          초상화예요. 같은 사람처럼 보이는지, 찍는 데 얼마나 걸리는지 확인하는 화면이에요.
        </p>
      </header>
      <section className="lab-stage">
        <div className="lab-compare">
          <figure>
            <div className="lab-3d" style={{ background: `linear-gradient(180deg, ${BACKDROP[look.role][0]}, ${BACKDROP[look.role][1]})` }}>
              <div className="lab-canvas" ref={host} />
              {status && <span className="lab-status">{status}</span>}
            </div>
            <figcaption>3D (실시간)</figcaption>
          </figure>
          <figure>
            <ResidentPortrait
              id="lab"
              name="비교"
              gender="female"
              role={look.role}
              look={{ skin: look.skin, hair: look.hair, style: "long" }}
              morale={mood.morale}
              injured={mood.injured}
              size={SHOT_W * 2}
            />
            <figcaption>지금 SVG 초상화</figcaption>
          </figure>
        </div>
        <div className="lab-controls">
          <label>피부</label>
          <div className="lab-swatches">
            {SKINS.map((c, i) => (
              <button key={c} aria-pressed={look.skin === i} style={{ background: hex(c) }} onClick={() => setLook({ ...look, skin: i })} aria-label={`피부 ${i + 1}`} />
            ))}
          </div>
          <label>머리색</label>
          <div className="lab-swatches">
            {HAIRS.map((c, i) => (
              <button key={c} aria-pressed={look.hair === i} style={{ background: hex(c) }} onClick={() => setLook({ ...look, hair: i })} aria-label={`머리색 ${i + 1}`} />
            ))}
          </div>
          <label>역할(옷 색·배경)</label>
          <div className="lab-chips">
            {ROLES.map((r) => (
              <button key={r} aria-pressed={look.role === r} onClick={() => setLook({ ...look, role: r })}>
                {ROLE_NAMES[r]}
              </button>
            ))}
          </div>
          <label>표정(사기·부상)</label>
          <div className="lab-chips">
            {MOODS.map((m) => (
              <button key={m.id} aria-pressed={look.mood === m.id} onClick={() => setLook({ ...look, mood: m.id })}>
                {m.name}
              </button>
            ))}
          </div>
          <div className="lab-actions">
            <button className="primary" disabled={!stats || busy} onClick={shootOne}>
              사진 찍기
            </button>
            <button disabled={!stats || busy} onClick={shootMany}>
              {busy ? "찍는 중…" : "무작위 10명 찍기"}
            </button>
          </div>
          {stats && (
            <p className="lab-stats">
              모델 {(stats.size / 1024 / 1024).toFixed(1)}MB · 불러오기 {stats.load}ms · 삼각형 {stats.tris.toLocaleString()}개
              {shots.length > 0 && ` · 사진 한 장 평균 ${avg}ms`}
            </p>
          )}
        </div>
      </section>
      {shots.length > 0 && (
        <section className="lab-shots">
          <h2>찍은 사진 · {shots.length}장</h2>
          <div>
            {shots.map((s, i) => (
              <figure key={i}>
                <img src={s.src} alt="" width={SHOT_W} height={SHOT_H} />
                <figcaption>
                  {ROLE_NAMES[s.look.role]} · {MOODS.find((m) => m.id === s.look.mood)!.name} · {s.ms}ms
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      <footer>
        모델: VRM 공개 샘플 (c) 2022 pixiv Inc. · VRM Public License 1.0 · 실험용 임시 애셋 · 성별·머리 모양은 아직
        모델 하나라 바꿀 수 없어요.
      </footer>
    </main>
  );
}
