// 합류를 기다리는 방문자: 쉘터 블록 둘레 도로를 걸어 다닌다. 누르면 결정 카드가 열린다.
// 생김새(피부·머리·옷)는 초상화·건물 안 인물과 같은 규칙을 쓴다.
import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { CanvasTexture, Group, SpriteMaterial } from "three";
import type { Visitor } from "../../model";
import { residentLook, css, seedOf } from "../building/residentLook";
import { Block } from "./CityGeometry";

const ROAD = 10.2, // 블록 중심에서 둘레 도로 가운데까지
  SPEED = 1.7;
/** 둘레(사각형)를 따라 거리 d만큼 간 자리와 방향 */
function alongBlock(d: number): [number, number, number] {
  const side = ROAD * 2,
    total = side * 4,
    t = ((d % total) + total) % total,
    edge = Math.floor(t / side),
    k = t - edge * side - ROAD;
  if (edge === 0) return [k, ROAD, 0];
  if (edge === 1) return [ROAD, -k, -Math.PI / 2];
  if (edge === 2) return [-k, -ROAD, Math.PI];
  return [-ROAD, k, Math.PI / 2];
}

function tagMaterial(name: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 88;
  const g = canvas.getContext("2d")!,
    text = `${name} · 합류 대기`;
  g.font = '600 32px "Noto Sans KR", sans-serif';
  const w = Math.min(310, g.measureText(text).width + 44);
  g.fillStyle = "#101a14eb";
  g.beginPath();
  g.roundRect((320 - w) / 2, 8, w, 70, 35);
  g.fill();
  g.strokeStyle = "#e0c471";
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = "#f0dc98";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 160, 45);
  return new SpriteMaterial({ map: new CanvasTexture(canvas), transparent: true, depthTest: false, fog: false, toneMapped: false });
}

function Walker({
  v,
  index,
  paused,
  timeScale = 1,
  onOpen,
}: {
  v: Visitor;
  index: number;
  paused: boolean;
  /** 게임 배속: 걷는 속도가 이만큼 빨라진다 */
  timeScale?: number;
  onOpen?: (id: string) => void;
}) {
  const body = useRef<Group>(null),
    legL = useRef<Group>(null),
    legR = useRef<Group>(null),
    clock = useRef(index * 9 + (seedOf(v.id) % 7)),
    look = residentLook(v.id, v.gender, v.role),
    female = v.gender === "female",
    tag = useMemo(() => tagMaterial(v.name), [v.name]);
  useEffect(() => () => {
    tag.map?.dispose();
    tag.dispose();
  }, [tag]);
  useFrame((_, delta) => {
    if (!paused) clock.current += Math.min(delta, 0.1) * (timeScale || 1);
    const t = clock.current,
      // 걷다가 가끔 멈춰 둘러본다
      walking = Math.sin(t * 0.35 + index) > -0.55,
      [x, z, yaw] = alongBlock(t * SPEED + index * 13);
    if (body.current) {
      body.current.position.set(x, 0, z);
      body.current.rotation.y = walking ? yaw : yaw + Math.sin(t * 1.3) * 0.8;
    }
    const swing = walking && !paused ? Math.sin(t * 9) * 0.6 : 0;
    if (legL.current) legL.current.rotation.x = swing;
    if (legR.current) legR.current.rotation.x = -swing;
  });
  const open = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onOpen?.(v.id);
  };
  return (
    <group ref={body} onClick={open}>
      {/* 눈에 띄는 발밑 고리 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.62, 0]}>
        <ringGeometry args={[0.8, 1.05, 24]} />
        <meshBasicMaterial color="#e0c471" transparent opacity={0.8} depthWrite={false} fog={false} />
      </mesh>
      {/* 도시 축척에서도 보이게 실제보다 크게 */}
      <group ref={legL} position={[-0.22, 1.1, 0]}>
        <Block at={[0, -0.4, 0]} size={[0.26, 0.8, 0.28]} color="#3d415b" />
      </group>
      <group ref={legR} position={[0.22, 1.1, 0]}>
        <Block at={[0, -0.4, 0]} size={[0.26, 0.8, 0.28]} color="#3d415b" />
      </group>
      <Block at={[0, 1.55, 0]} size={[female ? 0.66 : 0.76, 0.95, 0.42]} color={css(look.shirt)} />
      <Block at={[0, 2.3, 0]} size={[0.5, 0.5, 0.5]} color={css(look.skin)} />
      {/* 머리: 여성은 뒤로 내려오는 머리, 남성은 짧은 머리 */}
      <Block at={[0, 2.6, 0]} size={[0.56, 0.18, 0.56]} color={css(look.hair)} />
      {female && <Block at={[0, 2.25, -0.22]} size={[0.56, 0.7, 0.16]} color={css(look.hair)} />}
      {/* 짐 보따리 */}
      <Block at={[0, 1.65, -0.32]} size={[0.5, 0.6, 0.26]} color="#7a6646" />
      <sprite position={[0, 4.1, 0]} scale={[6.4, 1.76, 1]} material={tag} renderOrder={27} />
    </group>
  );
}

export default function CityVisitors({
  visitors,
  home,
  paused,
  timeScale = 1,
  onOpen,
}: {
  visitors: Visitor[];
  /** 쉘터 블록 중심 */
  home: [number, number, number];
  paused: boolean;
  timeScale?: number;
  onOpen?: (id: string) => void;
}) {
  return (
    <group position={[home[0], 0, home[2]]}>
      {visitors.map((v, i) => (
        <Walker key={v.id} v={v} index={i} paused={paused} timeScale={timeScale} onOpen={onOpen} />
      ))}
    </group>
  );
}
