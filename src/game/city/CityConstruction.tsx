// 공사 진행 애니메이션: 진행률만큼 비계가 오르고 새 층이 차오르며, 복구 인력이 일할 때만 크레인·인부·불꽃이 움직인다.
// 인력이 없으면 모두 멈춘다(지도만 보고 "공사가 서 있다"를 알 수 있게).
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Group, MeshBasicMaterial } from "three";
import { Block, BoxBatch, Cylinder, noise, type BoxItem } from "./CityGeometry";
import { glowTexture } from "./CityGlow";
import { FLOOR_H } from "./CityShapes";

export type ConstructionKind = "restore" | "expand" | "merge" | "room";

function useSparkMaterial() {
  const m = useMemo(
    () =>
      new MeshBasicMaterial({
        color: "#ffd892",
        map: glowTexture(),
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

/** 용접 불꽃: 정해진 자리에서 번갈아 번쩍인다 */
function Sparks({ spots, working, paused }: { spots: [number, number, number][]; working: boolean; paused: boolean }) {
  const group = useRef<Group>(null),
    material = useSparkMaterial(),
    clock = useRef(0);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    g.visible = working;
    if (!working || paused) return;
    clock.current += Math.min(delta, 0.1);
    g.children.forEach((c, i) => {
      const on = Math.sin(clock.current * 13 + i * 2.1) > 0.7;
      c.scale.setScalar(on ? 0.9 + noise(i + Math.floor(clock.current * 20)) * 1.3 : 0.001);
    });
  });
  return (
    <group ref={group}>
      {spots.map((p, i) => (
        <mesh key={i} position={p} material={material} rotation={[-0.6, 0.7, 0]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
    </group>
  );
}

/** 비계를 따라 오가는 인부(작은 사람 모양) */
function Workers({ count, width, y, z, working, paused }: { count: number; width: number; y: number; z: number; working: boolean; paused: boolean }) {
  const group = useRef<Group>(null),
    clock = useRef(0);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    g.visible = working;
    if (!working || paused) return;
    clock.current += Math.min(delta, 0.1);
    g.children.forEach((c, i) => {
      const t = clock.current * (0.35 + i * 0.07) + i * 1.7,
        x = Math.sin(t) * width * 0.42;
      c.position.set(x, y + Math.abs(Math.sin(t * 9)) * 0.08, z);
      c.rotation.y = Math.cos(t) > 0 ? Math.PI / 2 : -Math.PI / 2;
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: count }, (_, i) => (
        <group key={i}>
          {/* 도시 축척에서도 보이도록 실제보다 크게. 지도는 위에서 내려다보므로 주황 안전모가 눈에 띄게 */}
          <Block at={[0, 0.75, 0]} size={[0.6, 1.05, 0.45]} color={i % 2 ? "#4f6470" : "#5f738b"} />
          <Block at={[0, 1.5, 0]} size={[0.4, 0.4, 0.4]} color="#e2c9a0" />
          <Block at={[0, 1.78, 0]} size={[0.62, 0.2, 0.62]} color="#f28a1e" emissive="#a24e08" />
        </group>
      ))}
    </group>
  );
}

/** 크레인: 팔이 천천히 돌며 짐을 오르내린다 */
function Crane({ at, height, working, paused }: { at: [number, number, number]; height: number; working: boolean; paused: boolean }) {
  const jib = useRef<Group>(null),
    hook = useRef<Group>(null),
    clock = useRef(noise(at[0] + at[2]) * 10);
  useFrame((_, delta) => {
    if (!working || paused) return;
    clock.current += Math.min(delta, 0.1);
    const t = clock.current;
    if (jib.current) jib.current.rotation.y = Math.sin(t * 0.35) * 1.1;
    if (hook.current) {
      // 짐이 내려갔다 올라오며 팔 끝을 오간다
      const cycle = (Math.sin(t * 0.9) + 1) / 2;
      hook.current.position.set(-3 - cycle * 5, -1.5 - (1 - cycle) * (height * 0.55), 0);
    }
  });
  return (
    <group position={at}>
      <Cylinder at={[0, height / 2, 0]} radius={0.3} height={height} color="#b49a52" />
      <group ref={jib} position={[0, height, 0]}>
        <Block at={[-3.5, 0, 0]} size={[13, 0.45, 0.45]} color="#c2a457" />
        <Block at={[2.4, -0.6, 0]} size={[1.4, 1, 1]} color="#5e6b79" />
        <Block at={[0, 0.7, 0]} size={[0.9, 0.9, 0.9]} color="#3b3f57" />
        <group ref={hook} position={[-6, -3, 0]}>
          <Cylinder at={[0, 1.4, 0]} radius={0.03} height={2.8} color="#2e3144" />
          <Block at={[0, -0.2, 0]} size={[1.2, 0.5, 0.9]} color="#8a7a58" />
        </group>
      </group>
    </group>
  );
}

export default function CityConstruction({
  kind,
  w,
  d,
  h,
  progress,
  crew,
  paused,
}: {
  kind: ConstructionKind;
  w: number;
  d: number;
  /** 지금 건물 꼭대기 높이 */
  h: number;
  /** 0–100 */
  progress: number;
  crew: boolean;
  paused: boolean;
}) {
  const p = Math.max(0, Math.min(1, progress / 100));
  // 복구: 비계가 진행률만큼 올라간다(앞면·오른쪽 면)
  const scaffold = useMemo(() => {
    if (kind !== "restore") return { poles: [] as BoxItem[], planks: [] as BoxItem[], top: 0 };
    const top = (h + 0.8) * (0.3 + 0.7 * p),
      poles: BoxItem[] = [],
      planks: BoxItem[] = [];
    const cols = Math.max(3, Math.round(w / 2.6));
    for (let i = 0; i <= cols; i++)
      poles.push({ position: [-w / 2 - 0.4 + (i * (w + 0.8)) / cols, top / 2, d / 2 + 0.7], scale: [0.1, top, 0.1], color: "#a49c76" });
    for (let i = 1; i <= Math.max(2, Math.round(d / 2.6)); i++)
      poles.push({ position: [w / 2 + 0.7, top / 2, -d / 2 + (i * d) / Math.max(2, Math.round(d / 2.6))], scale: [0.1, top, 0.1], color: "#a49c76" });
    for (let y = 1.1; y < top; y += 1.6) {
      planks.push({ position: [0, y, d / 2 + 0.7], scale: [w + 1, 0.12, 0.7], color: "#9a8d64" });
      planks.push({ position: [w / 2 + 0.7, y, 0], scale: [0.7, 0.12, d + 1], color: "#9a8d64" });
    }
    return { poles, planks, top };
  }, [kind, w, d, h, p]);
  const sparkSpots = useMemo((): [number, number, number][] => {
    const y = kind === "restore" ? Math.max(1, scaffold.top - 0.6) : kind === "room" ? h + 0.4 : h + 0.3;
    return [
      [-w * 0.3, y, d / 2 + 0.3],
      [w * 0.25, y * 0.8, d / 2 + 0.3],
      [w / 2 + 0.3, y * 0.9, -d * 0.2],
    ];
  }, [kind, w, d, h, scaffold.top]);
  return (
    <group>
      {/* 바닥 진행 막대와 자재 더미 */}
      {kind !== "room" && (
        <>
          <Block at={[-w * 0.6, 0.8, d * 0.7 + 0.6]} size={[1.6, 1.4, 1.4]} color="#93805c" />
          <Block at={[0, 0.55, d / 2 + 1.6]} size={[w * 0.8, 0.22, 0.15]} color="#353a57" />
          {p > 0 && (
            <Block
              at={[-w * 0.4 + (w * 0.4 * p), 0.55, d / 2 + 1.62]}
              size={[w * 0.8 * p, 0.18, 0.18]}
              color="#c9b67e"
              emissive="#847640"
            />
          )}
        </>
      )}
      {kind === "restore" && (
        <>
          <BoxBatch items={scaffold.poles} />
          <BoxBatch items={scaffold.planks} />
          <Workers count={3} width={w} y={Math.max(1.2, Math.floor((scaffold.top - 0.4) / 1.6) * 1.6 - 0.5)} z={d / 2 + 0.7} working={crew} paused={paused} />
        </>
      )}
      {(kind === "expand" || kind === "merge") && (
        <Crane at={[w * 0.62, 0, -d * 0.62]} height={h + 9} working={crew} paused={paused} />
      )}
      {kind === "expand" && (
        <>
          {/* 새 층: 틀은 다 보이고, 진행률만큼 아래부터 콘크리트가 찬다 */}
          <Block at={[0, h + FLOOR_H / 2, 0]} size={[w, FLOOR_H, d]} color="#c9b67e" opacity={0.22} />
          {p > 0.02 && (
            <Block at={[0, h + (FLOOR_H * p) / 2, 0]} size={[w - 0.1, FLOOR_H * p, d - 0.1]} color="#b6b39a" />
          )}
          {[-1, 1].flatMap((sx) =>
            [-1, 1].map((sz) => (
              <Block key={`${sx}${sz}`} at={[(sx * w) / 2, h + FLOOR_H / 2, (sz * d) / 2]} size={[0.3, FLOOR_H, 0.3]} color="#8a8066" />
            )),
          )}
          <Workers count={2} width={w * 0.8} y={h + FLOOR_H * p} z={d / 2 - 0.6} working={crew} paused={paused} />
        </>
      )}
      {kind === "room" && <RoofLamp h={h} w={w} working={crew} paused={paused} />}
      <Sparks spots={sparkSpots} working={crew} paused={paused} />
    </group>
  );
}

/** 칸 공사: 옥상 위로 솟은 작업등(깜빡이는 빛), 자재 더미, 옥상 인부 두 명, 먼지 */
function RoofLamp({ h, w, working, paused }: { h: number; w: number; working: boolean; paused: boolean }) {
  const lamp = useRef<Group>(null),
    dust = useRef<Group>(null),
    clock = useRef(0),
    glow = useSparkMaterial();
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1);
    const t = clock.current,
      on = !working || Math.sin(t * 6) > -0.3;
    if (lamp.current) lamp.current.visible = on;
    glow.opacity = working ? (on ? 0.9 : 0.15) : 0.35;
    dust.current?.children.forEach((c, i) => {
      const k = (t * 0.5 + i * 0.33) % 1;
      c.position.set(Math.sin(i * 2.3) * 1.5, h + 1.4 + k * 2.5, Math.cos(i * 1.7) * 1.2);
      c.scale.setScalar(working ? 0.3 + k * 0.7 : 0.001);
    });
  });
  return (
    <group position={[w * 0.3, 0, 0]}>
      <Cylinder at={[0, h + 1.6, 0]} radius={0.12} height={3.2} color="#5d6b7b" />
      <group ref={lamp}>
        <Block at={[0, h + 3.3, 0]} size={[0.7, 0.55, 0.7]} color="#f0b24f" emissive="#e5a03a" />
      </group>
      <mesh position={[0, h + 3.3, 0]} material={glow} rotation={[-0.6, 0.7, 0]} scale={4}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <Block at={[-1.6, h + 1.3, 0.9]} size={[1.4, 0.7, 1]} color="#93805c" />
      <Workers count={2} width={w * 0.5} y={h + 0.9} z={-0.8} working={working} paused={paused} />
      <group ref={dust}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <icosahedronGeometry args={[0.6, 0]} />
            <meshBasicMaterial color="#d6cfb4" transparent opacity={0.45} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
