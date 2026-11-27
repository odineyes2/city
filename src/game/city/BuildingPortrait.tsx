// 선택 카드의 건물 초상: 선택한 건물 하나만 3/4 시점으로 그린다. 바뀔 때만 다시 그린다(frameloop=demand).
// 층수·복구 상태·시설·소유가 도시와 같은 CityBuilding으로 그려지므로 실제 상태 그대로다.
import { memo, useEffect, useMemo } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import type { CityBuildingPresentation } from "../presentation/GamePresentation";
import CityBuilding from "./CityBuilding";
import { Block } from "./CityGeometry";
import { FLOOR_H, shapeOf } from "./CityShapes";
import { skyAt } from "./CitySky";
import { GROWTH } from "../../config";

const noop = () => {};
const css = ([r, g, b]: number[]) =>
  `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;

/** 건물 크기에 맞춰 카메라를 맞춘다(가로·높이 모두 들어오게). */
function Framing({ w, d, h }: { w: number; d: number; h: number }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const span = Math.hypot(w, d) + 4,
      zoom = Math.min(size.width / (span * 1.15), size.height / ((h + span * 0.45) * 1.15));
    camera.position.set(28, 22 + h * 0.4, 30);
    camera.zoom = zoom;
    camera.lookAt(0, h * 0.42, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, w, d, h, invalidate]);
  return null;
}

function BuildingPortrait({
  building,
  dayTime,
}: {
  building: CityBuildingPresentation;
  /** 30분 단위로 반올림한 시계 시각(호출하는 쪽에서 반올림) */
  dayTime: number;
}) {
  const solo = useMemo(
      () => ({ ...building, position: [0, 0, 0] as [number, number, number], links: [] }),
      [building],
    ),
    [w, , d] = shapeOf(building.type),
    storeys = building.complexSize > 1 ? Math.min(building.level, GROWTH.podiumLevels) : building.level,
    h = FLOOR_H * storeys + 2,
    sky = skyAt(dayTime),
    night = sky.glow > 0.5;
  // 배경은 지금 시각의 하늘(연무) 색에서 땅빛으로 내려가는 그라데이션
  const background = `linear-gradient(180deg, ${css(sky.haze.map((v) => Math.min(1, v * 1.15)))} 0%, ${css(sky.haze)} 55%, ${css(sky.ground)} 100%)`;
  return (
    <div
      className={`building-portrait ${building.known ? "" : "unknown"}`}
      style={{ background }}
      aria-hidden
    >
      <Canvas
        frameloop="demand"
        orthographic
        camera={{ position: [28, 26, 30], zoom: 8, near: 0.1, far: 400 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
      >
        <Framing w={w} d={d} h={h} />
        <hemisphereLight args={[css(sky.sky), css(sky.ground), night ? 0.9 : sky.hemiI]} />
        <ambientLight intensity={night ? 0.35 : sky.ambient + 0.1} />
        <directionalLight position={[-20, 40, 30]} intensity={night ? 0.9 : sky.sunI} color={css(sky.sun)} />
        {/* 블록 바닥 */}
        <Block at={[0, 0.05, 0]} size={[w + 6, 0.3, d + 6]} color="#5f665a" />
        <CityBuilding
          building={solo}
          selected={false}
          paused
          onSelect={noop}
          onContext={noop}
        />
      </Canvas>
      {!building.known && <span className="portrait-unknown">미탐사</span>}
    </div>
  );
}
export default memo(
  BuildingPortrait,
  (a, b) =>
    // 시계는 계속 흐르므로 30분 단위로 반올림한 값이 바뀔 때만 하늘색을 다시 그린다.
    a.dayTime === b.dayTime &&
    a.building.id === b.building.id &&
    a.building.status === b.building.status &&
    a.building.level === b.building.level &&
    a.building.facility === b.building.facility &&
    a.building.condition === b.building.condition &&
    a.building.owned === b.building.owned &&
    a.building.known === b.building.known &&
    a.building.active === b.building.active &&
    a.building.projectKind === b.building.projectKind &&
    a.building.complexSize === b.building.complexSize,
);
