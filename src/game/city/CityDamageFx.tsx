// 되찾고 아직 수리하지 않은 건물의 피해 연출. 건물 종류에 맞는 것만 골라 붙인다(모든 건물에 다 넣지 않는다).
// - 전투로 되찾음(battle): 지붕 연기 + 종류별 하나 더(창 안 불길·전기 스파크·물 샘)
// - 협상으로 넘겨받음(worn): 낡은 티만, 물·전기 시설만 가끔 물이 새거나 스파크가 튄다
// 수리를 시작하면 공사 연출이 대신하고, 끝나면 사라진다. 일시정지하면 멈추고, 동작 줄이기 설정이면 그리지 않는다.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Group, MeshBasicMaterial } from "three";
import { Block, noise } from "./CityGeometry";
import { glowTexture } from "./CityGlow";
import { skyState } from "./CitySky";

type Fx = "smoke" | "fire" | "sparks" | "leak";
const reduced =
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const faceCamera: [number, number, number] = [-0.6, 0.7, 0];

/** 건물 종류별 연출(앞이 주 연출). 협상(worn)은 물·전기 시설만 한 가지 */
const BY_TYPE: Record<string, { battle: Fx[]; worn: Fx[] }> = {
  substation: { battle: ["sparks", "smoke"], worn: ["sparks"] },
  machine: { battle: ["sparks", "smoke"], worn: ["sparks"] },
  tower: { battle: ["sparks"], worn: [] },
  lab: { battle: ["sparks", "leak"], worn: [] },
  waterworks: { battle: ["leak", "smoke"], worn: ["leak"] },
  clinic: { battle: ["leak", "smoke"], worn: [] },
  rooftop: { battle: ["leak"], worn: ["leak"] },
  residential: { battle: ["smoke", "fire"], worn: [] },
  store: { battle: ["smoke", "fire"], worn: [] },
  market: { battle: ["smoke", "fire"], worn: [] },
  library: { battle: ["smoke", "fire"], worn: [] },
  warehouse: { battle: ["smoke", "fire"], worn: [] },
  workshop: { battle: ["smoke", "sparks"], worn: [] },
  parking: { battle: ["smoke"], worn: [] },
  checkpoint: { battle: ["smoke"], worn: [] },
};
export const damageFx = (type: string, wear: "battle" | "worn") =>
  (BY_TYPE[type] ?? { battle: ["smoke"], worn: [] })[wear];

function useAdditive(color: string) {
  const m = useMemo(
    () =>
      new MeshBasicMaterial({
        color,
        map: glowTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
        toneMapped: false,
      }),
    [color],
  );
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

/** 지붕 틈에서 오르는 검은 연기 */
function Smoke({ at, paused, seed }: { at: [number, number, number]; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    material = useMemo(
      () => new MeshBasicMaterial({ color: "#2e2c33", transparent: true, opacity: 0.5, depthWrite: false }),
      [],
    );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    group.current?.children.forEach((c, i) => {
      const k = (clock.current * 0.2 + i / 7) % 1;
      c.position.set(Math.sin(k * 2.4 + i) * 0.7 + k * 2.6, k * 11, Math.cos(k * 1.7 + i) * 0.6);
      c.scale.setScalar(0.9 + k * 2.8);
    });
    // 밤에는 잘 안 보이니 조금 옅게
    material.opacity = 0.38 * (1 - 0.3 * skyState.glow);
  });
  return (
    <group position={at}>
      <group ref={group}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <mesh key={i} material={material}>
            <icosahedronGeometry args={[0.7, 0]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** 창 안에서 일렁이는 불길(밤에 더 밝다) */
function Fire({ at, paused, seed }: { at: [number, number, number]; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    glow = useAdditive("#ff7a2e"),
    core = useAdditive("#ffd27a"),
    flame = useMemo(() => new MeshBasicMaterial({ color: "#ff8a2a", toneMapped: false }), []),
    flameHot = useMemo(() => new MeshBasicMaterial({ color: "#ffd25a", toneMapped: false }), []),
    solid = useRef<Group>(null);
  useEffect(
    () => () => {
      flame.dispose();
      flameHot.dispose();
    },
    [flame, flameHot],
  );
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    const t = clock.current,
      flick = 0.6 + 0.25 * Math.sin(t * 9 + seed) + 0.15 * Math.sin(t * 23);
    glow.opacity = (0.45 + 0.4 * skyState.glow) * flick;
    core.opacity = 0.8 * flick;
    const [halo, ...tongues] = group.current?.children ?? [];
    halo?.scale.setScalar(4 + 3 * skyState.glow + flick * 0.8);
    tongues.forEach((c, i) => {
      const k = (t * 1.3 + i * 0.25) % 1;
      c.position.set((i - 1.5) * 0.45, 0.1 + k * 2, 0.15);
      c.scale.setScalar(1.5 * (1 - k) + 0.35);
    });
    // 낮에도 보이는 단단한 불꽃(일렁이며 높이가 바뀐다)
    solid.current?.children.forEach((c, i) => {
      const s = 0.75 + 0.35 * Math.sin(t * (7 + i * 2) + i * 1.7);
      c.scale.set(1, s, 1);
      c.position.y = 0.1 + (0.9 * s) / 2;
    });
  });
  return (
    <group position={at}>
      {/* 그을린 창틀 */}
      <Block at={[0, 0.5, -0.05]} size={[2.2, 2.2, 0.12]} color="#1d1a1c" />
      <group ref={solid}>
        {[-0.55, 0, 0.55].map((x, i) => (
          <mesh key={i} material={i === 1 ? flameHot : flame} position={[x, 0.5, 0.12]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.55, 0.9, 0.08]} />
          </mesh>
        ))}
      </group>
      <group ref={group}>
        <mesh material={glow} rotation={faceCamera} position={[0, 0.4, 0.2]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} material={core} rotation={faceCamera}>
            <planeGeometry args={[0.9, 1.2]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** 끊어진 전선에서 튀는 전기 스파크(띄엄띄엄, 푸른 섬광) */
function Sparks({ at, paused, seed }: { at: [number, number, number]; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    spark = useAdditive("#bfe6ff"),
    flash = useAdditive("#7fc8ff");
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    const t = clock.current,
      // 몇 초에 한 번 지지직
      phase = (t * 0.55 + noise(seed + 3)) % 1,
      burst = phase < 0.3,
      night = skyState.glow;
    flash.opacity = burst && Math.sin(t * 47) > 0 ? 0.6 + 0.4 * night : 0;
    spark.opacity = burst ? 1 : 0;
    group.current?.children.forEach((c, i) => {
      if (i === 0) {
        c.scale.setScalar(3.5 + night * 3);
        return;
      }
      const k = (phase / 0.3 + i * 0.13) % 1;
      c.position.set(Math.cos(i * 2.3) * k * 2.2, 0.2 - k * k * 2.6 + Math.sin(k * Math.PI) * 1.1, Math.sin(i * 1.7) * k * 0.9 + 0.2);
      c.scale.setScalar(0.55 * (1 - k));
    });
  });
  return (
    <group position={at}>
      {/* 늘어진 전선과 부서진 배전함 */}
      <Block at={[0, -0.2, -0.1]} size={[1.1, 1.3, 0.5]} color="#4a5260" />
      <Block at={[0.6, -1.3, 0]} size={[0.09, 2.2, 0.09]} color="#1c1f26" rotation={[0, 0, 0.35]} />
      <Block at={[-0.4, -1.1, 0.1]} size={[0.09, 1.8, 0.09]} color="#1c1f26" rotation={[0, 0, -0.5]} />
      <group ref={group}>
        <mesh material={flash} rotation={faceCamera} position={[0, 0.1, 0.2]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
          <mesh key={i} material={spark} rotation={faceCamera}>
            <planeGeometry args={[1, 1]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** 터진 배관에서 벽을 타고 떨어지는 물줄기와 바닥 물웅덩이 */
function Leak({ at, height, paused, seed }: { at: [number, number, number]; height: number; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    water = useMemo(
      () => new MeshBasicMaterial({ color: "#6fc6ec", transparent: true, opacity: 0.7, depthWrite: false }),
      [],
    ),
    puddle = useMemo(
      () => new MeshBasicMaterial({ color: "#5a8fa6", transparent: true, opacity: 0.45, depthWrite: false }),
      [],
    );
  useEffect(
    () => () => {
      water.dispose();
      puddle.dispose();
    },
    [water, puddle],
  );
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    const [, , , ...drops] = group.current?.children ?? [];
    drops.forEach((c, i) => {
      const k = (clock.current * 0.9 + i / drops.length) % 1;
      c.position.set(0, height * (1 - k * k), 0.12);
    });
    water.opacity = 0.65 + 0.1 * Math.sin(clock.current * 6);
  });
  return (
    <group position={at}>
      <group ref={group}>
        {/* 부서진 배관 끝 */}
        <mesh position={[0, height + 0.15, 0.1]}>
          <cylinderGeometry args={[0.35, 0.35, 0.9, 8]} />
          <meshStandardMaterial color="#6f7b86" />
        </mesh>
        {/* 바닥 물웅덩이 */}
        <mesh material={puddle} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0.9]}>
          <circleGeometry args={[2.4, 20]} />
        </mesh>
        {/* 벽을 타고 흐르는 물줄기 */}
        <mesh material={water} position={[0, height / 2, 0.08]}>
          <boxGeometry args={[0.16, height, 0.06]} />
        </mesh>
        {/* 떨어지는 물방울 줄기 */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <mesh key={i} material={water}>
            <boxGeometry args={[0.3, 1, 0.3]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export default function CityDamageFx({
  type,
  wear,
  w,
  d,
  h,
  paused,
  seed,
}: {
  type: string;
  wear: "battle" | "worn";
  w: number;
  d: number;
  /** 지붕 높이 */
  h: number;
  paused: boolean;
  seed: number;
}) {
  if (reduced) return null;
  const fx = damageFx(type, wear);
  return (
    <>
      {fx.includes("smoke") && <Smoke at={[w * 0.18, h * 0.85, -d * 0.1]} paused={paused} seed={seed + 1} />}
      {fx.includes("fire") && <Fire at={[-w * 0.22, Math.max(1.2, h * 0.45), d / 2 + 0.08]} paused={paused} seed={seed + 2} />}
      {fx.includes("sparks") && <Sparks at={[w / 2 + 0.25, Math.max(1.6, h * 0.55), d * 0.15]} paused={paused} seed={seed + 3} />}
      {fx.includes("leak") && <Leak at={[w * 0.3, 0, d / 2 + 0.05]} height={Math.max(2, h * 0.5)} paused={paused} seed={seed + 4} />}
    </>
  );
}
