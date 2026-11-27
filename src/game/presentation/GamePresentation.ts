// 저장/경제를 쓰지 않는 읽기 전용 투영. 렌더러에는 게임 명령이나 가변 GameState를 주지 않는다.
import type {
  ResidentLookChoice,
  BuildingStatus,
  Facility,
  GameState,
  Gender,
  Role,
  Stock,
  WorkArea,
} from "../../model";
import { ECONOMY } from "../../config";
import { economy, workerEfficiency } from "../../economy";
import { defense } from "../../engine";
import { FACILITIES, STATUS_NAMES } from "../../data";
import {
  adjacent,
  complexMain,
  complexMaxLevel,
  complexMembers,
  currentProject,
  growthStage,
  roomIs,
  roomSlots,
  towerRect,
} from "../../buildings";
import { GROWTH, ROOMS, TIME } from "../../config";
import { clockHour } from "../../daytime";
import { weatherAt, type Weather } from "../../weather";
import {
  createBuildingLayout,
  type BuildingLayout,
  type LayoutCell,
  type LayoutRow,
  type RoomKind,
  type RoomLayout,
} from "../building/BuildingLayout";

export interface CityBuildingPresentation {
  id: number;
  name: string;
  type: string;
  position: [number, number, number];
  status: BuildingStatus;
  statusName: string;
  owner: string;
  owned: boolean;
  known: boolean;
  reachable: boolean;
  facility: Facility | null;
  progress: number;
  condition: number;
  active: boolean;
  powered: boolean;
  powerSupply: number;
  activity: number;
  workerCount: number;
  warning: string;
  accent: string;
  /** 증축 단계(1부터) = 층수 */
  level: number;
  /** 블록 격자 좌표(열, 행) */
  grid: [number, number];
  /** 칸: 지은 칸 / 공사 중 칸 / 전체 칸 */
  roomsBuilt: number;
  roomsBuilding: number;
  roomsTotal: number;
  /** 확보 전 예상 방어력(발견한 건물만) */
  danger: number | null;
  /** 복구 인력이 지금 이 건물에서 일하는지(공사 애니메이션이 움직인다) */
  crew: boolean;
  /** 지금 진행 중인 칸 공사의 진행률(이 건물이 현재 공사 현장일 때만) */
  roomBuild: number | null;
  /** 이 건물에서 지금 실제로 돌아가는 칸의 시설(주민이 일하고 효율이 있는 칸, 주거는 지은 칸) */
  working: Facility[];
  /** 성장 단계 이름(재건 건물 → 메가빌딩) */
  stage: string;
  /** 병합 별관이면 본관 id */
  annexOf: number | null;
  /** 단지 동 수(독립 건물은 1) */
  complexSize: number;
  projectKind: "restore" | "convert" | "expand" | "merge" | null;
  /** 이 건물에서 그리는 연결동: 상대 건물까지의 x/z 거리, 공사 중이면 pending */
  links: { dx: number; dz: number; pending: boolean }[];
}
export type AnimationState =
  | "idle"
  | "walking"
  | "working"
  | "resting"
  | "injured"
  | "repairing";
export interface ResidentPresentation {
  id: string;
  name: string;
  gender: Gender;
  role: Role;
  look: ResidentLookChoice | null;
  morale: number;
  skill: number;
  health: number;
  injury: number;
  hunger: number;
  thirst: number;
  warning: string;
  task: string;
  area: WorkArea | null;
  roomId: string;
  state: AnimationState;
  present: boolean;
  speed: number;
  equipment: number;
}
export interface RoomPresentation {
  id: string;
  kind: RoomKind;
  label: string;
  active: boolean;
  workers: string[];
  output: string;
  warning: string;
  progress: number | null;
  powerSupply: number;
  activity: number;
  restored: boolean;
  /** 건물 칸이면 칸 번호 */
  slot: number | null;
}
export interface BuildingPresentation {
  campaignId: string;
  id: number;
  name: string;
  status: BuildingStatus;
  statusName: string;
  facility: string;
  accessible: boolean;
  representative: boolean;
  layout: BuildingLayout;
  /** 칸 구성이 바뀌면 달라지는 값. 내부 그래픽을 다시 만든다. */
  layoutKey: string;
  rooms: RoomPresentation[];
  residents: ResidentPresentation[];
  offsite: number;
  paused: boolean;
  progress: number;
  warning: string;
}
/** 포디움(동별 5단계) 위로 단지 전체가 하나로 올리는 탑 */
export interface TowerPresentation {
  mainId: number;
  name: string;
  /** 탑 바닥 중심과 가로·세로 */
  center: [number, number, number];
  size: [number, number];
  /** 포디움 위로 올린 단계 수 */
  levels: number;
  /** 다음 단 공사 진행률·인력 */
  progress: number;
  crew: boolean;
  /** 탑 아래 포디움 동의 종류(포디움 높이 계산용) */
  podiumTypes: string[];
  stage: string;
  active: boolean;
  powerSupply: number;
  building: boolean;
}
export interface GamePresentation {
  paused: boolean;
  city: CityBuildingPresentation[];
  towers: TowerPresentation[];
  /** 시계 시각(0–24, 소수). 하늘·조명이 이 값을 따라간다. */
  dayTime: number;
  weather: Weather;
  interior: BuildingPresentation;
  warnings: string[];
  feedback: Record<
    keyof Stock,
    { production: number; demand: number; unmet: number }
  >;
}
const kindForArea: Record<WorkArea, RoomKind> = {
  food: "hydro",
  water: "pump",
  power: "generator",
  materials: "workshop",
  repair: "repair",
  guard: "security",
};
const kindForFacility: Record<Facility, RoomKind> = {
  farm: "hydro",
  pump: "pump",
  generator: "generator",
  workshop: "workshop",
  housing: "housing",
  barracks: "security",
};
const areaForKind: Partial<Record<RoomKind, WorkArea>> = {
  hydro: "food",
  pump: "water",
  generator: "power",
  workshop: "materials",
  repair: "repair",
  security: "guard",
};
const resourceNames: Record<keyof Stock, string> = {
  food: "식량",
  water: "식수",
  power: "전력",
  materials: "자재",
};
export const cityPosition = (
  x: number,
  y: number,
): [number, number, number] => [(x - 2) * 20, 0, (y - 1.5) * 20];
const statusLabel = (s: GameState, b: GameState["buildings"][number]) =>
  b.project?.kind === "convert"
    ? "시설 전환 중"
    : b.project?.kind === "expand"
      ? `${b.level + 1}단계 증축 중`
      : b.project?.kind === "merge"
        ? "연결동 공사 중"
        : b.annexOf !== null
          ? `${s.buildings[b.annexOf].name} 별관`
          : STATUS_NAMES[b.status];
/** 주민의 지금 상태(건물 내부 인물·프로필 카드가 함께 쓴다) */
export function residentState(
  p: GameState["people"][number],
  assignment: { area: WorkArea } | null,
): AnimationState {
  if (workerEfficiency(p) === 0) return "injured";
  if (assignment?.area === "repair") return "repairing";
  if (assignment) return "working";
  return p.morale < 50 ? "resting" : "idle";
}
export const STATE_NAMES: Record<AnimationState, string> = {
  working: "작업 배정",
  walking: "이동",
  repairing: "복구 배정",
  resting: "휴식",
  injured: "부상 · 작업 불가",
  idle: "대기",
};
export function presentGame(s: GameState, selected = 0): GamePresentation {
  const flow = economy(s),
    paused = !s.clock.speed || s.ended || s.pendingSuccession;
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const centralPower = clamp(
    flow.livingConsumption.power / flow.livingPowerDemand,
  );
  const supply = (id: number) => {
    const f = flow.facilities[id];
    return f?.powerDemand ? clamp(f.powerUsed / f.powerDemand) : centralPower;
  };
  const facilityActivity = (id: number) => {
    const building = s.buildings[id],
      f = flow.facilities[id];
    return f && building.facility
      ? clamp(
          f.efficiency /
            Math.max(0.01, building.suitability[building.facility]),
        )
      : 0;
  };
  const site = currentProject(s),
    crewOn = (id: number) =>
      !!site && site.building.id === id && flow.builders.length > 0;
  const city = s.buildings.map((b) => {
    const info = flow.facilities[b.id],
      owned = b.owner === "player";
    return {
      id: b.id,
      name: b.status === "unknown" ? "미탐사 구조물" : b.name,
      type: b.type,
      position: cityPosition(b.x, b.y),
      status: b.status,
      statusName: statusLabel(s, b),
      owner: owned
        ? "새벽 공동체"
        : (s.factions.find((f) => f.id === b.owner)?.name ?? "무주지"),
      owned,
      known: b.status !== "unknown",
      reachable: s.buildings.some(
        (a) =>
          a.owner === "player" &&
          Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1,
      ),
      facility: b.facility,
      progress: b.progress,
      condition: b.structure,
      active: b.status === "operating",
      powered: owned && supply(b.id) > 0,
      powerSupply: owned ? supply(b.id) : 0,
      activity:
        b.status === "restoring"
          ? flow.builders.length
            ? 1
            : 0
          : b.id === 0
            ? 1
            : facilityActivity(b.id),
      workerCount: Object.values(flow.assignments).filter(
        (a) => a && a.building === (b.id === 0 ? null : b.id),
      ).length,
      warning:
        b.status === "restoring" && !flow.builders.length
          ? "복구 인력 대기"
          : (info?.reason ?? ""),
      accent: owned
        ? "#98c1a1"
        : (s.factions.find((f) => f.id === b.owner)?.color ?? "#a2a08d"),
      level: b.level,
      grid: [b.x, b.y] as [number, number],
      roomsBuilt: b.rooms.filter((r) => r.facility && !r.build).length,
      roomsBuilding: b.rooms.filter((r) => r.build).length,
      roomsTotal: b.rooms.length,
      danger:
        b.status === "discovered" && !owned ? defense(b) : null,
      crew: crewOn(b.id),
      working: [
        ...new Set(
          (flow.facilities[complexMain(s, b).id]?.rooms ?? [])
            .filter(
              (r) =>
                r.building === b.id &&
                (r.facility === "housing" || (r.worker && r.efficiency > 0)),
            )
            .map((r) => r.facility),
        ),
      ],
      roomBuild:
        site?.kind === "room" && site.building.id === b.id
          ? (b.rooms[site.index].build?.progress ?? 0)
          : null,
      stage: growthStage(b.level),
      annexOf: b.annexOf,
      complexSize: complexMembers(s, b).length,
      projectKind: b.project?.kind ?? null,
      links: [
        // 같은 단지의 맞닿은 동 사이에 연결동 하나(큰 id 쪽에서 그림)
        ...s.buildings
          .filter(
            (o) =>
              o.id < b.id &&
              o.owner === "player" &&
              adjacent(o, b) &&
              (b.annexOf !== null || o.annexOf !== null) &&
              complexMain(s, o).id === complexMain(s, b).id,
          )
          .map((o) => ({
            dx: (o.x - b.x) * 20,
            dz: (o.y - b.y) * 20,
            pending: false,
          })),
        ...(b.project?.kind === "merge" && b.project.annex !== undefined
          ? [
              {
                dx: (s.buildings[b.project.annex].x - b.x) * 20,
                dz: (s.buildings[b.project.annex].y - b.y) * 20,
                pending: true,
              },
            ]
          : []),
      ],
    };
  });
  const b = s.buildings[selected] ?? s.buildings[0],
    accessible = b.owner === "player",
    home = b.id === 0,
    main = complexMain(s, b),
    work = currentProject(s);
  // 층마다 2칸. 1층에는 출입구가 함께 있고, 더 올릴 수 있으면 맨 위에 잠긴 다음 층을 보여 준다.
  const slotCell = (r: (typeof b.rooms)[number], i: number): LayoutCell =>
    r.build
      ? {
          kind: "repair",
          slot: i,
          label: `${i + 1}번 칸 · ${FACILITIES[r.build.target].name} 공사`,
        }
      : r.facility
        ? {
            kind: kindForFacility[r.facility],
            slot: i,
            label: `${i + 1}번 칸 · ${FACILITIES[r.facility].name}`,
          }
        : { kind: "empty", slot: i, label: `${i + 1}번 칸 · 개척 가능 공간` };
  const rows: LayoutRow[] = b.rooms.length
    ? [
        ...Array.from({ length: Math.ceil(b.rooms.length / ROOMS.base) }, (_, f) => ({
          label: `${f + 1}F${f === 0 ? " · 출입층" : ""}`,
          cells: [
            ...(f === 0 ? [{ kind: "entry" as RoomKind }] : []),
            ...b.rooms
              .slice(f * ROOMS.base, (f + 1) * ROOMS.base)
              .map((r, k) => slotCell(r, f * ROOMS.base + k)),
          ],
        })),
        ...(main.level < complexMaxLevel(s, main)
          ? [
              {
                label: `${b.level + 1}F · 증축 예정`,
                cells: Array.from({ length: ROOMS.base }, () => ({
                  kind: "locked" as RoomKind,
                })),
              },
            ]
          : []),
      ]
    : [
        {
          label: "1F · 미복구",
          cells: [
            { kind: "entry" as RoomKind },
            ...Array.from({ length: Math.max(ROOMS.base, roomSlots(b)) }, () => ({
              kind: "repair" as RoomKind,
            })),
          ],
        },
      ];
  const cells = rows.flatMap((r) => r.cells);
  const layout = createBuildingLayout(b.id, b.type, rows),
    layoutKey = `${b.id}|${home ? "home" : cells.map((c) => `${c.kind}${c.slot ?? ""}`).join(",")}`,
    layoutRooms = layout.floors.flatMap((f) => f.rooms),
    roomIds = new Set(layoutRooms.map((r) => r.id)),
    entryId = layout.entryNode,
    plotId = layoutRooms.find((r) => r.kind === "repair" && r.slot === undefined)?.id;
  const allOutput = Object.values(flow.facilities).reduce(
    (sum, f) => {
      for (const k of Object.keys(sum) as (keyof Stock)[])
        sum[k] += f.output[k];
      return sum;
    },
    { food: 0, water: 0, power: 0, materials: 0 },
  );
  const toRoom = (kind: RoomKind) =>
    layout.floors.flatMap((f) => f.rooms).find((r) => r.kind === kind) ??
    layout.floors[0].rooms[0];
  const residents = s.people
    .filter((p) => p.alive)
    .map((p) => {
      // 일이 없는 주민은 자기 생활실(주거 칸)에, 생활실이 없으면 쉘터에 있다.
      const assignment = flow.assignments[p.id] ?? null,
        ownRoom = roomIs(s, p.home, "home") ? p.home : null,
        here = assignment
          ? assignment.building === b.id ||
            (home && assignment.building === null)
          : ownRoom
            ? ownRoom.building === b.id
            : home;
      const injured = workerEfficiency(p) === 0;
      const kind = injured
        ? "infirmary"
        : assignment
          ? kindForArea[assignment.area]
          : p.morale < 50
            ? "housing"
            : "entry";
      // 쉘터 밖 건물: 자기 칸, 공사 중인 칸·구획, 아니면 출입구로 간다.
      const outpostRoom = () => {
        if (!assignment && ownRoom?.building === b.id) {
          const id = `b${b.id}:slot:${ownRoom.room}`;
          if (roomIds.has(id)) return id;
        }
        if (assignment?.building === b.id && assignment.room !== undefined) {
          const id = `b${b.id}:slot:${assignment.room}`;
          if (roomIds.has(id)) return id;
        }
        if (assignment?.area === "repair" && assignment.building === b.id) {
          if (work?.kind === "room" && work.building.id === b.id)
            return `b${b.id}:slot:${work.index}`;
          if (plotId) return plotId;
        }
        return entryId;
      };
      return {
        id: p.id,
        name: p.name,
        gender: p.gender,
        role: p.role,
        look: p.look,
        morale: p.morale,
        skill: p.skill,
        health: p.health,
        injury: p.injury,
        hunger: p.hunger,
        thirst: p.thirst,
        warning: [
          p.hunger > 20 ? `허기 ${Math.round(p.hunger)}` : "",
          p.thirst > 20 ? `갈증 ${Math.round(p.thirst)}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        task: flow.jobs[p.id] ?? p.task,
        area: assignment?.area ?? null,
        roomId: home ? toRoom(kind).id : outpostRoom(),
        state: residentState(p, assignment),
        present: accessible && here,
        speed: p.injury > 0 ? 0.6 : 1,
        equipment: s.equipment,
      } as ResidentPresentation;
    });
  const flowRooms = flow.facilities[main.id]?.rooms ?? [];
  // 쉘터 밖 건물의 칸·구획 설명
  const outpostRoom = (
    room: RoomLayout,
    workers: string[],
  ): RoomPresentation => {
    let output = "",
      active = false,
      warning = "",
      progress: number | null = null,
      activity = 0;
    const slot = room.slot ?? null,
      r = slot !== null ? b.rooms[slot] : undefined;
    if (r?.build) {
      active = work?.kind === "room" && work.building.id === b.id && work.index === slot;
      progress = r.build.progress;
      output = `${FACILITIES[r.build.target].name} ${r.facility ? "재개발" : "개발"} ${Math.round(r.build.progress)}%`;
      warning = active
        ? workers.length
          ? ""
          : "복구 인력 대기"
        : "앞선 공사 대기";
      activity = active && workers.length ? 1 : 0;
    } else if (r?.facility) {
      const f = flowRooms.find((x) => x.building === b.id && x.room === slot);
      active =
        !!f && (r.facility === "housing" || (!!f.worker && f.efficiency > 0));
      output =
        r.facility === "housing"
          ? `주거 칸 · 수용 +${ROOMS.housing + b.effects.housing / ROOMS.base}`
          : f
            ? Object.entries(f.output)
                .filter(([, v]) => v > 0)
                .map(
                  ([k, v]) =>
                    `${resourceNames[k as keyof Stock]} ${v.toFixed(1)}/h`,
                )
                .join(" · ") ||
              (r.facility === "barracks" ? "경비 배치 · 방어 보강" : "")
            : "";
      warning =
        f?.reason ??
        (main.status === "restoring" ? "단지 공사 중 · 운영 중단" : "");
      activity = f
        ? Math.max(0, Math.min(1, f.efficiency / Math.max(0.01, b.suitability[r.facility])))
        : 0;
    } else if (r) {
      output = "이 칸에 지을 시설을 고르세요";
    } else if (room.kind === "locked") {
      output = `증축하면 이 층에 칸 ${ROOMS.base}개가 열립니다`;
    } else if (room.kind === "repair") {
      active = b.status === "restoring";
      progress = active ? b.progress : null;
      warning = active && !workers.length ? "복구 인력 대기" : "";
      output = active
        ? `복구 ${Math.round(b.progress)}% · 끝나면 빈 칸 ${roomSlots(b)}개`
        : "미복구 공간 · 확보 후 복구하세요";
      activity = active && workers.length ? 1 : 0;
    } else if (room.kind === "stores") output = "공용 보관 공간 · 추가 생산 없음";
    else if (room.kind === "entry") output = "건물 출입구";
    return {
      id: room.id,
      kind: room.kind,
      label: room.label,
      active: accessible && active,
      workers,
      output,
      warning,
      progress,
      powerSupply: accessible ? supply(main.id) : 0,
      activity: accessible ? activity : 0,
      restored: b.structure >= 99 && b.status !== "restoring",
      slot,
    };
  };
  const rooms = layoutRooms
    .map((room) => {
      const area = areaForKind[room.kind],
        workers = residents
          .filter(
            (p) =>
              p.present &&
              p.roomId === room.id &&
              (p.state === "working" || p.state === "repairing"),
          )
          .map((p) => p.id);
      if (!home) return outpostRoom(room, workers);
      let output = "",
        active = false,
        warning = "",
        progress: number | null = null;
      if (home && area && area !== "repair" && area !== "guard") {
        const value = flow.production[area] - allOutput[area];
        active = workers.length > 0;
        output = `기초 ${resourceNames[area]} ${Math.max(0, value).toFixed(1)}/h`;
      } else if (home && area === "guard") {
        active = workers.length > 0;
        output = "실제 쉘터 경계";
      } else if (room.kind === "repair") {
        active = b.status === "restoring";
        progress = active ? b.progress : null;
        warning = active && !workers.length ? "복구 인력 대기" : "";
        output = active
          ? `${b.project?.kind === "convert" ? "전환" : "복구"} ${Math.round(b.progress)}%`
          : b.structure >= 99
            ? "예비 구획 · 독립 시설/생산 없음"
            : "미복구 공간 · 실제 작업 미진행";
      } else if (
        !home &&
        b.facility &&
        room.id === toRoom(kindForFacility[b.facility]).id
      ) {
        active =
          b.status === "operating" &&
          (b.facility === "housing" ||
            (!!flow.facilities[b.id]?.workers.length &&
              flow.facilities[b.id].efficiency > 0));
        const info = flow.facilities[b.id];
        output = info
          ? Object.entries(info.output)
              .filter(([, v]) => v > 0)
              .map(
                ([k, v]) =>
                  `${resourceNames[k as keyof Stock]} ${v.toFixed(1)}/h`,
              )
              .join(" · ")
          : "";
        warning = info?.reason ?? "";
      }
      if (room.kind === "housing") {
        active = home || (b.facility === "housing" && b.status === "operating");
        output = home
          ? "공동 생활 공간"
          : active
            ? "실제 주거 시설 · 공동체 수용력 반영"
            : "미가동 생활 공간";
      }
      if (room.kind === "infirmary") {
        active = residents.some((p) => p.present && p.state === "injured");
        output = "회복 공간 · 의료 생산 없음";
      }
      if (room.kind === "stores") output = "공용 보관 공간 · 추가 생산 없음";
      return {
        id: room.id,
        kind: room.kind,
        label:
          room.kind === "repair" &&
          b.structure >= 99 &&
          b.status !== "restoring"
            ? "예비 구획"
            : room.label,
        active: accessible && active,
        workers,
        output,
        warning,
        progress,
        powerSupply: accessible ? supply(b.id) : 0,
        activity: !active
          ? 0
          : home
            ? workers.reduce(
                (n, id) =>
                  n + workerEfficiency(s.people.find((p) => p.id === id)!),
                0,
              ) / Math.max(1, workers.length)
            : room.kind === "repair"
              ? workers.length
                ? 1
                : 0
              : facilityActivity(b.id),
        restored: b.structure >= 99 && b.status !== "restoring",
        slot: null,
      };
    });
  const towers: TowerPresentation[] = s.buildings
    .filter(
      (m) =>
        m.owner === "player" &&
        m.annexOf === null &&
        complexMembers(s, m).length > 1 &&
        (m.level > GROWTH.podiumLevels ||
          (m.level === GROWTH.podiumLevels && m.project?.kind === "expand")),
    )
    .map((m) => {
      const r = towerRect(s, m),
        [cx, , cz] = cityPosition((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2),
        item = city[m.id];
      return {
        mainId: m.id,
        name: m.name,
        center: [cx, 0, cz],
        size: [(r.x1 - r.x0) * 20 + 10, (r.y1 - r.y0) * 20 + 10],
        levels: m.level - GROWTH.podiumLevels,
        progress: m.progress,
        crew: crewOn(m.id),
        podiumTypes: complexMembers(s, m)
          .filter(
            (x) => x.x >= r.x0 && x.x <= r.x1 && x.y >= r.y0 && x.y <= r.y1,
          )
          .map((x) => x.type),
        stage: growthStage(m.level),
        active: item.active,
        powerSupply: item.powerSupply,
        building: m.project?.kind === "expand",
      };
    });
  return {
    paused,
    city,
    towers,
    dayTime: clockHour(s.hour + s.clock.onlineRemainderMs / TIME.onlineHourMs),
    weather: weatherAt(
      s.seed,
      s.hour + s.clock.onlineRemainderMs / TIME.onlineHourMs,
    ),
    interior: {
      campaignId: s.campaignId,
      id: b.id,
      name: b.status === "unknown" ? "미탐사 구조물" : b.name,
      status: b.status,
      statusName: statusLabel(s, b),
      facility: b.facility ? FACILITIES[b.facility].name : "미지정",
      accessible,
      representative: home,
      layout,
      layoutKey,
      rooms,
      residents,
      offsite: home ? residents.filter((p) => !p.present).length : 0,
      paused,
      progress: b.progress,
      warning:
        b.status === "restoring" && !flow.builders.length
          ? "복구 인력 대기"
          : (flow.facilities[b.id]?.reason ?? ""),
    },
    warnings: flow.warnings,
    feedback: Object.fromEntries(
      (Object.keys(flow.unmet) as (keyof Stock)[]).map((k) => [
        k,
        {
          production: flow.production[k],
          demand: flow.demand[k],
          unmet: flow.unmet[k],
        },
      ]),
    ) as GamePresentation["feedback"],
  };
}
