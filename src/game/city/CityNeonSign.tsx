// 밤 간판과 첫 점등(ART_BIBLE 1·4절): 운영 중이고 전력이 들어온 우리 건물에만 단다.
// 낮에는 칠한 간판처럼 강조색 하나, 밤에는 시안·마젠타·노랑으로 빛난다. 색은 용도로 정한다.
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Color, type Mesh, type MeshBasicMaterial } from "three";
import { skyState } from "./CitySky";
import { glowTexture } from "./CityGlow";

const NEON = { cyan: "#3fd0e0", magenta: "#e2477e", yellow: "#f2d23c" } as const;
const byType: Record<string, keyof typeof NEON> = {
  lab: "cyan", substation: "cyan", machine: "cyan", waterworks: "cyan", clinic: "cyan", tower: "cyan",
  market: "magenta", store: "magenta", residential: "magenta", rooftop: "magenta",
};
export const neonColor = (type: string) => NEON[byType[type] ?? "yellow"];

const night = () => Math.min(1, Math.max(0, (skyState.glow - 0.15) / 0.85));

function GlowPlane({ at, size, color, rotation = [0, 0, 0], level }: {
  at: [number, number, number]; size: [number, number]; color: string;
  rotation?: [number, number, number]; level: () => number;
}) {
  const mesh = useRef<Mesh>(null), map = useMemo(glowTexture, []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const o = level();
    m.visible = o > 0.03;
    if (m.visible) (m.material as MeshBasicMaterial).opacity = o;
  });
  return (
    <mesh ref={mesh} position={at} rotation={rotation} renderOrder={3} visible={false} raycast={() => null}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={map} color={color} transparent opacity={0} depthWrite={false}
        blending={AdditiveBlending} toneMapped={false} />
    </mesh>
  );
}

export function NeonSign({ type, w, h, d, power, open }: {
  type: string; w: number; h: number; d: number; power: number; open: boolean;
}) {
  const hex = neonColor(type);
  const base = useMemo(() => new Color(hex), [hex]),
    // 낮: 꺼진 관이 아니라 칠한 간판 색(조금 차분하게)
    day = useMemo(() => new Color(hex).lerp(new Color("#3b4170"), 0.25), [hex]);
  const tubes = useRef<MeshBasicMaterial[]>([]);
  useFrame(() => {
    const n = night();
    for (const m of tubes.current)
      if (m) m.color.copy(day).lerp(base, n).multiplyScalar(1 + 0.7 * n);
  });
  const tube = (i: number) => (m: MeshBasicMaterial | null) => { if (m) tubes.current[i] = m; };
  const bladeH = Math.min(h * 0.5, 6.5), bladeY = Math.max(bladeH / 2 + 3, h * 0.55);
  const glow = (k: number) => () => night() * power * k;
  return (
    <group>
      {/* 정면 처마 위 가로 네온 띠 */}
      <mesh position={[0, 2.95, d / 2 + 0.16]} raycast={() => null}>
        <boxGeometry args={[w * 0.62, 0.13, 0.08]} />
        <meshBasicMaterial ref={tube(0)} toneMapped={false} />
      </mesh>
      <GlowPlane at={[0, 2.95, d / 2 + 0.4]} size={[w * 0.95, 2.2]} color={hex} level={glow(0.55)} />
      {!open && (
        <>
          {/* 오른쪽 모서리에서 튀어나온 세로 돌출 간판: 남색 판에 네온 테두리 */}
          <mesh position={[w / 2 - 0.35, bladeY, d / 2 + 0.6]} raycast={() => null}>
            <boxGeometry args={[0.16, bladeH, 1.0]} />
            <meshStandardMaterial color="#2a2f52" roughness={0.7} />
          </mesh>
          {[-0.52, 0.52].map((z, i) => (
            <mesh key={z} position={[w / 2 - 0.35, bladeY, d / 2 + 0.6 + z]} raycast={() => null}>
              <boxGeometry args={[0.2, bladeH, 0.07]} />
              <meshBasicMaterial ref={tube(1 + i)} toneMapped={false} />
            </mesh>
          ))}
          {[1, -1].map((s, i) => (
            <mesh key={s} position={[w / 2 - 0.35, bladeY + s * (bladeH / 2), d / 2 + 0.6]} raycast={() => null}>
              <boxGeometry args={[0.2, 0.07, 1.1]} />
              <meshBasicMaterial ref={tube(3 + i)} toneMapped={false} />
            </mesh>
          ))}
          <GlowPlane at={[w / 2 - 0.1, bladeY, d / 2 + 0.6]} size={[3.2, bladeH * 1.5]}
            rotation={[0, Math.PI / 2, 0]} color={hex} level={glow(0.6)} />
          <GlowPlane at={[w / 2 - 0.35, bladeY, d / 2 + 1.3]} size={[2.4, bladeH * 1.4]}
            color={hex} level={glow(0.45)} />
        </>
      )}
    </group>
  );
}

/** 첫 점등: 건물 앞 땅과 벽에 따뜻한 빛이 확 번졌다가 2~3초에 걸쳐 가라앉는다(낮에도 보인다). */
export function IgniteFlash({ w, h, d }: { w: number; h: number; d: number }) {
  const t = useRef(0);
  useFrame((_, delta) => { t.current += Math.min(delta, 0.1); });
  const level = (k: number) => () => {
    const x = t.current;
    if (x > 3.2) return 0;
    // 형광등이 붙는 0.9초 동안은 약하게 들쑥날쑥, 그 뒤 크게 번졌다가 사라진다
    const catching = x < 0.9 ? 0.25 * (Math.sin(x * 40) > 0.2 ? 1 : 0.2) : 0;
    const bloom = x >= 0.9 ? Math.exp(-(x - 0.9) * 1.6) : 0;
    return (catching + bloom) * k;
  };
  return (
    <group>
      <GlowPlane at={[0, 0.7, d / 2 + 4]} size={[w * 2.2, 10]} rotation={[-Math.PI / 2, 0, 0]}
        color="#ffb65c" level={level(0.9)} />
      <GlowPlane at={[0, h * 0.5, d / 2 + 0.8]} size={[w * 2, h * 1.6]} color="#ffc46e" level={level(0.7)} />
      <GlowPlane at={[w / 2 + 0.8, h * 0.5, 0]} size={[d * 2, h * 1.6]} rotation={[0, Math.PI / 2, 0]}
        color="#ffc46e" level={level(0.6)} />
    </group>
  );
}
