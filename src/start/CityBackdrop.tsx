// 시작 화면 유리벽 뒤로 보이는 도시: 게임과 같은 3D 장면을 UI 없이, 입력 없이 그린다.
// 카메라는 게임 첫 시점에서 아주 천천히 좌우로 흔들리고, settle이면 첫 시점으로 돌아가
// 게임 화면과 겹쳐 바뀔 때 어긋나지 않게 한다.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import CityScene from "../game/city/CityScene";
import { presentGame } from "../game/presentation/GamePresentation";
import { supportsWebGL } from "../game/city/WebGLSupport";
import type { GameState } from "../model";
import type { Weather } from "../weather";

const cameraOptions = {
  position: [10, 90, 35] as [number, number, number],
  zoom: 6.1,
  near: 0.5,
  far: 400,
};
const glOptions = { antialias: true, powerPreference: "high-performance" as const };
const intent = { action: "overview" as const, serial: 0 };
const noop = () => {};
const UP = new Vector3(0, 1, 0);
const still =
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function Drift({ settle }: { settle: boolean }) {
  const camera = useThree((s) => s.camera),
    controls = useThree((s) => s.controls) as unknown as {
      target: Vector3;
      update: () => void;
    } | null;
  const angle = useRef(0),
    time = useRef(0);
  useFrame((_, delta) => {
    if (!controls || still) return;
    const dt = Math.min(delta, 0.1);
    time.current += dt;
    const next = settle
      ? angle.current * Math.exp(-dt * 3.5)
      : Math.sin(time.current * 0.08) * 0.16;
    const offset = camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(UP, next - angle.current);
    camera.position.copy(controls.target).add(offset);
    angle.current = next;
    controls.update();
  });
  return null;
}

export default function CityBackdrop({
  game,
  settle,
  onReady,
  weather,
  dayTime,
}: {
  game: GameState;
  settle: boolean;
  onReady: () => void;
  /** 유리창 효과와 맞춘 날씨·시각(미리보기 주소로 바꿀 수 있다) */
  weather: Weather;
  dayTime: number;
}) {
  const [supported] = useState(() => supportsWebGL());
  const presentation = useMemo(
    // 게임이 멈춰 있어도 배경의 구름·연기·불빛은 움직이게 한다.
    () => ({ ...presentGame(game, 0), paused: false, weather, dayTime }),
    [game, weather, dayTime],
  );
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    if (!supported) return;
    // 첫 장면이 그려질 시간을 조금 준 뒤 서서히 드러낸다.
    const t = window.setTimeout(() => ready.current(), 350);
    return () => window.clearTimeout(t);
  }, [supported]);
  if (!supported) return null;
  return (
    <Canvas
      frameloop="always"
      shadows="percentage"
      orthographic
      camera={cameraOptions}
      dpr={[1, 1.25]}
      gl={glOptions}
    >
      <CityScene
        presentation={presentation}
        selected={0}
        onSelect={noop}
        onContext={noop}
        intent={intent}
        onMetrics={noop}
        active
        visitors={game.visitors}
      />
      <Drift settle={settle} />
    </Canvas>
  );
}
