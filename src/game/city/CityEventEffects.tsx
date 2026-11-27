// 순간 사건 연출(2–4초): 전투·탐색·협상·완공·칸 완공·첫 마천루. 실제 시간으로 재생해 일시정지 중에도 보인다.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import type { CityBuildingPresentation } from "../presentation/GamePresentation";
import { EVENT_SECONDS, type CityEvent } from "./cityEvents";
import { glowTexture } from "./CityGlow";
import { buildingHeight } from "./CityShapes";
import { noise } from "./CityGeometry";
import { GROWTH } from "../../config";

export interface PlayingEvent extends CityEvent {
  key: number;
  /** 시작 시각(performance.now()/1000) */
  at: number;
}
const now = () => performance.now() / 1000;
const reduced =
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - (1 - t) ** 3;
const top = (b: CityBuildingPresentation) =>
  buildingHeight(b.type, b.complexSize > 1 ? Math.min(b.level, GROWTH.podiumLevels) : b.level);

const COLORS = {
  win: "#a9e08f",
  lose: "#e0806a",
  neutral: "#ecd68f",
  info: "#bfe0ec",
};

/** 떠오르며 사라지는 이름표 */
function FloatLabel({ text, color, at, seconds, y }: { text: string; color: string; at: number; seconds: number; y: number }) {
  const sprite = useRef<Sprite>(null);
  const material = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 112;
    const g = canvas.getContext("2d")!;
    g.font = '600 50px "Noto Sans KR", sans-serif';
    const w = Math.min(500, g.measureText(text).width + 60);
    g.fillStyle = "#101a14e6";
    g.beginPath();
    g.roundRect((512 - w) / 2, 8, w, 92, 46);
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 4;
    g.stroke();
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 56);
    return new SpriteMaterial({
      map: new CanvasTexture(canvas),
      transparent: true,
      depthTest: false,
      fog: false,
      toneMapped: false,
    });
  }, [text, color]);
  useEffect(() => () => {
    material.map?.dispose();
    material.dispose();
  }, [material]);
  useFrame(() => {
    const t = Math.min(1, (now() - at) / seconds);
    if (!sprite.current) return;
    sprite.current.position.y = y + 2 + ease(t) * 5;
    material.opacity = t < 0.12 ? t / 0.12 : t > 0.7 ? (1 - t) / 0.3 : 1;
  });
  return <sprite ref={sprite} scale={[16, 3.5, 1]} material={material} renderOrder={30} />;
}

/** 가산 혼합 빛 재질(섬광·불꽃·빛기둥) */
function useGlowMaterial(color: string) {
  const material = useMemo(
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
  useEffect(() => () => material.dispose(), [material]);
  return material;
}
function useFlatMaterial(color: string, additive = false) {
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: additive ? AdditiveBlending : undefined,
        fog: false,
        toneMapped: false,
      }),
    [color, additive],
  );
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

/** 전투: 탐사대 쪽에서 날아드는 예광탄, 총구 섬광, 충격파, 연기 */
function Battle({ e, at, h, from }: { e: CityEvent; at: number; h: number; from: Vector3 | null }) {
  const group = useRef<Group>(null),
    flash = useGlowMaterial("#ffd38a"),
    tracer = useFlatMaterial("#ffe2a0", true),
    ring = useFlatMaterial(e.won ? "#e8dcae" : "#e0806a", true),
    smoke = useFlatMaterial(e.won ? "#8f948a" : "#4a4c47"),
    seconds = EVENT_SECONDS.battle;
  const flashes = useMemo(
    () => Array.from({ length: 9 }, (_, i) => new Vector3((noise(i + e.building) - 0.5) * 14, 0.8 + noise(i + 7) * (h + 1), (noise(i + 31) - 0.5) * 14)),
    [e.building, h],
  );
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const t = (now() - at) / seconds;
    g.children.forEach((c) => {
      const kind = c.userData.kind as string,
        i = c.userData.i as number;
      if (kind === "flash") {
        const on = t < 0.7 && Math.sin((t * 40 + i * 2.3) * 1.7) > 0.55;
        (c as Mesh).scale.setScalar(on ? 2.2 + noise(i + Math.floor(t * 30)) * 2 : 0.01);
      } else if (kind === "tracer" && from) {
        const local = (t * 5 + i * 0.37) % 1,
          visible = t < 0.6;
        c.position.lerpVectors(from, new Vector3(0, 1.2, 0), local);
        c.position.y = 1.5 + Math.sin(local * Math.PI) * 2;
        c.visible = visible;
        c.lookAt(0, 1.2, 0);
      } else if (kind === "ring") {
        const k = Math.min(1, t / 0.35);
        c.scale.setScalar(1 + k * 14);
      } else if (kind === "smoke") {
        const k = Math.max(0, (t - i * 0.05) / 0.9);
        c.position.y = 1 + k * (6 + i);
        c.scale.setScalar(1.2 + k * (3 + (i % 3)));
      }
    });
    flash.opacity = t < 0.7 ? 1 : 0;
    tracer.opacity = 0.9;
    ring.opacity = t < 0.35 ? 0.7 * (1 - t / 0.35) : 0;
    smoke.opacity = Math.max(0, (e.won ? 0.45 : 0.65) * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85));
  });
  return (
    <group ref={group}>
      {flashes.map((p, i) => (
        <mesh key={`f${i}`} position={p} material={flash} userData={{ kind: "flash", i }} rotation={[-0.6, 0.7, 0]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
      {from &&
        Array.from({ length: 6 }, (_, i) => (
          <mesh key={`t${i}`} material={tracer} userData={{ kind: "tracer", i }}>
            <boxGeometry args={[0.18, 0.18, 1.6]} />
          </mesh>
        ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.7, 0]} material={ring} userData={{ kind: "ring", i: 0 }}>
        <ringGeometry args={[0.85, 1, 48]} />
      </mesh>
      {Array.from({ length: 7 }, (_, i) => (
        <mesh
          key={`s${i}`}
          position={[(noise(i + 50) - 0.5) * 8, 1, (noise(i + 60) - 0.5) * 8]}
          material={smoke}
          userData={{ kind: "smoke", i }}
        >
          <icosahedronGeometry args={[1, 0]} />
        </mesh>
      ))}
    </group>
  );
}

/** 탐색: 탐조등이 블록을 한 바퀴 훑는다 */
function Explore({ at }: { at: number }) {
  const beam = useRef<Group>(null),
    cone = useFlatMaterial("#d9ecff", true),
    spot = useGlowMaterial("#e8f4ff"),
    seconds = EVENT_SECONDS.explore;
  useFrame(() => {
    const t = (now() - at) / seconds;
    if (beam.current) beam.current.rotation.y = t * Math.PI * 2.2;
    const fade = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
    cone.opacity = 0.16 * fade;
    spot.opacity = 0.7 * fade;
  });
  return (
    <group ref={beam}>
      {/* 위에서 비스듬히 내리꽂는 빛 원뿔과 땅의 빛 원 */}
      <mesh position={[4, 11, 0]} rotation={[0, 0, 0.36]} material={cone}>
        <coneGeometry args={[3.2, 22, 24, 1, true]} />
      </mesh>
      <mesh position={[8, 0.8, 0]} rotation={[-Math.PI / 2, 0, 0]} material={spot}>
        <planeGeometry args={[9, 9]} />
      </mesh>
    </group>
  );
}

/** 협상: 사절 빛이 우리 블록에서 대상까지 포물선으로 */
function Negotiate({ at, from }: { at: number; from: Vector3 | null }) {
  const group = useRef<Group>(null),
    dot = useGlowMaterial("#ecd68f"),
    ring = useFlatMaterial("#ecd68f", true),
    seconds = EVENT_SECONDS.negotiate,
    start = from ?? new Vector3(-20, 0, 0);
  useFrame(() => {
    const t = (now() - at) / seconds,
      g = group.current;
    if (!g) return;
    g.children.forEach((c) => {
      const i = c.userData.i as number;
      if (c.userData.kind === "dot") {
        const k = Math.max(0, Math.min(1, t / 0.6 - i * 0.04));
        c.position.lerpVectors(start, new Vector3(0, 0, 0), k);
        c.position.y = 2 + Math.sin(k * Math.PI) * 9;
        c.scale.setScalar((1 - i * 0.12) * 3);
      } else {
        const k = Math.max(0, (t - 0.6) / 0.4);
        c.scale.setScalar(1 + k * 10);
      }
    });
    dot.opacity = t < 0.75 ? 0.95 : Math.max(0, (1 - t) * 4);
    ring.opacity = t > 0.6 ? 0.6 * (1 - (t - 0.6) / 0.4) : 0;
  });
  return (
    <group ref={group}>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} material={dot} userData={{ kind: "dot", i }} rotation={[-0.6, 0.7, 0]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.7, 0]} material={ring} userData={{ kind: "ring", i: 0 }}>
        <ringGeometry args={[0.85, 1, 48]} />
      </mesh>
    </group>
  );
}

/** 완공: 먼지 고리 + 금빛 반짝임 + 섬광(칸 완공은 지붕 위 작은 반짝임) */
function Complete({ at, h, small, seconds }: { at: number; h: number; small: boolean; seconds: number }) {
  const group = useRef<Group>(null),
    dust = useFlatMaterial("#b9b29a"),
    spark = useGlowMaterial("#ffe39a"),
    flash = useGlowMaterial("#fff1c4");
  useFrame(() => {
    const t = (now() - at) / seconds,
      g = group.current;
    if (!g) return;
    g.children.forEach((c) => {
      const i = c.userData.i as number,
        kind = c.userData.kind;
      if (kind === "dust") {
        const a = (i / 12) * Math.PI * 2,
          k = ease(Math.min(1, t / 0.7));
        c.position.set(Math.cos(a) * (5 + k * 9), 0.9 + k * 1.2, Math.sin(a) * (5 + k * 9));
        c.scale.setScalar(1 + k * 1.6);
      } else if (kind === "spark") {
        const k = Math.max(0, t - i * 0.04);
        c.position.y = (small ? h : 1) + k * (small ? 4 : 10) + (i % 3);
        c.scale.setScalar(t < 0.85 ? 1.4 : 0.01);
      } else if (kind === "flash") {
        c.scale.setScalar(small ? 6 : 16 + t * 6);
      }
    });
    dust.opacity = small ? 0 : Math.max(0, 0.55 * (1 - t / 0.8));
    spark.opacity = Math.max(0, 1 - t);
    flash.opacity = t < 0.3 ? 0.7 * (1 - t / 0.3) : 0;
  });
  return (
    <group ref={group}>
      {!small &&
        Array.from({ length: 12 }, (_, i) => (
          <mesh key={`d${i}`} material={dust} userData={{ kind: "dust", i }}>
            <icosahedronGeometry args={[0.9, 0]} />
          </mesh>
        ))}
      {Array.from({ length: small ? 6 : 14 }, (_, i) => (
        <mesh
          key={`s${i}`}
          position={[(noise(i + 3) - 0.5) * (small ? 6 : 12), 1, (noise(i + 9) - 0.5) * (small ? 6 : 12)]}
          material={spark}
          userData={{ kind: "spark", i }}
          rotation={[-0.6, 0.7, 0]}
        >
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
      <mesh position={[0, h * 0.6, 0]} material={flash} userData={{ kind: "flash", i: 0 }} rotation={[-0.6, 0.7, 0]}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
}

/** 첫 마천루·메가빌딩: 하늘로 솟는 빛기둥과 퍼지는 고리 */
function Landmark({ at }: { at: number }) {
  const beam = useRef<Mesh>(null),
    rings = useRef<Group>(null),
    beamMaterial = useFlatMaterial("#fff0bf", true),
    ringMaterial = useFlatMaterial("#ecd68f", true),
    seconds = EVENT_SECONDS.landmark;
  useFrame(() => {
    const t = (now() - at) / seconds;
    if (beam.current) beam.current.scale.set(1, Math.min(1, t / 0.25), 1);
    rings.current?.children.forEach((c, i) => c.scale.setScalar(1 + ((t * 1.6 + i * 0.5) % 1) * 30));
    beamMaterial.opacity = 0.45 * (t < 0.7 ? 1 : (1 - t) / 0.3);
    ringMaterial.opacity = 0.5 * (1 - t);
  });
  return (
    <>
      <mesh ref={beam} position={[0, 60, 0]} material={beamMaterial}>
        <cylinderGeometry args={[2.2, 3.4, 120, 24, 1, true]} />
      </mesh>
      <group ref={rings}>
        {[0, 1].map((i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} material={ringMaterial}>
            <ringGeometry args={[0.9, 1, 64]} />
          </mesh>
        ))}
      </group>
    </>
  );
}

export default function CityEventEffects({
  events,
  buildings,
}: {
  events: PlayingEvent[];
  buildings: CityBuildingPresentation[];
}) {
  return (
    <>
      {events.map((e) => {
        const b = buildings[e.building];
        if (!b) return null;
        const h = top(b),
          src = e.from !== undefined ? buildings[e.from] : undefined,
          // 출발 블록의 위치(대상 기준 상대 좌표)
          from = src
            ? new Vector3(src.position[0] - b.position[0], 1.2, src.position[2] - b.position[2])
            : null,
          seconds = EVENT_SECONDS[e.kind],
          color =
            e.kind === "battle"
              ? e.won
                ? COLORS.win
                : COLORS.lose
              : e.kind === "explore"
                ? COLORS.info
                : COLORS.neutral;
        return (
          <group key={e.key} position={[b.position[0], 0, b.position[2]]}>
            {!reduced && e.kind === "battle" && <Battle e={e} at={e.at} h={h} from={from} />}
            {!reduced && e.kind === "explore" && <Explore at={e.at} />}
            {!reduced && e.kind === "negotiate" && <Negotiate at={e.at} from={from} />}
            {!reduced && (e.kind === "complete" || e.kind === "room") && (
              <Complete at={e.at} h={h} small={e.kind === "room"} seconds={seconds} />
            )}
            {!reduced && e.kind === "landmark" && <Landmark at={e.at} />}
            <FloatLabel
              text={e.label}
              color={color}
              at={e.at}
              seconds={seconds}
              y={h + (e.kind === "landmark" ? 8 : 0)}
            />
          </group>
        );
      })}
    </>
  );
}
