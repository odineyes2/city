// 다음에 할 일을 지도에서 바로 보이게: 개척 가능한 블록은 바닥 테두리가 숨 쉬듯 밝아졌다 어두워지고,
// 문제가 있는 우리 건물 위에는 "!"와 짧은 이유가 떠서 흔들린다. 일시정지 중에도 움직인다(안내 표시).
import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { CanvasTexture, Group, MeshBasicMaterial, Sprite, SpriteMaterial } from "three";
import type { CityBuildingPresentation } from "../presentation/GamePresentation";
import { GRID_COLORS, nextStep, problemKind, PROBLEM_STYLE } from "./gridInfo";
import { FLOOR_H } from "./CityShapes";
import { GROWTH } from "../../config";
import { landmarkById } from "./landmarks";

const TILE = 17.4,
  Y = 0.66;
const reduced =
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** 숨쉬기: 2.4초 주기로 0.3–1 */
const breath = (t: number, phase = 0) =>
  reduced ? 0.8 : 0.3 + 0.7 * (0.5 + 0.5 * Math.sin((t / 2.4) * Math.PI * 2 + phase));
/** 건물(또는 단지 탑) 꼭대기 높이 */
function topOf(b: CityBuildingPresentation) {
  const podium = b.complexSize > 1 ? Math.min(b.level, GROWTH.podiumLevels) : b.level,
    tower = b.complexSize > 1 && b.annexOf === null ? Math.max(0, b.level - GROWTH.podiumLevels) : 0;
  return FLOOR_H * (podium + tower);
}

function pillTexture(text: string, color: string, bang: boolean) {
  const canvas = document.createElement("canvas");
  const probe = canvas.getContext("2d")!;
  probe.font = '600 38px "Noto Sans KR", sans-serif';
  // 긴 글(갱단 표지)은 그림을 넓힌다. 짧은 표지는 예전처럼 256px
  const pad = bang ? 84 : 44,
    width = Math.max(256, Math.ceil(probe.measureText(text).width + pad + 8));
  canvas.width = width;
  canvas.height = 96;
  const g = canvas.getContext("2d")!;
  g.font = '600 38px "Noto Sans KR", sans-serif';
  const textW = g.measureText(text).width,
    w = Math.min(width - 6, textW + pad),
    x = (width - w) / 2;
  g.fillStyle = "#101a14eb";
  g.beginPath();
  g.roundRect(x, 10, w, 76, 38);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.stroke();
  g.textBaseline = "middle";
  if (bang) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x + 40, 48, 25, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#101a14";
    g.font = '800 38px "Noto Sans KR", sans-serif';
    g.textAlign = "center";
    g.fillText("!", x + 40, 50);
    g.textAlign = "left";
    g.font = '600 38px "Noto Sans KR", sans-serif';
    g.fillStyle = color;
    g.fillText(text, x + 74, 50);
  } else {
    g.fillStyle = color;
    g.textAlign = "center";
    g.fillText(text, width / 2, 50);
  }
  return new CanvasTexture(canvas);
}
function usePill(text: string, color: string, bang: boolean) {
  const material = useMemo(
    () =>
      new SpriteMaterial({
        map: pillTexture(text, color, bang),
        transparent: true,
        depthTest: false,
        fog: false,
        toneMapped: false,
      }),
    [text, color, bang],
  );
  useEffect(() => () => {
    material.map?.dispose();
    material.dispose();
  }, [material]);
  return material;
}

/** 개척 가능 블록: 숨 쉬는 바닥 테두리와 옅은 바닥빛(+ 3D에서는 작은 표지) */
function Frontier({ b, showTag }: { b: CityBuildingPresentation; showTag: boolean }) {
  const line = useRef<{ material: { opacity: number } }>(null),
    fill = useMemo(
      () =>
        new MeshBasicMaterial({
          color: GRID_COLORS.next,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      [],
    ),
    tag = usePill(nextStep(b), GRID_COLORS.next, false),
    phase = b.id * 0.7;
  useEffect(() => () => fill.dispose(), [fill]);
  useFrame(({ clock }) => {
    const k = breath(clock.elapsedTime, phase);
    if (line.current) line.current.material.opacity = 0.35 + 0.65 * k;
    fill.opacity = 0.05 + 0.13 * k;
    tag.opacity = 0.65 + 0.35 * k;
  });
  const h = TILE / 2;
  return (
    <group position={[b.position[0], 0, b.position[2]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, Y, 0]} material={fill} renderOrder={5} raycast={() => null}>
        <planeGeometry args={[TILE, TILE]} />
      </mesh>
      <Line
        ref={line as never}
        points={[
          [-h, Y + 0.05, -h],
          [h, Y + 0.05, -h],
          [h, Y + 0.05, h],
          [-h, Y + 0.05, h],
          [-h, Y + 0.05, -h],
        ]}
        color={GRID_COLORS.next}
        lineWidth={3}
        transparent
        depthTest={false}
        renderOrder={6}
      />
      {showTag && (
        <sprite position={[0, topOf(b) + 2.6, 0]} scale={[7.5, 2.8, 1]} material={tag} renderOrder={25} />
      )}
    </group>
  );
}

/** 문제 표시: 건물 위에서 위아래로 흔들리는 "!" 배지 */
function Problem({ b, selected, grid }: { b: CityBuildingPresentation; selected: boolean; grid: boolean }) {
  const kind = problemKind(b)!,
    style = PROBLEM_STYLE[kind],
    material = usePill(style.label, style.color, true),
    sprite = useRef<Sprite>(null),
    // 그리드 보기는 칸 이름표와 겹치지 않게 칸 뒤쪽으로
    base = topOf(b) + 3.4,
    back = grid ? -TILE * 0.32 : 0,
    phase = b.id * 1.3;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (sprite.current) sprite.current.position.y = base + (reduced ? 0 : Math.sin(t * 2.6 + phase) * 0.45);
    material.opacity = reduced ? 1 : 0.8 + 0.2 * Math.sin(t * 5.2 + phase);
  });
  return (
    <sprite
      ref={sprite}
      position={[b.position[0], base, b.position[2] + back]}
      scale={[7.2, 2.7, 1]}
      material={material}
      renderOrder={26}
    />
  );
}

/** 갱단 표지: 행동대장·두목이 지키는 곳, 잠긴 본거지(녹슨 주홍) */
function GangMark({ b }: { b: CityBuildingPresentation }) {
  const material = usePill(b.gangMark ?? "", "#f0866c", false),
    sprite = useRef<Sprite>(null),
    base = topOf(b) + 4.6,
    phase = b.id * 1.1;
  useFrame(({ clock }) => {
    if (sprite.current) sprite.current.position.y = base + (reduced ? 0 : Math.sin(clock.elapsedTime * 1.6 + phase) * 0.3);
  });
  // 그림 너비에 맞춘 가로 크기(높이 2.8 = 96px)
  const w = (2.8 * ((material.map?.image as HTMLCanvasElement | undefined)?.width ?? 256)) / 96;
  return (
    <sprite ref={sprite} position={[b.position[0], base, b.position[2]]} scale={[w, 2.8, 1]} material={material} renderOrder={27} />
  );
}

/** 되찾고 아직 수리하지 않은 건물: "수리 필요" 표지(고장·침수 "!"와 다른 호박색) */
function RepairMark({ b }: { b: CityBuildingPresentation }) {
  const material = usePill(b.wear === "battle" ? "🔧 전투 피해 · 수리" : "🔧 수리 필요", "#f0b85a", false),
    sprite = useRef<Sprite>(null),
    base = topOf(b) + 2.8,
    phase = b.id * 0.8;
  useFrame(({ clock }) => {
    if (sprite.current) sprite.current.position.y = base + (reduced ? 0 : Math.sin(clock.elapsedTime * 1.8 + phase) * 0.3);
  });
  const w = (2.8 * ((material.map?.image as HTMLCanvasElement | undefined)?.width ?? 256)) / 96;
  return <sprite ref={sprite} position={[b.position[0], base, b.position[2]]} scale={[w, 2.8, 1]} material={material} renderOrder={25} />;
}

/** 탐사대가 가 있는 폐허: 위아래로 떠 있는 "탐사 중 · 3h" 표지 */
function Expedition({ b }: { b: CityBuildingPresentation }) {
  const material = usePill(`탐사 중 · ${b.expedition}h`, "#8fd3e0", false),
    sprite = useRef<Sprite>(null),
    base = topOf(b) + 2.6,
    phase = b.id * 0.9;
  useFrame(({ clock }) => {
    if (sprite.current) sprite.current.position.y = base + (reduced ? 0 : Math.sin(clock.elapsedTime * 2 + phase) * 0.35);
  });
  return (
    <sprite ref={sprite} position={[b.position[0], base, b.position[2]]} scale={[7.5, 2.8, 1]} material={material} renderOrder={25} />
  );
}

/** 외곽 탐사지(댐·잔해 산 등)로 나간 탐사대: 구조물 위 "탐사 중 · 3h" */
function SiteExpedition({ site, hours }: { site: string; hours: number }) {
  const material = usePill(`탐사 중 · ${hours}h`, "#8fd3e0", false),
    sprite = useRef<Sprite>(null),
    pos = landmarkById(site)?.focus ?? [0, 0, 0],
    base = 14,
    phase = site.length * 0.7;
  useFrame(({ clock }) => {
    if (sprite.current) sprite.current.position.y = base + (reduced ? 0 : Math.sin(clock.elapsedTime * 2 + phase) * 0.5);
  });
  return <sprite ref={sprite} position={[pos[0], base, pos[2]]} scale={[9, 3.4, 1]} material={material} renderOrder={25} />;
}
export function SiteExpeditions({ items }: { items: { site: string; hours: number }[] }) {
  return (
    <group>
      {items
        .filter((x) => landmarkById(x.site))
        .map((x) => (
          <SiteExpedition key={`${x.site}:${x.hours}`} site={x.site} hours={x.hours} />
        ))}
    </group>
  );
}

function CityMarkers({
  buildings,
  grid,
  selected,
}: {
  buildings: CityBuildingPresentation[];
  grid: boolean;
  selected: number;
}) {
  return (
    <group>
      {buildings
        .filter((b) => nextStep(b))
        // 그리드 보기에는 이미 "탐색 가능/확보 가능" 글이 있으니 숨쉬는 테두리만
        .map((b) => (
          <Frontier key={`f${b.id}:${b.status}`} b={b} showTag={!grid && b.expedition === null} />
        ))}
      {buildings
        .filter((b) => b.gangMark)
        .map((b) => (
          <GangMark key={`g${b.id}:${b.gangMark}`} b={b} />
        ))}
      {buildings
        .filter((b) => b.wear && b.status !== "restoring" && !problemKind(b) && b.expedition === null)
        .map((b) => (
          <RepairMark key={`r${b.id}:${b.wear}`} b={b} />
        ))}
      {buildings
        .filter((b) => b.expedition !== null)
        .map((b) => (
          <Expedition key={`e${b.id}`} b={b} />
        ))}
      {buildings
        .filter((b) => problemKind(b))
        .map((b) => (
          <Problem
            key={`p${b.id}:${problemKind(b)}:${b.id === selected}:${grid}`}
            b={b}
            selected={b.id === selected}
            grid={grid}
          />
        ))}
    </group>
  );
}
export default memo(
  CityMarkers,
  (a, b) =>
    a.grid === b.grid &&
    a.selected === b.selected &&
    a.buildings.length === b.buildings.length &&
    a.buildings.every((x, i) => {
      const y = b.buildings[i];
      return (
        nextStep(x) === nextStep(y) &&
        problemKind(x) === problemKind(y) &&
        x.expedition === y.expedition &&
        x.gangMark === y.gangMark &&
        x.wear === y.wear &&
        x.status === y.status &&
        x.level === y.level &&
        x.complexSize === y.complexSize
      );
    }),
);
