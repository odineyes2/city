import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CanvasTexture,
  Color,
  InstancedMesh,
  Mesh,
  Object3D,
  SRGBColorSpace,
  Vector3,
} from "three";
import { noise, type BoxItem } from "./CityGeometry";
import { skyUniforms } from "./skyTint";

// 배경·안개·가장자리 페이드가 모두 이 색으로 모인다. 땅 끝이 선이 아니라 연무로 사라지게 한다.
export const HAZE = "#8c9384";
const FADE_NEAR = 92;
const FADE_FAR = 235;
// 도시(124×104)가 가로로 길어서 z 방향 거리를 늘려 타원형으로 흐려지게 한다.
const FADE_Z = 1.18;

const hexToSrgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const fadeUniforms = {
  uFadeColor: { value: hexToSrgb(HAZE) },
  uFadeNear: { value: FADE_NEAR },
  uFadeFar: { value: FADE_FAR },
};
// 시간대에 따라 바뀌는 연무 색(sRGB 0–1). CitySky가 매 프레임 갱신한다.
const smogTint = new Color(HAZE);
export function setHaze(r: number, g: number, b: number) {
  fadeUniforms.uFadeColor.value.set(r, g, b);
  smogTint.setRGB(r, g, b, SRGBColorSpace);
}

type CompilingShader = {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
};
// 표준 재질 마지막 단계(톤매핑·색공간 변환 뒤)에서 월드 거리만큼 배경색으로 섞는다.
// 배경 클리어 색과 같은 sRGB 값으로 섞으므로 끝에서는 배경과 정확히 같은 색이 된다.
function applyEdgeFade(shader: CompilingShader) {
  Object.assign(shader.uniforms, fadeUniforms, skyUniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vFadeWorld;")
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>
vec4 fadeWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
fadeWorld = instanceMatrix * fadeWorld;
#endif
vFadeWorld = (modelMatrix * fadeWorld).xyz;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
uniform vec3 uFadeColor;
uniform float uFadeNear;
uniform float uFadeFar;
varying vec3 vFadeWorld;`,
    )
    .replace(
      "#include <fog_fragment>",
      `float fadeDistance = length(vFadeWorld.xz * vec2(1.0, ${FADE_Z.toFixed(2)}));
#ifdef USE_FOG
vec3 fadeColor = skyTint(uFadeColor, vFadeWorld);
#else
vec3 fadeColor = uFadeColor;
#endif
gl_FragColor.rgb = mix(gl_FragColor.rgb, fadeColor, smoothstep(uFadeNear, uFadeFar, fadeDistance));
#include <fog_fragment>`,
    );
}

function FadeBatch({ items }: { items: BoxItem[] }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const transform = new Object3D(),
      tint = new Color();
    items.forEach((item, i) => {
      transform.position.set(...item.position);
      transform.scale.set(...(item.scale ?? [1, 1, 1]));
      transform.rotation.set(...(item.rotation ?? [0, 0, 0]));
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, tint.set(item.color ?? "#62675a"));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} receiveShadow>
      <boxGeometry />
      <meshStandardMaterial color="white" roughness={0.92} onBeforeCompile={applyEdgeFade} />
    </instancedMesh>
  );
}

const box = (
  position: [number, number, number],
  scale: [number, number, number],
  color: string,
  rotation?: [number, number, number],
): BoxItem => ({ position, scale, color, rotation });

const inCity = (x: number, z: number) => Math.abs(x) < 86 && Math.abs(z) < 76;
const LANDFILL: [number, number] = [138, 8];
const OVERPASS_X = -104;
const RIVER: [number, number] = [98, 130];
// 랜드마크 자리에는 폐허 건물을 세우지 않는다.
const reserved = (x: number, z: number) =>
  (z < -100 && Math.abs(x) < 178) ||
  Math.hypot(x - LANDFILL[0], z - LANDFILL[1]) < 60 ||
  Math.abs(x - OVERPASS_X) < 10 ||
  (z > RIVER[0] - 2 && z < RIVER[1] + 2);

function buildOutskirts() {
  const items: BoxItem[] = [];
  const ruinColors = ["#5c6157", "#646a5c", "#575d55", "#6c7063", "#60645a"];

  // 사방을 두르는 무너진 스카이라인
  let seed = 0;
  for (let gx = -236; gx <= 236; gx += 10)
    for (let gz = -214; gz <= 214; gz += 10) {
      seed++;
      const x = gx + (noise(seed + 900) - 0.5) * 5,
        z = gz + (noise(seed + 1700) - 0.5) * 5,
        distance = Math.hypot(x, z * FADE_Z);
      if (inCity(x, z) || distance > 255 || reserved(x, z)) continue;
      if (noise(seed + 2500) < 0.36) {
        if (noise(seed + 3100) > 0.55)
          items.push(
            box(
              [x, 0.4, z],
              [3 + noise(seed) * 6, 0.6 + noise(seed + 1) * 1.4, 2 + noise(seed + 2) * 5],
              "#6a6c5a",
              [0.08, noise(seed + 3) * 6, 0.1],
            ),
          );
        continue;
      }
      const tall = distance < 150 ? 1 : 0.75,
        height = 3 + noise(seed + 4100) ** 2 * 28 * tall,
        width = 4 + noise(seed + 4200) * 5,
        depth = 4 + noise(seed + 4300) * 5,
        color = ruinColors[Math.floor(noise(seed + 4400) * ruinColors.length)],
        lean = noise(seed + 4500) > 0.85 ? (noise(seed + 4600) - 0.5) * 0.18 : 0;
      items.push(
        box([x, height / 2, z], [width, height, depth], color, [lean, (noise(seed + 4700) - 0.5) * 0.4, lean]),
      );
      if (noise(seed + 4800) > 0.6)
        items.push(
          box(
            [x + (noise(seed + 4900) - 0.5) * width * 0.4, height + 1.2, z],
            [width * 0.55, 2.4 + noise(seed + 5000) * 3, depth * 0.6],
            color,
            [0.2 * (noise(seed + 5100) - 0.5), 0, 0.35 * (noise(seed + 5200) - 0.5)],
          ),
        );
    }

  // 북쪽: 균열 난 댐과 저수지
  const damZ = -114,
    damH = 34,
    concrete = "#7a7d6c";
  items.push(box([-71, damH / 2, damZ], [198, damH, 9], concrete));
  items.push(box([110, damH / 2, damZ], [128, damH, 9], concrete));
  items.push(box([-71, damH + 0.6, damZ], [198, 1.2, 10.5], "#6c6f5f"));
  items.push(box([110, damH + 0.6, damZ], [128, 1.2, 10.5], "#6c6f5f"));
  for (let x = -164; x <= 168; x += 22) {
    if (x > 22 && x < 52) continue;
    items.push(box([x, 15, damZ + 6], [3.4, 30, 4], "#727565"));
    items.push(box([x + 6, 13, damZ + 4.6], [1.6, 24 + noise(x) * 6, 0.3], "#565e55"));
  }
  items.push(box([0, damH - 7.5, -196], [380, 1, 156], "#4a5a58"));
  for (let i = 0; i < 9; i++)
    items.push(
      box(
        [30 + noise(i + 60) * 18, 2 + noise(i + 61) * 4, damZ + 6 + noise(i + 62) * 14],
        [5 + noise(i + 63) * 8, 4 + noise(i + 64) * 6, 5 + noise(i + 65) * 7],
        concrete,
        [noise(i + 66) * 0.8, noise(i + 67) * 3, noise(i + 68) * 0.7],
      ),
    );
  items.push(box([38, 0.08, -90], [12, 0.12, 40], "#56625d", [0, 0.12, 0]));

  // 동쪽: 잔해와 폐기물이 쌓인 산
  const landfillColors = ["#5d5a48", "#6b654f", "#4f5446", "#77705a"];
  for (let layer = 0; layer < 7; layer++) {
    const radius = 54 * (1 - layer / 7.5),
      count = 26 - layer * 3;
    for (let i = 0; i < count; i++) {
      const s = layer * 100 + i,
        angle = (i / count) * Math.PI * 2 + noise(s + 7000) * 0.5,
        r = radius * (0.35 + noise(s + 7100) * 0.65);
      items.push(
        box(
          [LANDFILL[0] + Math.cos(angle) * r, 2 + layer * 4.6, LANDFILL[1] + Math.sin(angle) * r * 0.85],
          [9 + noise(s + 7200) * 12, 5.5, 8 + noise(s + 7300) * 10],
          landfillColors[s % landfillColors.length],
          [(noise(s + 7400) - 0.5) * 0.3, noise(s + 7500) * 6, (noise(s + 7600) - 0.5) * 0.3],
        ),
      );
    }
  }
  for (let i = 0; i < 14; i++)
    items.push(
      box(
        [LANDFILL[0] + (noise(i + 7800) - 0.5) * 70, 6 + noise(i + 7900) * 20, LANDFILL[1] + (noise(i + 8000) - 0.5) * 60],
        [0.4, 6 + noise(i + 8100) * 6, 3 + noise(i + 8200) * 4],
        "#4a4e45",
        [noise(i + 8300) - 0.5, noise(i + 8400) * 6, noise(i + 8500) - 0.5],
      ),
    );

  // 서쪽: 도시 고가도로에서 이어지다 끊어진 남북 고가도로
  const deck = "#6b6d5a",
    pillar = "#666b58";
  items.push(box([-85, 8, -54], [38, 1.5, 5.5], deck));
  items.push(box([OVERPASS_X, 8, -91], [7, 1.5, 222], deck));
  items.push(box([OVERPASS_X, 8, 120], [7, 1.5, 152], deck));
  for (let z = -196; z <= 196; z += 18) {
    if (z > 14 && z < 46) continue;
    items.push(box([OVERPASS_X, 3.7, z], [3, 8, 2.4], pillar));
  }
  items.push(box([OVERPASS_X + 1.5, 4.2, 32], [7, 1.5, 26], deck, [0.34, 0.08, 0.12]));
  items.push(box([OVERPASS_X - 2, 1.2, 30], [3, 2.4, 3], pillar, [0.4, 0.3, 1.2]));

  // 남쪽: 말라붙은 강바닥과 끊어진 다리
  const riverMid = (RIVER[0] + RIVER[1]) / 2,
    riverWidth = RIVER[1] - RIVER[0];
  items.push(box([0, 0.03, riverMid], [560, 0.1, riverWidth], "#4f5548"));
  items.push(box([0, 0.5, RIVER[0]], [560, 1.2, 2.6], "#5f6555"));
  items.push(box([0, 0.5, RIVER[1]], [560, 1.2, 2.6], "#5f6555"));
  for (let i = 0; i < 40; i++)
    items.push(
      box(
        [-250 + noise(i + 9000) * 500, 0.1, RIVER[0] + 3 + noise(i + 9100) * (riverWidth - 6)],
        [3 + noise(i + 9200) * 10, 0.08, 1 + noise(i + 9300) * 3],
        i % 3 ? "#454c42" : "#4e5d5a",
        [0, noise(i + 9400) * 3, 0],
      ),
    );
  items.push(box([10, 2.2, RIVER[0] + 4], [6, 0.8, 12], deck));
  items.push(box([10, 1, RIVER[0] + 8], [2, 2.4, 2], pillar));
  items.push(box([10, 2.2, RIVER[1] - 4], [6, 0.8, 10], deck));
  items.push(box([10.5, 1, riverMid + 1], [6, 0.8, 9], deck, [0.25, 0.1, 0.05]));

  return items;
}

let outskirtsCache: BoxItem[] | null = null;
/** 외곽 폐허 상자 목록(한 번만 만든다). 유리 반짝임도 같은 건물 면을 쓴다. */
export const outskirtsItems = () => (outskirtsCache ??= buildOutskirts());

function makeSmogTexture(seed: number) {
  const size = 512,
    half = size / 2,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const base = g.createRadialGradient(half, half, half * 0.4, half, half, half);
  base.addColorStop(0, "rgba(255,255,255,0)");
  base.addColorStop(0.5, "rgba(255,255,255,0.45)");
  base.addColorStop(1, "rgba(255,255,255,0.85)");
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const angle = noise(seed + i) * Math.PI * 2,
      r = (0.38 + noise(seed + i + 500) * 0.62) * half,
      x = half + Math.cos(angle) * r,
      y = half + Math.sin(angle) * r,
      radius = size * (0.03 + noise(seed + i + 1000) * 0.08),
      puff = g.createRadialGradient(x, y, 0, x, y, radius);
    puff.addColorStop(0, `rgba(255,255,255,${0.2 + noise(seed + i + 1500) * 0.25})`);
    puff.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = puff;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  // 도시 위는 비워 둔다.
  g.globalCompositeOperation = "destination-in";
  const mask = g.createRadialGradient(half, half, half * 0.36, half, half, half * 0.56);
  mask.addColorStop(0, "rgba(255,255,255,0)");
  mask.addColorStop(1, "rgba(255,255,255,1)");
  g.fillStyle = mask;
  g.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

// 스모그는 해 쪽일수록 햇빛을 받아 노을빛으로 달아오른다(해 뜨고 질 무렵 가장 진하게).
function applySmogGlow(shader: CompilingShader) {
  Object.assign(shader.uniforms, skyUniforms);
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <fog_fragment>",
    `#ifdef USE_FOG
{
  vec3 smogWorld = transpose(mat3(viewMatrix)) * (vFogView - viewMatrix[3].xyz);
  float toward = dot(normalize(smogWorld.xz + vec2(1e-4)), normalize(skySunDir.xz + vec2(1e-5)));
  float lit = smoothstep(-0.2, 1.0, toward);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, skySunColor * 1.1, skySunAmount * lit * lit * 0.85);
}
#endif
#include <fog_fragment>`,
  );
}

const SMOG_LAYERS = [
  { height: 4, opacity: 0.6, speed: 0.004, seed: 11 },
  { height: 11, opacity: 0.45, speed: -0.003, seed: 47 },
  { height: 19, opacity: 0.32, speed: 0.002, seed: 83 },
];

function Smog({ paused }: { paused: boolean }) {
  const textures = useMemo(() => SMOG_LAYERS.map((l) => makeSmogTexture(l.seed)), []);
  const meshes = useRef<(Mesh | null)[]>([]);
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures]);
  useFrame((_, delta) => {
    meshes.current.forEach((m) => {
      const material = m?.material as { color?: Color } | undefined;
      material?.color?.copy(smogTint);
    });
    if (paused) return;
    const step = Math.min(delta, 0.1);
    SMOG_LAYERS.forEach((layer, i) => {
      const mesh = meshes.current[i];
      if (mesh) mesh.rotation.z += layer.speed * step;
    });
  });
  return (
    <>
      {SMOG_LAYERS.map((layer, i) => (
        <mesh
          key={layer.seed}
          ref={(m) => {
            meshes.current[i] = m;
          }}
          position={[0, layer.height, 0]}
          rotation={[-Math.PI / 2, 0, i * 1.7]}
          renderOrder={2}
        >
          <planeGeometry args={[620, 620]} />
          <meshBasicMaterial
            map={textures[i]}
            color={HAZE}
            transparent
            opacity={layer.opacity}
            depthWrite={false}
            toneMapped={false}
            onBeforeCompile={applySmogGlow}
          />
        </mesh>
      ))}
    </>
  );
}

export default function CityOutskirts({
  paused = false,
  simple = false,
}: {
  paused?: boolean;
  /** 그리드 보기: 외곽 건물·스모그를 빼고 땅만 */
  simple?: boolean;
}) {
  const items = useMemo(outskirtsItems, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1600, 1600]} />
        <meshStandardMaterial color="#68705c" roughness={1} onBeforeCompile={applyEdgeFade} />
      </mesh>
      {!simple && <FadeBatch items={items} />}
      {!simple && <Smog paused={paused} />}
    </group>
  );
}
