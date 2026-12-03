// 시설별 가동 디테일: 지금 실제로 일하는 칸의 시설마다 작은 움직임을 붙인다.
// 정수 수증기, 작업장 용접 불꽃(밤에 더 밝게), 농장 잎 흔들림·분무, 방위 탐조등 회전, 주거 창빛의 생활감.
// 발전 시설은 기존 풍차·연기를 쓴다. 일시정지하면 멈춘다.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Color, Group, MeshBasicMaterial, SRGBColorSpace } from "three";
import type { Facility } from "../../model";
import { Block, Cylinder, noise } from "./CityGeometry";
import { glowTexture } from "./CityGlow";
import { skyState } from "./CitySky";

function useAdditive(color: string, textured = true) {
  const m = useMemo(
    () =>
      new MeshBasicMaterial({
        color,
        map: textured ? glowTexture() : null,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
        toneMapped: false,
      }),
    [color, textured],
  );
  useEffect(() => () => m.dispose(), [m]);
  return m;
}
const faceCamera: [number, number, number] = [-0.6, 0.7, 0];

const STEAM = "#e6ddd0",
  sunTint = new Color();
/** 정수: 옥상 배기구에서 피어오르는 수증기 */
function Steam({ y, paused, seed }: { y: number; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    material = useMemo(
      () => new MeshBasicMaterial({ color: "#e6ddd0", transparent: true, opacity: 0.35, depthWrite: false }),
      [],
    );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    group.current?.children.forEach((c, i) => {
      if (i === 0) return; // 배기구
      const k = (clock.current * 0.45 + i * 0.25) % 1;
      c.position.set(Math.sin(k * 3 + i) * 0.4 + k * 0.8, y + 0.8 + k * 4.5, Math.cos(k * 2 + i) * 0.3);
      c.scale.setScalar(0.35 + k * 1.3);
    });
    material.opacity = 0.32 * (1 - 0.4 * skyState.glow);
    // 해 뜨고 질 무렵 수증기가 햇빛을 받아 노을빛으로 물든다.
    material.color
      .set(STEAM)
      .lerp(sunTint.setRGB(...skyState.sun, SRGBColorSpace), 0.65 * skyState.twilight);
  });
  return (
    <group ref={group}>
      <Cylinder at={[0, y + 0.45, 0]} radius={0.38} height={0.9} color="#b1a08b" />
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} material={material}>
          <icosahedronGeometry args={[0.7, 0]} />
        </mesh>
      ))}
    </group>
  );
}

/** 작업장: 입구 앞 용접 불꽃(밤에 더 밝게 번진다) */
function Welding({ at, paused, seed }: { at: [number, number, number]; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    spark = useAdditive("#ffd27a"),
    flash = useAdditive("#bfe0ff");
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    const t = clock.current,
      // 몇 초 작업하고 잠깐 쉬는 박자
      burst = Math.sin(t * 0.9) > -0.3,
      night = skyState.glow;
    flash.opacity = burst && Math.sin(t * 31) > 0.2 ? 0.5 + 0.5 * night : 0;
    spark.opacity = burst ? 0.9 : 0;
    group.current?.children.forEach((c, i) => {
      if (i === 0) {
        c.scale.setScalar(2.2 + night * 2.5);
        return;
      }
      const k = (t * 1.6 + i * 0.23) % 1;
      c.position.set(Math.cos(i * 2.1) * k * 1.4, 0.4 + Math.sin(k * Math.PI) * 1.1 - k * 0.6, Math.sin(i * 1.3) * k * 0.6 + 0.3);
      c.scale.setScalar(0.35 * (1 - k));
    });
  });
  return (
    <group position={at}>
      <group ref={group}>
        <mesh material={flash} rotation={faceCamera} position={[0, 0.5, 0.2]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <mesh key={i} material={spark} rotation={faceCamera}>
            <planeGeometry args={[1, 1]} />
          </mesh>
        ))}
      </group>
      <Block at={[0.7, 0.4, 0]} size={[0.8, 0.8, 0.6]} color="#68717b" />
    </group>
  );
}

/** 농장: 옥상 화분 잎이 바람에 흔들리고 가끔 분무 물방울 */
function Leaves({ y, paused, seed }: { y: number; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    mist = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    drop = useMemo(
      () => new MeshBasicMaterial({ color: "#d8efe8", transparent: true, opacity: 0.5, depthWrite: false }),
      [],
    );
  useEffect(() => () => drop.dispose(), [drop]);
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    const t = clock.current;
    group.current?.children.forEach((c, i) => {
      c.rotation.z = Math.sin(t * 1.7 + i * 0.9) * 0.22;
      c.rotation.x = Math.cos(t * 1.3 + i) * 0.12;
    });
    const spraying = Math.sin(t * 0.5) > 0.55;
    mist.current?.children.forEach((c, i) => {
      const k = (t * 1.2 + i * 0.2) % 1;
      c.position.set((i - 2) * 0.5, y + 1.6 - k * 1.4, Math.sin(i) * 0.4);
      c.scale.setScalar(spraying ? 0.12 : 0.001);
    });
  });
  return (
    <>
      <group ref={group}>
        {[-1, 0, 1].map((i) => (
          <group key={i} position={[i * 0.9, y + 0.35, (i % 2) * 0.4]}>
            <Block at={[0, 0, 0]} size={[0.7, 0.35, 0.7]} color="#5b4f3c" />
            <Block at={[0, 0.55, 0]} size={[0.25, 0.8, 0.25]} color="#c3a37a" />
            <Block at={[0.25, 0.85, 0]} size={[0.6, 0.12, 0.35]} color="#8fbf6b" />
            <Block at={[-0.22, 0.7, 0.1]} size={[0.5, 0.1, 0.32]} color="#788da5" />
          </group>
        ))}
      </group>
      <group ref={mist}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} material={drop}>
            <icosahedronGeometry args={[1, 0]} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/** 방위 초소: 옥상 탐조등이 천천히 돌며 바닥을 비춘다(밤에 더 밝게) */
function Searchlight({ y, paused, seed }: { y: number; paused: boolean; seed: number }) {
  const head = useRef<Group>(null),
    clock = useRef(noise(seed) * 10),
    beam = useAdditive("#e6f0ff", false),
    pool = useAdditive("#e6f0ff");
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    if (head.current) head.current.rotation.y = clock.current * 0.6;
    const night = skyState.glow;
    beam.opacity = 0.05 + 0.18 * night;
    pool.opacity = 0.15 + 0.55 * night;
  });
  return (
    <group position={[0, y, 0]}>
      <Cylinder at={[0, 0.5, 0]} radius={0.18} height={1} color="#616a75" />
      <group ref={head} position={[0, 1.1, 0]}>
        <Block at={[0, 0, 0]} size={[0.7, 0.5, 0.9]} color="#3b3f57" />
        {/* 비스듬히 아래로 뻗는 빛줄기와 바닥의 빛 원 */}
        {/* 원뿔의 꼭짓점(+Y)이 등, 밑면이 12 앞 바닥을 향하도록 */}
        <mesh
          position={[0, -(y + 1.1) / 2, 6]}
          rotation={[Math.atan2(-12, y + 1.1), 0, 0]}
          material={beam}
        >
          <coneGeometry args={[2.2, Math.hypot(12, y + 1.1), 16, 1, true]} />
        </mesh>
        <mesh position={[0, -(y + 1.1) + 0.7, 12]} rotation={[-Math.PI / 2, 0, 0]} material={pool}>
          <planeGeometry args={[6, 6]} />
        </mesh>
      </group>
    </group>
  );
}

/** 주거: 밤에 창 불빛이 하나씩 켜졌다 꺼진다 */
function HomeLights({ w, d, storeys, floorH, paused, seed }: { w: number; d: number; storeys: number; floorH: number; paused: boolean; seed: number }) {
  const group = useRef<Group>(null),
    clock = useRef(noise(seed) * 50),
    lit = useAdditive("#ffd690"),
    slots = useMemo(() => {
      const list: [number, number, number, number][] = [];
      for (let f = 0; f < storeys; f++)
        for (let c = 0; c < 4; c++) {
          const front = c % 2 === 0;
          list.push(
            front
              ? [-w / 2 + 1.5 + noise(seed + f * 7 + c) * (w - 3), 1.35 + f * floorH, d / 2 + 0.12, 0]
              : [w / 2 + 0.12, 1.35 + f * floorH, -d / 2 + 1.5 + noise(seed + f * 5 + c) * (d - 3), 1],
          );
        }
      return list;
    }, [w, d, storeys, floorH, seed]);
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    const night = skyState.glow;
    lit.opacity = 0.85 * night;
    group.current?.children.forEach((c, i) => {
      // 창마다 다른 박자로 몇십 초씩 켜졌다 꺼진다
      const on = Math.sin(clock.current * (0.05 + noise(seed + i) * 0.08) + i * 2.7) > -0.1;
      c.visible = on && night > 0.15;
    });
  });
  return (
    <group ref={group}>
      {slots.map(([x, y, z, side], i) => (
        <mesh key={i} position={[x, y, z]} rotation={[0, side ? Math.PI / 2 : 0, 0]} material={lit}>
          <planeGeometry args={[1.6, 1.8]} />
        </mesh>
      ))}
    </group>
  );
}

export default function CityFacilityLife({
  working,
  w,
  d,
  h,
  storeys,
  floorH,
  paused,
  seed,
}: {
  working: Facility[];
  w: number;
  d: number;
  /** 지붕 높이 */
  h: number;
  storeys: number;
  floorH: number;
  paused: boolean;
  seed: number;
}) {
  // 옥상 자리 나누기: 시설마다 다른 구석을 쓴다(겹치지 않게)
  const corners: [number, number][] = [
    [-w * 0.24, -d * 0.22],
    [w * 0.22, -d * 0.24],
    [-w * 0.22, d * 0.2],
  ];
  let slot = 0;
  const next = () => corners[slot++ % corners.length];
  return (
    <>
      {working.includes("pump") &&
        (() => {
          const [x, z] = next();
          return (
            <group position={[x, 0, z]}>
              <Steam y={h} paused={paused} seed={seed + 1} />
            </group>
          );
        })()}
      {working.includes("farm") &&
        (() => {
          const [x, z] = next();
          return (
            <group position={[x, 0, z]}>
              <Leaves y={h} paused={paused} seed={seed + 2} />
            </group>
          );
        })()}
      {working.includes("barracks") &&
        (() => {
          const [x, z] = next();
          return (
            <group position={[x, 0, z]}>
              <Searchlight y={h} paused={paused} seed={seed + 3} />
            </group>
          );
        })()}
      {working.includes("workshop") && (
        <Welding at={[-w * 0.32, 0, d / 2 + 1.1]} paused={paused} seed={seed + 4} />
      )}
      {working.includes("housing") && (
        <HomeLights w={w} d={d} storeys={storeys} floorH={floorH} paused={paused} seed={seed + 5} />
      )}
    </>
  );
}
