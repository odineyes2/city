// 실험: 3D 프로필 사진. 주소 끝에 ?lab=portrait 로 연다(게임과 분리, 이 화면만 따로 불러온다).
// 공개 샘플 VRM(여성: pixiv · VRM Public License 1.0, 남성: VRoid CC0 · docs/assets/LICENSES.md)에
// 게임과 같은 색표(피부·머리·역할 옷)를 입혀 가슴 위 사진을 찍는다.
// 게임 안 2D 인물·SVG 초상화와 같은 사람으로 보이는지, 휴대폰에서 얼마나 걸리는지 확인한다.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import { HAIRS, SKINS, UNIFORM } from "../game/building/residentLook";
import ResidentPortrait, { BACKDROP } from "../game/building/ResidentPortrait";
import type { Gender, Role } from "../model";
import "./lab.css";

const MODELS: Record<Gender, string> = {
  female: "/lab/sample-avatar.vrm",
  male: "/lab/sample-avatar-male.vrm",
};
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
  gender: Gender;
  skin: number;
  hair: number;
  role: Role;
  mood: Mood;
}
/**
 * 사진 크기(CSS 픽셀 기준) — 지금 초상화 비율(120:136)과 같게. SCALE배로 저장한다(기본 2).
 * 주소에 &shot=7 처럼 주면 크게 찍는다(AI 다시 그리기용 밑그림: 7이면 840×952).
 */
const SHOT_W = 120,
  SHOT_H = 136,
  SCALE = Math.min(10, Math.max(2, Number(new URLSearchParams(location.search).get("shot")) || 2));

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

type Tintable = THREE.Material & {
  color?: THREE.Color;
  shadeColorFactor?: THREE.Color;
  map?: THREE.Texture | null;
};

/**
 * 텍스처에서 가장 많이 쓰인 색(바탕색). 얼굴 그림에는 입술·홍조·빈 공간 같은 다른 색이 섞여 있어
 * 평균을 쓰면 실제 피부색과 어긋난다. 색을 묶음으로 세어 가장 큰 묶음의 평균을 쓴다(선형 색 공간).
 */
function dominantColor(tex: THREE.Texture | null | undefined): THREE.Color {
  const img = tex?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!img || !img.width) return new THREE.Color(1, 1, 1);
  const w = Math.min(128, img.width),
    h = Math.max(1, Math.round((img.height * w) / img.width));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i],
      gg = d[i + 1],
      b = d[i + 2];
    // 거의 검은·흰 빈 공간은 빼고, 16단계로 묶는다
    if (r + gg + b < 60 || r + gg + b > 735) continue;
    const key = ((r >> 4) << 8) | ((gg >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += gg;
    e.b += b;
    buckets.set(key, e);
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
  if (!best) return averageColor(tex);
  return new THREE.Color().setRGB(best.r / best.n / 255, best.g / best.n / 255, best.b / best.n / 255, THREE.SRGBColorSpace);
}

/** 텍스처의 평균 색(불투명한 부분만, 선형 색 공간) */
function averageColor(tex: THREE.Texture | null | undefined): THREE.Color {
  const img = tex?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!img || !img.width) return new THREE.Color(1, 1, 1);
  // 작게 줄여서 평균을 낸다(빠르게)
  const w = Math.min(128, img.width),
    h = Math.max(1, Math.round((img.height * w) / img.width));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  let r = 0,
    gg = 0,
    b = 0,
    n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    r += d[i];
    gg += d[i + 1];
    b += d[i + 2];
    n++;
  }
  if (!n) return new THREE.Color(1, 1, 1);
  return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
}

/** 텍스처를 회색조로(밝기 평균을 230 근처로 맞춰 곱하는 색이 거의 그대로 나오게) */
function grayTexture(src: THREE.Texture): THREE.Texture | null {
  const img = src.image as (CanvasImageSource & { width: number; height: number }) | undefined;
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
  const k = count ? 230 / Math.max(1, sum / count) : 1;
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

/**
 * 색 입히기 두 방식:
 * - ratio(피부): 원래 그림은 그대로 두고 "원래 평균 색 → 목표 색" 비율만큼 곱한다. 홍조·붉은 그림자가 살아 자연스럽다.
 * - gray(머리·옷): 그림을 회색조로 바꾸고 목표 색을 곱한다. 원래 색이 아주 달라도(짙은 남색 머리 등) 목표 색이 정확히 나온다.
 */
interface Part {
  m: Tintable;
  mode: "ratio" | "gray";
  avg: THREE.Color;
  base: THREE.Color;
  shade: THREE.Color | null;
}
function collectParts(vrm: VRM) {
  const parts = { skin: [] as Part[], hair: [] as Part[], tops: [] as Part[] },
    seen = new Set<THREE.Material>();
  vrm.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Tintable[]) {
      if (seen.has(m)) continue;
      seen.add(m);
      const n = m.name;
      const list = /_SKIN/.test(n) ? parts.skin : /_HAIR/.test(n) ? parts.hair : /Tops_/.test(n) ? parts.tops : null;
      if (!list) continue;
      const mode = list === parts.skin ? "ratio" : "gray";
      if (mode === "gray") {
        // 머리·옷: 그림(과 그림자 그림)을 회색조로 바꿔 둔다
        const tm = m as Tintable & { shadeMultiplyTexture?: THREE.Texture | null };
        if (tm.map) tm.map = grayTexture(tm.map) ?? tm.map;
        if (tm.shadeMultiplyTexture) tm.shadeMultiplyTexture = grayTexture(tm.shadeMultiplyTexture) ?? tm.shadeMultiplyTexture;
        m.needsUpdate = true;
      }
      // 그림의 바탕색 × 원래 재질 색 = 화면에 보이던 피부 바탕색(비율 방식의 기준). 얼굴·몸이 같은 목표로 맞춰진다
      const avg = dominantColor(m.map).multiply(m.color ?? new THREE.Color(1, 1, 1));
      list.push({ m, mode, avg, base: (m.color ?? new THREE.Color(1, 1, 1)).clone(), shade: m.shadeColorFactor?.clone() ?? null });
    }
  });
  return parts;
}
function tint(list: Part[], color: number, strength = 1) {
  const target = new THREE.Color(hex(color));
  for (const p of list) {
    if (p.mode === "gray") {
      // 회색조 그림 × 목표 색, 그림자는 조금 어둡게
      p.m.color?.copy(target);
      p.m.shadeColorFactor?.copy(target).multiplyScalar(0.62);
      continue;
    }
    // 채널마다 목표/원래 비율(너무 튀지 않게 제한), strength로 원래 색과 섞는다
    const k = (t: number, a: number) => {
      const ratio = Math.min(3, Math.max(0.15, t / Math.max(0.02, a)));
      return 1 + (ratio - 1) * strength;
    };
    const f = new THREE.Color(k(target.r, p.avg.r), k(target.g, p.avg.g), k(target.b, p.avg.b));
    p.m.color?.copy(p.base).multiply(f);
    if (p.shade && p.m.shadeColorFactor) p.m.shadeColorFactor.copy(p.shade).multiply(f);
  }
}

/** 가슴 위 사진용 자세: 팔을 내리고 고개를 살짝. VRM 0.x는 돌려 맞춘 만큼 팔 각도 부호가 반대 */
function pose(vrm: VRM) {
  const bone = (n: Parameters<NonNullable<VRM["humanoid"]>["getNormalizedBoneNode"]>[0]) =>
    vrm.humanoid?.getNormalizedBoneNode(n);
  const v0 = (vrm.meta as { metaVersion?: string } | undefined)?.metaVersion === "0",
    s = v0 ? -1 : 1;
  const l = bone("leftUpperArm"),
    r = bone("rightUpperArm");
  if (l) l.rotation.z = -1.2 * s;
  if (r) r.rotation.z = 1.2 * s;
  const head = bone("head");
  if (head) head.rotation.set(0.04, -0.12, 0);
}

function applyMood(vrm: VRM, mood: Mood) {
  const e = vrm.expressionManager;
  if (!e) return;
  for (const n of ["happy", "sad", "relaxed", "angry", "surprised"]) e.setValue(n, 0);
  // 샘플 모델의 표정은 세게 넣으면 눈이 찌그러지고 입이 크게 벌어진다. 살짝만 넣는다.
  if (mood === "happy") e.setValue("relaxed", 0.45);
  if (mood === "low") e.setValue("sad", 0.3);
  if (mood === "hurt") e.setValue("sad", 0.2);
}

interface Loaded {
  vrm: VRM;
  parts: ReturnType<typeof collectParts>;
  /** 카메라 위치·바라보는 곳(모델마다 키가 다르다) */
  eye: THREE.Vector3;
  target: THREE.Vector3;
  size: number;
  ms: number;
  tris: number;
}

export default function PortraitLab() {
  const host = useRef<HTMLDivElement>(null),
    stage = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null>(null),
    models = useRef<Partial<Record<Gender, Loaded>>>({}),
    loading = useRef<Partial<Record<Gender, Promise<Loaded | null>>>>({}),
    current = useRef<Gender | null>(null),
    [look, setLook] = useState<Look>({ gender: "female", skin: 0, hair: 1, role: "engineer", mood: "happy" }),
    [status, setStatus] = useState("모델을 불러오는 중…"),
    [ready, setReady] = useState<Partial<Record<Gender, Loaded>>>({}),
    [shots, setShots] = useState<{ src: string; look: Look; ms: number }[]>([]),
    [busy, setBusy] = useState(false);

  // 장면은 한 번만 만든다
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    // 미리보기 칸은 240×272, 그리는 해상도는 저장 크기(SCALE배) 이상
    renderer.setPixelRatio(Math.max(2, SCALE / 2));
    renderer.setSize(SHOT_W * 2, SHOT_H * 2);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    // 거의 정면에서 비춘다(옆에서 비추면 툰 음영 경계가 얼굴을 가로질러 왜곡처럼 보인다)
    const sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.position.set(0.25, 0.6, 2);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(18, SHOT_W / SHOT_H, 0.05, 20);
    stage.current = { renderer, scene, camera };
    return () => {
      stage.current = null;
      models.current = {};
      loading.current = {};
      current.current = null;
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  /** 성별 모델을 한 번만 불러온다 */
  const load = (gender: Gender) => {
    if (loading.current[gender]) return loading.current[gender]!;
    const t0 = performance.now();
    let size = 0;
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const p = new Promise<Loaded | null>((resolve) => {
      loader.load(
        MODELS[gender],
        (gltf) => {
          const s = stage.current;
          if (!s) return resolve(null);
          const vrm = gltf.userData.vrm as VRM;
          // VRM 0.x(남성 샘플)는 -Z가 정면이라 돌려 맞춘다. 1.0은 그대로
          VRMUtils.rotateVRM0(vrm);
          pose(vrm);
          vrm.update(0);
          vrm.scene.updateMatrixWorld(true);
          const head = vrm.humanoid?.getNormalizedBoneNode("head");
          const h = new THREE.Vector3();
          head?.getWorldPosition(h);
          // 머리 꼭대기부터 가슴까지(지금 초상화 구도)
          const loaded: Loaded = {
            vrm,
            parts: collectParts(vrm),
            eye: new THREE.Vector3(h.x, h.y + 0.04, h.z + 1.75),
            target: new THREE.Vector3(h.x, h.y - 0.06, h.z),
            size,
            ms: Math.round(performance.now() - t0),
            tris: 0,
          };
          models.current[gender] = loaded;
          setReady({ ...models.current });
          resolve(loaded);
        },
        (e) => {
          size = e.total || e.loaded;
          if (e.total) setStatus(`${gender === "male" ? "남성" : "여성"} 모델을 불러오는 중… ${Math.round((e.loaded / e.total) * 100)}%`);
        },
        () => {
          setStatus("모델을 불러오지 못했습니다.");
          resolve(null);
        },
      );
    });
    loading.current[gender] = p;
    return p;
  };

  /** 지금 외모를 입혀 한 번 그린다(성별이 바뀌면 모델을 갈아 끼운다) */
  const render = (l: Look) => {
    const s = stage.current,
      m = models.current[l.gender];
    if (!s || !m) return false;
    if (current.current !== l.gender) {
      const old = current.current ? models.current[current.current] : null;
      if (old) s.scene.remove(old.vrm.scene);
      s.scene.add(m.vrm.scene);
      current.current = l.gender;
    }
    tint(m.parts.skin, SKINS[l.skin], 1);
    tint(m.parts.hair, HAIRS[l.hair], 1);
    tint(m.parts.tops, UNIFORM[l.role], 1);
    applyMood(m.vrm, l.mood);
    m.vrm.update(0);
    s.camera.position.copy(m.eye);
    s.camera.lookAt(m.target);
    s.renderer.render(s.scene, s.camera);
    if (!m.tris) {
      m.tris = s.renderer.info.render.triangles;
      setReady({ ...models.current });
    }
    return true;
  };
  useEffect(() => {
    if (models.current[look.gender]) {
      setStatus("");
      render(look);
    } else {
      setStatus(`${look.gender === "male" ? "남성" : "여성"} 모델을 불러오는 중…`);
      void load(look.gender).then((m) => {
        if (m) {
          setStatus("");
          render(look);
        }
      });
    }
  }, [look]);

  /** 역할 배경 위에 3D 그림을 얹어 사진(PNG)으로 */
  const shoot = (l: Look) => {
    const s = stage.current;
    if (!s) return null;
    const t0 = performance.now();
    if (!render(l)) return null;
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
    g.drawImage(s.renderer.domElement, 0, 0, c.width, c.height);
    return { src: c.toDataURL("image/png"), look: l, ms: Math.round(performance.now() - t0) };
  };
  const shootOne = () => {
    const s = shoot(look);
    if (s) setShots((list) => [s, ...list].slice(0, 24));
  };
  const shootMany = async () => {
    setBusy(true);
    // 두 성별 모델을 미리 불러 둔다
    await Promise.all([load("female"), load("male")]);
    const out: { src: string; look: Look; ms: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const l: Look = {
        gender: Math.random() < 0.5 ? "female" : "male",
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
  const loaded = ready[look.gender];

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
              gender={look.gender}
              role={look.role}
              look={{ skin: look.skin, hair: look.hair, style: look.gender === "female" ? "long" : "short" }}
              morale={mood.morale}
              injured={mood.injured}
              size={SHOT_W * 2}
            />
            <figcaption>지금 SVG 초상화</figcaption>
          </figure>
        </div>
        <div className="lab-controls">
          <label>성별</label>
          <div className="lab-chips">
            {(["female", "male"] as Gender[]).map((g) => (
              <button key={g} aria-pressed={look.gender === g} onClick={() => setLook({ ...look, gender: g })}>
                {g === "female" ? "여성" : "남성"}
              </button>
            ))}
          </div>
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
            <button className="primary" disabled={!loaded || busy} onClick={shootOne}>
              사진 찍기
            </button>
            <button disabled={!loaded || busy} onClick={shootMany}>
              {busy ? "찍는 중…" : "무작위 10명 찍기"}
            </button>
          </div>
          {loaded && (
            <p className="lab-stats">
              {look.gender === "male" ? "남성" : "여성"} 모델 {(loaded.size / 1024 / 1024).toFixed(1)}MB · 불러오기 {loaded.ms}ms · 삼각형{" "}
              {loaded.tris.toLocaleString()}개{shots.length > 0 && ` · 사진 한 장 평균 ${avg}ms`}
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
                  {s.look.gender === "male" ? "남" : "여"} · {ROLE_NAMES[s.look.role]} · {MOODS.find((m) => m.id === s.look.mood)!.name} · {s.ms}ms
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      <footer>
        모델: 여성 VRM 공개 샘플 (c) 2022 pixiv Inc. · VRM Public License 1.0 / 남성 VRoid 샘플 · CC0 · 실험용 임시 애셋 ·
        머리 모양은 아직 성별마다 하나예요.
      </footer>
    </main>
  );
}
