// 렌더링 전용 고정 단면도. 층/방/경로 ID는 안정적이며 저장 데이터에는 추가하지 않는다.
export type RoomKind =
  | "entry"
  | "security"
  | "stores"
  | "housing"
  | "infirmary"
  | "hydro"
  | "workshop"
  | "pump"
  | "generator"
  | "repair"
  | "empty"
  | "locked";
export interface Point {
  x: number;
  y: number;
}
export interface RoomLayout {
  id: string;
  floor: number;
  kind: RoomKind;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  work: Point;
  /** 건물 칸이면 칸 번호(개발·재개발 대상) */
  slot?: number;
}
/** 쉘터가 아닌 건물의 칸 배치 입력 */
export interface LayoutCell {
  kind: RoomKind;
  slot?: number;
  label?: string;
}
export interface FloorLayout {
  id: string;
  index: number;
  label: string;
  y: number;
  rooms: RoomLayout[];
}
export interface PathNode extends Point {
  id: string;
  neighbors: string[];
}
export interface BuildingLayout {
  buildingId: number;
  width: number;
  height: number;
  floors: FloorLayout[];
  nodes: PathNode[];
  entryNode: string;
}
const names: Record<RoomKind, string> = {
  entry: "환승역 출입구",
  security: "경계실",
  stores: "보급 창고",
  housing: "공동 생활실",
  infirmary: "회복 구역",
  hydro: "기초 수경 재배실",
  workshop: "공용 정비 작업장",
  pump: "기초 정수 설비",
  generator: "수동·보조 발전실",
  repair: "미복구 구획",
  empty: "개척 가능 공간",
  locked: "증축하면 열리는 칸",
};
const PER_FLOOR = 3;
/**
 * 쉘터는 고정 5층. 다른 건물은 칸(cells)을 위층부터 한 층에 세 칸씩 쌓고,
 * 맨 아래 1층에 출입구와 보관 공간을 둔다. 칸 id는 칸 번호로 고정해 시설이 바뀌어도 선택이 유지된다.
 */
export function createBuildingLayout(
  id: number,
  type: string,
  cells: LayoutCell[] = [
    { kind: "repair" },
    { kind: "repair" },
  ],
): BuildingLayout {
  const plan: LayoutCell[][] =
    id === 0
      ? [
          ["entry", "security", "stores"],
          ["housing", "infirmary"],
          ["hydro", "workshop"],
          ["pump", "generator"],
          ["repair"],
        ].map((row) => row.map((kind) => ({ kind: kind as RoomKind })))
      : [
          ...Array.from(
            { length: Math.ceil(cells.length / PER_FLOOR) },
            (_, i) => cells.slice(i * PER_FLOOR, (i + 1) * PER_FLOOR),
          ).reverse(),
          [{ kind: "entry" }, { kind: "stores" }],
        ];
  const kinds = plan.map((row) => row.map((c) => c.kind));
  // 축소 내부도는 다양한 시설의 위치 후보를 두되 비가동 공간을 명시한다.
  const width = 1140,
    height = kinds.length * 150 + 95,
    nodes: PathNode[] = [],
    floors: FloorLayout[] = [];
  for (let i = 0; i < kinds.length; i++) {
    const y = 70 + i * 150,
      stair: PathNode = {
        id: `b${id}:stair:${i}`,
        x: i % 2 ? 125 : 65,
        y: y + 112,
        neighbors: [],
      };
    nodes.push(stair);
    if (i > 0) {
      const previous = nodes.find((n) => n.id === `b${id}:stair:${i - 1}`)!;
      stair.neighbors.push(previous.id);
      previous.neighbors.push(stair.id);
    }
    const roomWidth = 900 / kinds[i].length;
    const rooms = kinds[i].map((kind, j) => {
      const cell = plan[i][j],
        roomId =
          id === 0
            ? `b${id}:floor:${i}:room:${j}:${kind}`
            : cell.slot !== undefined
              ? `b${id}:slot:${cell.slot}`
              : kind === "entry" || kind === "stores" || kind === "locked"
                ? `b${id}:${kind}`
                : `b${id}:plot:${i}:${j}`,
        work = { x: 195 + j * roomWidth + roomWidth * 0.52, y: y + 112 };
      const node: PathNode = { ...work, id: roomId, neighbors: [stair.id] };
      nodes.push(node);
      stair.neighbors.push(node.id);
      return {
        id: roomId,
        floor: i,
        kind,
        ...(cell.slot !== undefined ? { slot: cell.slot } : {}),
        label: cell.label
          ? cell.label
          : id === 0
            ? names[kind]
            : ((
                {
                  entry: "건물 출입구",
                  hydro: "수경 재배실",
                  workshop: "재활용 작업장",
                  pump: "정수 설비",
                  generator: "발전실",
                } as Partial<Record<RoomKind, string>>
              )[kind] ?? names[kind]),
        x: 180 + j * roomWidth,
        y,
        width: roomWidth - 8,
        height: 136,
        work,
      };
    });
    floors.push({
      id: `b${id}:floor:${i}`,
      index: i,
      label:
        id === 0
          ? i === 0
            ? "지상 출입층"
            : `B${i} · 지하 ${i}층`
          : `${kinds.length - i}F · ${i === kinds.length - 1 ? "출입층" : type === "residential" ? "주거동" : "시설동"}`,
      y,
      rooms,
    });
  }
  return {
    buildingId: id,
    width,
    height,
    floors,
    nodes,
    entryNode: (
      floors.flatMap((f) => f.rooms).find((r) => r.kind === "entry") ??
      floors[0].rooms[0]
    ).id,
  };
}
