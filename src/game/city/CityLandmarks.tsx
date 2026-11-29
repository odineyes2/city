// 도시 바깥 구조물(댐·저수지·잔해 산·고가도로·강·다리)을 하나씩 따로 그리고, 눌러서 선택하게 한다.
// 구조물마다 모양은 landmarks.ts의 parts()이고, 선택되면 은은하게 밝아진다.
import { memo, useMemo } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { FadeBatch } from "./CityOutskirts";
import { LANDMARKS, type Landmark, type LandmarkId } from "./landmarks";

const LandmarkModel = memo(function LandmarkModel({
  landmark,
  selected,
  onSelect,
}: {
  landmark: Landmark;
  selected: boolean;
  onSelect?: (id: LandmarkId) => void;
}) {
  const items = useMemo(() => landmark.parts(), [landmark]);
  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    // 끌어서 지도를 옮긴 경우는 선택하지 않는다(건물과 같은 기준)
    if (e.delta < 6) onSelect?.(landmark.id);
  };
  return (
    <group
      name={`landmark-${landmark.id}`}
      onClick={select}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      <FadeBatch items={items} highlight={selected} />
    </group>
  );
});

export default function CityLandmarks({
  selected,
  onSelect,
}: {
  selected: LandmarkId | null;
  onSelect?: (id: LandmarkId) => void;
}) {
  return (
    <>
      {LANDMARKS.map((l) => (
        <LandmarkModel
          key={l.id}
          landmark={l}
          selected={selected === l.id}
          onSelect={onSelect}
        />
      ))}
    </>
  );
}
