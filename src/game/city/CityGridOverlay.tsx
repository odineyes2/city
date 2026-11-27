// 그리드 보기: 3D 도시 위(블록 바닥)에 소유 색 판·테두리·이름표를 덧그린다. 건물과 카메라는 그대로 둔다.
import { memo, useEffect, useMemo } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { CanvasTexture } from "three";
import type { CityBuildingPresentation } from "../presentation/GamePresentation";
import { GRID_COLORS, tileLines, tileStyle } from "./gridInfo";

const TILE = 17.4, // 블록(연석 15.8)보다 조금 넓게, 도로 폭은 남긴다
  Y = 0.62;

function TileLabel({
  lines,
  rooms,
  highlight,
}: {
  lines: [string, string, string];
  rooms: { built: number; building: number; total: number } | null;
  highlight: boolean;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 420;
    canvas.height = 150;
    const g = canvas.getContext("2d")!;
    g.fillStyle = highlight ? "#24392cf2" : "#16231bdd";
    g.beginPath();
    g.roundRect(2, 2, 416, 146, 14);
    g.fill();
    g.strokeStyle = highlight ? GRID_COLORS.selected : "#7d8a6c";
    g.lineWidth = highlight ? 4 : 2;
    g.stroke();
    g.fillStyle = "#eef0dc";
    g.font = '600 34px "Noto Sans KR", sans-serif';
    g.fillText(lines[0], 18, 46);
    g.fillStyle = "#c3cdb2";
    g.font = '26px "Noto Sans KR", sans-serif';
    g.fillText(lines[1], 18, 86);
    if (rooms && rooms.total > 0) {
      const per = Math.min(28, 380 / rooms.total);
      for (let i = 0; i < rooms.total; i++) {
        const x = 18 + i * per;
        if (i < rooms.built) g.fillStyle = GRID_COLORS.built;
        else if (i < rooms.built + rooms.building) g.fillStyle = GRID_COLORS.building;
        else g.fillStyle = "transparent";
        g.fillRect(x, 104, per - 5, 16);
        g.strokeStyle = GRID_COLORS.empty;
        g.lineWidth = 2;
        g.strokeRect(x, 104, per - 5, 16);
      }
      if (lines[2]) {
        g.fillStyle = "#c3cdb2";
        g.font = '22px "Noto Sans KR", sans-serif';
        g.textAlign = "right";
        g.fillText(lines[2], 402, 120);
      }
    } else if (lines[2]) {
      g.fillStyle = GRID_COLORS.next;
      g.font = '600 26px "Noto Sans KR", sans-serif';
      g.fillText(lines[2], 18, 126);
    }
    return new CanvasTexture(canvas);
  }, [lines, rooms, highlight]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={[0, 2, TILE * 0.28]} scale={[13, 4.6, 1]} renderOrder={20}>
      <spriteMaterial map={texture} transparent depthTest={false} fog={false} toneMapped={false} />
    </sprite>
  );
}

const Tile = memo(function Tile({
  b,
  selected,
  annexName,
  onSelect,
  onContext,
}: {
  b: CityBuildingPresentation;
  selected: boolean;
  annexName?: string;
  onSelect: (id: number) => void;
  onContext: (id: number, x: number, y: number, kind: "right" | "press" | "open") => void;
}) {
  const style = tileStyle(b, selected),
    h = TILE / 2,
    // 표시 글이 바뀔 때만 이름표 텍스처를 새로 만든다(시계가 돌 때마다 b 객체는 새로 온다).
    key = tileLines(b, annexName).join("|"),
    lines = useMemo(() => key.split("|") as [string, string, string], [key]),
    rooms = useMemo(
      () =>
        b.owned && b.roomsTotal
          ? { built: b.roomsBuilt, building: b.roomsBuilding, total: b.roomsTotal }
          : null,
      [b.owned, b.roomsBuilt, b.roomsBuilding, b.roomsTotal],
    );
  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 6) onSelect(b.id);
  };
  // 우클릭(오른쪽 버튼을 뗄 때)·길게 누르기(터치를 누를 때 시작)로 건물 메뉴. 끌기 여부는 도시 화면이 판단한다.
  // 더블클릭으로 건물 보기(끌다가 놓은 경우는 제외)
  const openOnDouble = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 6) onContext(b.id, e.nativeEvent.clientX, e.nativeEvent.clientY, "open");
  };
  const open = (e: ThreeEvent<PointerEvent>) => {
    const n = e.nativeEvent;
    if (n.type === "pointerup" && n.button === 2) {
      e.stopPropagation();
      onContext(b.id, n.clientX, n.clientY, "right");
    } else if (n.type === "pointerdown" && n.pointerType === "touch")
      onContext(b.id, n.clientX, n.clientY, "press");
  };

  return (
    <group position={[b.position[0], 0, b.position[2]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, Y, 0]} onClick={select} onDoubleClick={openOnDouble} onPointerUp={open} onPointerDown={open} renderOrder={5}>
        <planeGeometry args={[TILE, TILE]} />
        <meshBasicMaterial
          color={style.fill}
          transparent
          opacity={style.opacity}
          depthWrite={false}
          fog={false}
          toneMapped={false}
        />
      </mesh>
      <Line
        points={[
          [-h, Y + 0.05, -h],
          [h, Y + 0.05, -h],
          [h, Y + 0.05, h],
          [-h, Y + 0.05, h],
          [-h, Y + 0.05, -h],
        ]}
        color={style.border}
        lineWidth={style.width}
        dashed={style.dashed}
        dashSize={1.6}
        gapSize={1}
        renderOrder={6}
        depthTest={false}
      />
      <TileLabel lines={lines} rooms={rooms} highlight={selected} />
    </group>
  );
});

function CityGridOverlay({
  buildings,
  selected,
  onSelect,
  onContext,
}: {
  buildings: CityBuildingPresentation[];
  selected: number;
  onSelect: (id: number) => void;
  onContext: (id: number, x: number, y: number, kind: "right" | "press" | "open") => void;
}) {
  const names = new Map(buildings.map((b) => [b.id, b.name]));
  return (
    <group>
      {/* 병합 단지: 도로 위 연결 띠 */}
      {buildings.flatMap((b) =>
        b.links.map((l) => (
          <mesh
            key={`${b.id}:${l.dx}:${l.dz}`}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[b.position[0] + l.dx / 2, Y + 0.02, b.position[2] + l.dz / 2]}
            renderOrder={5}
          >
            <planeGeometry
              args={l.dx !== 0 ? [Math.abs(l.dx) - TILE, 6] : [6, Math.abs(l.dz) - TILE]}
            />
            <meshBasicMaterial
              color={l.pending ? GRID_COLORS.building : GRID_COLORS.ours}
              transparent
              opacity={l.pending ? 0.45 : 0.7}
              depthWrite={false}
              fog={false}
              toneMapped={false}
            />
          </mesh>
        )),
      )}
      {buildings.map((b) => (
        <Tile
          key={b.id}
          b={b}
          selected={b.id === selected}
          annexName={b.annexOf !== null ? names.get(b.annexOf) : undefined}
          onSelect={onSelect}
          onContext={onContext}
        />
      ))}
    </group>
  );
}
export default memo(CityGridOverlay);
