// 하늘은 보이지 않지만 하늘을 느끼게 하는 것들: 흘러가는 구름과 그 그림자, 도시를 가로지르는 새 떼.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  Object3D,
  RGBADepthPacking,
  RepeatWrapping,
} from "three";
import { noise } from "./CityGeometry";
import { CLOUD_LAYER, skyState } from "./CitySky";
import type { Weather } from "../../weather";

const CLOUD_Y = 46,
  CLOUD_SIZE = 260,
  WIND = [0.9, 0.35]; // 초당 이동(월드 단위)

/** 이어 붙여도 이음매가 없는 구름 무늬(흰 뭉게구름, 알파로 씀) */
function cloudTexture(seed: number) {
  const size = 512,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  for (let c = 0; c < 7; c++) {
    const cx = noise(seed + c * 13) * size,
      cy = noise(seed + c * 29) * size,
      spread = 50 + noise(seed + c * 7) * 70;
    for (let i = 0; i < 26; i++) {
      const x = cx + (noise(seed + c * 100 + i) - 0.5) * spread * 2,
        y = cy + (noise(seed + c * 200 + i) - 0.5) * spread,
        r = 18 + noise(seed + c * 300 + i) * 42;
      // 경계에서 이어지도록 주변 8칸에도 같은 뭉치를 그린다.
      for (const ox of [-size, 0, size])
        for (const oy of [-size, 0, size]) {
          const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          grad.addColorStop(0, "rgba(255,255,255,0.55)");
          grad.addColorStop(1, "rgba(255,255,255,0)");
          g.fillStyle = grad;
          g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
    }
  }
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** 날씨별 구름 양: 보이는 구름 불투명도, 그림자 짙기 */
export function cloudCover(w: Weather) {
  const k = w.intensity;
  if (w.kind === "rain") return { visible: 0.2 + 0.25 * k, shadow: 0.55 + 0.35 * k };
  if (w.kind === "dust") return { visible: 0.12, shadow: 0.5 };
  if (w.kind === "mist") return { visible: 0.14, shadow: 0.35 * (1 - k) + 0.2 };
  return { visible: 0.16, shadow: 0.55 };
}

function Clouds({ weather, paused }: { weather: Weather; paused: boolean }) {
  const mesh = useRef<Mesh>(null),
    caster = useRef<Mesh>(null),
    texture = useMemo(() => cloudTexture(41), []),
    day = useMemo(() => new Color("#ffffff"), []),
    night = useMemo(() => new Color("#5d6a82"), []);
  // 보이는 구름: 아주 옅게. 그림자: 같은 무늬의 진한 부분을 덩어리로 잘라(alphaTest) 구름 전용 빛만 가린다.
  const material = useMemo(
      () =>
        new MeshBasicMaterial({
          map: texture,
          alphaMap: texture,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: DoubleSide,
        }),
      [texture],
    ),
    depth = useMemo(
      () =>
        new MeshDepthMaterial({
          depthPacking: RGBADepthPacking,
          alphaMap: texture,
          alphaTest: 0.32,
        }),
      [texture],
    );
  useEffect(
    () => () => {
      texture.dispose();
      material.dispose();
      depth.dispose();
    },
    [texture, material, depth],
  );
  const cover = cloudCover(weather);
  useFrame((_, delta) => {
    // 밤에는 푸른 회색으로 어둡게, 날씨에 따라 양을 바꾼다.
    material.color.copy(day).lerp(night, skyState.glow);
    material.opacity = cover.visible * (1 - 0.35 * skyState.glow);
    if (paused) return;
    const step = Math.min(delta, 0.1) / CLOUD_SIZE;
    texture.offset.x += WIND[0] * step;
    texture.offset.y += WIND[1] * step;
  });
  useEffect(() => {
    // 그림자 물체는 구름 레이어에만 둔다: 화면 카메라·본래 햇빛은 보지 않고 구름 빛만 본다.
    caster.current?.layers.set(CLOUD_LAYER);
  }, []);
  return (
    <>
      {/* 보이는 구름(그림자 없음) */}
      <mesh
        ref={mesh}
        position={[0, CLOUD_Y, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={material}
        renderOrder={4}
        // 구름은 클릭을 가로막지 않는다.
        raycast={() => null}
      >
        <planeGeometry args={[CLOUD_SIZE, CLOUD_SIZE]} />
      </mesh>
      {/* 그림자만 드리우는 같은 무늬(구름 레이어) */}
      <mesh
        ref={caster}
        position={[0, CLOUD_Y, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        customDepthMaterial={depth}
        castShadow
        raycast={() => null}
      >
        <planeGeometry args={[CLOUD_SIZE, CLOUD_SIZE]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
    </>
  );
}

const FLOCKS = 2,
  PER_FLOCK = 7,
  SPAN = 150;
/** 날개를 위로 편 새 한 마리(V자). y축 크기를 흔들어 날갯짓처럼 보이게 한다. */
function birdGeometry() {
  const g = new BufferGeometry();
  g.setAttribute(
    "position",
    new Float32BufferAttribute(
      [
        // 왼쪽 날개, 오른쪽 날개(몸통에서 바깥으로 위로 접힘)
        0, 0, -0.25, -1.1, 0.35, 0.05, 0, 0, 0.3,
        0, 0, -0.25, 0, 0, 0.3, 1.1, 0.35, 0.05,
      ],
      3,
    ),
  );
  g.computeVertexNormals();
  return g;
}
/** 새는 해 뜰 녘부터 해 질 녘까지(5.4–19.8시) 맑거나 안개 낀 날에만 난다. 노을 앞을 지나는 검은 윤곽이 된다. */
export const birdsFly = (dayTime: number, weather: Weather) =>
  dayTime >= 5.4 &&
  dayTime < 19.8 &&
  !(weather.kind === "rain" && weather.intensity > 0.2) &&
  !(weather.kind === "dust" && weather.intensity > 0.2);

function Birds({
  dayTime,
  weather,
  paused,
}: {
  dayTime: number;
  weather: Weather;
  paused: boolean;
}) {
  const ref = useRef<InstancedMesh>(null),
    geometry = useMemo(birdGeometry, []),
    material = useMemo(
      () => new MeshBasicMaterial({ color: "#262b27", side: DoubleSide }),
      [],
    ),
    clock = useRef(noise(5) * 100),
    holder = useMemo(() => new Object3D(), []);
  // 떼마다 진행 방향·높이·속도, 새마다 떼 안의 자리
  const flocks = useMemo(
      () =>
        Array.from({ length: FLOCKS }, (_, f) => ({
          angle: 0.35 + f * 2.6 + noise(f + 70) * 0.5,
          height: 26 + f * 9,
          speed: 7 + noise(f + 90) * 3,
          lane: (noise(f + 110) - 0.5) * 60,
          offset: f * 0.5,
        })),
      [],
    ),
    slots = useMemo(
      () =>
        Array.from({ length: PER_FLOCK }, (_, i) => ({
          back: Math.ceil(i / 2) * 2.2 + noise(i + 3) * 0.8,
          side: (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.9 + (noise(i + 9) - 0.5),
          rise: (noise(i + 17) - 0.5) * 1.5,
          phase: noise(i + 31) * 6,
        })),
      [],
    );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useLayoutEffect(() => {
    ref.current?.instanceMatrix.setUsage(DynamicDrawUsage);
  }, []);
  const flying = birdsFly(dayTime, weather);
  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.visible = flying;
    if (!flying || paused) return;
    clock.current += Math.min(delta, 0.1);
    const t = clock.current;
    flocks.forEach((f, fi) => {
      const dx = Math.cos(f.angle),
        dz = Math.sin(f.angle),
        // 도시를 가로질러 SPAN만큼 날아간 뒤 반대편에서 다시 들어온다.
        travel = ((t * f.speed + f.offset * SPAN * 2) % (SPAN * 2)) - SPAN,
        cx = dx * travel - dz * f.lane,
        cz = dz * travel + dx * f.lane;
      slots.forEach((s, si) => {
        const flap = Math.sin(t * 9 + s.phase);
        holder.position.set(
          cx - dx * s.back - dz * s.side,
          f.height + s.rise + Math.sin(t * 0.8 + si) * 0.4,
          cz - dz * s.back + dx * s.side,
        );
        holder.rotation.set(0, -f.angle + Math.PI / 2, 0);
        holder.scale.set(0.9, flap, 0.9);
        holder.updateMatrix();
        mesh.setMatrixAt(fi * PER_FLOCK + si, holder.matrix);
      });
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, FLOCKS * PER_FLOCK]}
      frustumCulled={false}
      raycast={() => null}
      visible={false}
    />
  );
}

export default function CityAtmosphere({
  dayTime,
  weather,
  paused,
}: {
  dayTime: number;
  weather: Weather;
  paused: boolean;
}) {
  return (
    <>
      <Clouds weather={weather} paused={paused} />
      <Birds dayTime={dayTime} weather={weather} paused={paused} />
    </>
  );
}
