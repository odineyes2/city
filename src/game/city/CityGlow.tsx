// 빛 번짐: 후처리 대신 가산 혼합 반투명 판을 창빛 앞에 띄운다. 밤일수록 진해지고 낮에는 그리지 않는다.
// 장면 전체를 다른 색 처리 경로로 보내지 않아 기존 연무 색이 그대로이고 휴대폰에서도 가볍다.
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  CanvasTexture,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import { skyState } from "./CitySky";

const GLOW_START = 0.25;
let texture: CanvasTexture | null = null;
export function glowTexture() {
  if (texture) return texture;
  const size = 128,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!,
    gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  texture = new CanvasTexture(canvas);
  return texture;
}

export function Glow({
  at,
  size,
  strength,
  color = "#e0b46e",
  rotation = [0, 0, 0],
  blink = 0,
  always = 0,
}: {
  at: [number, number, number];
  size: [number, number];
  /** 0–1. 켜진 창 비율·전력 공급 등 */
  strength: number;
  color?: string;
  rotation?: [number, number, number];
  /** 0이 아니면 이 주기(초)로 깜빡이는 항공등 */
  blink?: number;
  /** 낮에도 남는 최소 밝기 */
  always?: number;
}) {
  const mesh = useRef<Mesh>(null),
    map = useMemo(glowTexture, []),
    clock = useRef(Math.random() * 10);
  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    clock.current += delta;
    // 밤 강조가 GLOW_START 아래(낮·아침 안개 등)면 판을 아예 그리지 않는다. 큰 반투명 판의 덧그리기를 줄인다.
    const on = blink ? (clock.current % blink) / blink < 0.45 : true,
      night = Math.max(
        always,
        (skyState.glow - GLOW_START) / (1 - GLOW_START),
      ),
      opacity = night * strength * 0.6 * (on ? 1 : 0);
    m.visible = opacity > 0.03;
    if (m.visible) (m.material as MeshBasicMaterial).opacity = opacity;
  });
  return (
    <mesh ref={mesh} position={at} rotation={rotation} renderOrder={3} visible={false}>
      <planeGeometry args={size} />
      <meshBasicMaterial
        map={map}
        color={color}
        transparent
        opacity={0}
        depthWrite={false}
        blending={AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  );
}
