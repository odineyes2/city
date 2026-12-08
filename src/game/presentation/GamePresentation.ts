// 저장/경제를 쓰지 않는 읽기 전용 투영. 렌더러에는 게임 명령이나 가변 GameState를 주지 않는다.
import type {
  ResidentLookChoice,
  Building,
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
import { defense, gangAt, gangLeadersAt, storage } from "../../engine";
import { GANGS } from "../../gangs";
import { FACILITIES, STATUS_NAMES, facilityName, roomName } from "../../data";
import {
  adjacent,
  complexMain,
  complexMaxLevel,
  atMaxLevel,
  needsRepair,
  complexMembers,
  currentProject,
  growthStage,
  buildingDisplayName,
  roomIs,
  roomSlots,
  towerRect,
} from "../../buildings";
import { GROWTH, ROOMS, TIME } from "../../config";
import { clockHour } from "../../daytime";
import { incidentAt } from "../../incidents";
import { crewPeople, findJob, jobRate, type JobRef } from "../../jobs";
import { hasForeman } from "../../construction";
import { awayIds } from "../../progression";
import type { IncidentKind } from "../../model";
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
  /** 탐사대가 가 있으면 귀환까지 남은 게임 시간, 없으면 null */
  expedition: number | null;
  /** 갱단 표지(본거지·행동대장), 없으면 null */
  gangMark: string | null;
  /** 수리 전 겉모습: battle = 전투로 부서짐(연기·불꽃 등), worn = 협상으로 넘겨받아 낡음, null = 멀쩡함 */
  wear: "battle" | "worn" | null;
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
  /** 운영 중 사건(고장·침수 등) */
  incident: IncidentKind | null;
  /** 시설 단계(1~3, 시설 없는 칸은 1) */
  level: number;
  /** 건물 칸이면 칸 번호 */
  slot: number | null;
  /**
   * 이 칸에서 진행 중인 공사(칸 공사·굴착/증축·복구). 화면은 progress + rate × (지금 - at)로 실시간 진행률을 그린다.
   * rate: 퍼센트/ms(멈췄으면 0), at: 마지막 정산 시각(ms), stop: 멈춘 이유(진행 중이면 빈 문자열)
   */
  job: RoomJob | null;
}
export interface RoomJob {
  progress: number;
  rate: number;
  at: number | null;
  stop: string;
}
/** 진행 중인 공사 → 칸에 그릴 진행 정보 */
function roomJob(s: GameState, ref: JobRef | undefined): RoomJob | null {
  if (!ref) return null;
  const crew = crewPeople(s, ref.job),
    need = (ref.job as { foreman?: number }).foreman ?? 0,
    rate = jobRate(s, ref.job, crew) * 100;
  return {
    progress: ref.progress,
    rate,
    at: ref.job.tickedAt ?? null,
    stop: rate
      ? ""
      : !crew.length
        ? "인원 없음 · 멈춤"
        : !hasForeman(crew, need)
          ? `시공 ${need} 책임자 없음 · 멈춤`
          : "일시정지",
  };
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
  /** 게임 배속(일시정지 0, 1·2·4): 주민 걷기·칸 움직임이 이만큼 빨라진다 */
  timeScale: number;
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
  /** 게임 배속(일시정지 0, 1·2·4) */
  timeScale: number;
  city: CityBuildingPresentation[];
  /** 외곽 탐사지로 나간 탐사대: 탐사지 id와 귀환까지 남은 게임 시간(지도 표지) */
  siteExpeditions: { site: string; hours: number }[];
  towers: TowerPresentation[];
  /** 시계 시각(0–24, 소수). 하늘·조명이 이 값을 따라간다. */
  dayTime: number;
  weather: Weather;
  interior: BuildingPresentation;
  warnings: string[];
  feedback: Record<
    keyof Stock,
    /** delta: 한 시간 뒤 실제로 바뀌는 양(창고가 꽉 차서 못 쌓는 몫은 뺀다) */
    { production: number; demand: number; unmet: number; delta: number }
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
export const kindForFacility: Record<Facility, RoomKind> = {
  farm: "hydro",
  pump: "pump",
  generator: "generator",
  workshop: "workshop",
  housing: "housing",
  barracks: "security",
  tavern: "tavern",
  chemlab: "chemlab",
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
  // 이 건물의 공사(복구·증축·병합·칸 공사)에 인원이 붙어 있는지
  const crewOn = (id: number) =>
    flow.builders.some((p) => flow.assignments[p.id]?.building === id);
  const city = s.buildings.map((b) => {
    const info = flow.facilities[b.id],
      owned = b.owner === "player";
    return {
      id: b.id,
      name: b.status === "unknown" ? "미탐사 구조물" : buildingDisplayName(b),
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
          ? crewOn(b.id)
            ? 1
            : 0
          : b.id === 0
            ? 1
            : facilityActivity(b.id),
      workerCount: Object.values(flow.assignments).filter(
        (a) =>
          a &&
          (b.id === 0
            ? a.building === null || a.building === 0
            : a.building === b.id),
      ).length,
      warning:
        b.status === "restoring" && !crewOn(b.id)
          ? "공사 인원 없음 · 멈춤"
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
      roomBuild: b.rooms.find((r) => r.build)?.build?.progress ?? null,
      stage: growthStage(b.level),
      annexOf: b.annexOf,
      complexSize: complexMembers(s, b).length,
      projectKind: b.project?.kind ?? null,
      expedition: (() => {
        const e = s.expeditions.find((x) => x.building === b.id);
        return e ? Math.max(0, e.returns - s.hour) : null;
      })(),
      gangMark: gangMarkOf(s, b),
      // 되찾고 아직 수리하지 않은(수리 중 포함) 우리 건물
      wear:
        b.owner === "player" && b.scars && (needsRepair(b) || b.status === "secured" || b.status === "restoring")
          ? b.scars === "battle"
            ? ("battle" as const)
            : ("worn" as const)
          : null,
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
    main = complexMain(s, b);
  // 층마다 2칸. 1층에는 출입구가 함께 있고, 더 올릴 수 있으면 맨 위에 잠긴 다음 층을 보여 준다.
  const slotCell = (r: (typeof b.rooms)[number], i: number): LayoutCell =>
    r.build
      ? {
          kind: "repair",
          slot: i,
          label: `${i + 1}번 칸 · ${facilityName(r.build.target, r.build.level ?? 1)} 공사`,
        }
      : r.facility
        ? {
            kind: kindForFacility[r.facility],
            slot: i,
            label: `${i + 1}번 칸 · ${roomName(r)}`,
          }
        : {
            kind: "empty",
            slot: i,
            label: `${i + 1}번 칸 · ${home ? "무너진 암석" : "잔해 더미"} · 개척 가능`,
          };
  // 쉘터는 지상 출입층 아래로 지하층이 늘어난다(위에서부터 넘긴다).
  const floorLabel = (f: number) =>
    home
      ? f === 0
        ? "지상 출입층"
        : `B${f} · 지하 ${f}층`
      : `${f + 1}F${f === 0 ? " · 출입층" : ""}`;
  const rows: LayoutRow[] = b.rooms.length
    ? [
        ...Array.from({ length: Math.ceil(b.rooms.length / ROOMS.base) }, (_, f) => ({
          label: floorLabel(f),
          cells: [
            ...(f === 0 ? [{ kind: "entry" as RoomKind }] : []),
            ...b.rooms
              .slice(f * ROOMS.base, (f + 1) * ROOMS.base)
              .map((r, k) => slotCell(r, f * ROOMS.base + k)),
            // 되찾고 아직 수리하지 않은 건물: 낡은 시설 칸 옆 나머지는 수리하면 열리는 칸
            ...(!home && f === 0 && b.rooms.length < Math.min(ROOMS.base, roomSlots(b))
              ? Array.from({ length: Math.min(ROOMS.base, roomSlots(b)) - b.rooms.length }, () => ({
                  kind: "repair" as RoomKind,
                  label: "수리하면 열리는 칸",
                }))
              : []),
            // 쉘터는 한 칸씩 판다: 반만 연 층의 나머지는 암반
            ...(home && f === Math.floor((b.rooms.length - 1) / ROOMS.base)
              ? Array.from({ length: (ROOMS.base - (b.rooms.length % ROOMS.base)) % ROOMS.base }, () => ({
                  kind: "locked" as RoomKind,
                  label: "암반 · 굴착하면 열리는 칸",
                }))
              : []),
          ],
        })),
        ...(!atMaxLevel(s, main) && !(home && b.rooms.length % ROOMS.base) && !needsRepair(main)
          ? [
              {
                label: home
                  ? `B${b.level} · 굴착 예정`
                  : `${b.level + 1}F · 증축 예정`,
                cells: Array.from({ length: ROOMS.base }, () => ({
                  kind: "locked" as RoomKind,
                  label: home ? "암반 · 굴착하면 열리는 칸" : "증축하면 열리는 칸",
                })),
              },
            ]
          : []),
      ]
    : [
        {
          label: "1F · 수리 전",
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
    layoutKey = `${b.id}|${cells.map((c) => `${c.kind}${c.slot ?? ""}`).join(",")}`,
    layoutRooms = layout.floors.flatMap((f) => f.rooms),
    roomIds = new Set(layoutRooms.map((r) => r.id)),
    entryId = layout.entryNode,
    plotId = layoutRooms.find((r) => r.kind === "repair" && r.slot === undefined)?.id;
  // 굴착(쉘터)·증축 중이면 새로 여는 층의 막힌 칸이 공사 현장이다: 인원이 그리로 가고 칸에 작업 모습이 보인다
  const growMain = complexMain(s, b),
    growing = growMain.project?.kind === "expand",
    firstLocked = layoutRooms.find((r) => r.kind === "locked"),
    digRooms =
      growing && firstLocked
        ? home
          ? [firstLocked.id] // 쉘터 굴착은 한 칸씩
          : layoutRooms.filter((r) => r.kind === "locked" && r.floor === firstLocked.floor).map((r) => r.id)
        : [];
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
  const away = awayIds(s);
  const residents = s.people
    .filter((p) => p.alive)
    .map((p) => {
      // 일이 없는 주민은 자기 생활실(주거 칸)에, 생활실이 없으면 쉘터에 있다.
      const assignment = flow.assignments[p.id] ?? null,
        ownRoom = roomIs(s, p.home, "home") ? p.home : null,
        // 탐사 나간 주민은 어느 건물에도 없다(쉘터의 외근 수에 잡힌다)
        here = away.has(p.id)
          ? false
          : assignment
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
          // 굴착·증축 인원은 새로 여는 층의 막힌 칸으로(여럿이면 나눠서)
          if (assignment.room === undefined && digRooms.length) {
            let h = 0;
            for (const c of p.id) h += c.charCodeAt(0);
            return digRooms[h % digRooms.length];
          }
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
        // 쉘터: 칸에 배정됐거나 자기 생활실이 쉘터 칸이면 그 칸, 기초 작업·대기 중이면 해당 시설 칸(없으면 출입구).
        roomId:
          home &&
          !(assignment?.building === b.id) &&
          !(!assignment && ownRoom?.building === b.id)
            ? toRoom(kind).id
            : outpostRoom(),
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
      job: RoomJob | null = null,
      activity = 0;
    const slot = room.slot ?? null,
      r = slot !== null ? b.rooms[slot] : undefined;
    if (r?.build) {
      active = workers.length > 0;
      progress = r.build.progress;
      job = roomJob(s, findJob(s, b.id, slot ?? undefined));
      output = `${facilityName(r.build.target, r.build.level ?? 1)} ${r.build.level ? `${r.build.level}단계 업그레이드` : r.facility ? "재개발" : "개발"} ${Math.round(r.build.progress)}% · 인원 ${workers.length}명`;
      warning = active ? "" : "공사 인원 없음 · 멈춤";
      activity = active ? 1 : 0;
    } else if (r?.facility) {
      const f = flowRooms.find((x) => x.building === b.id && x.room === slot);
      active =
        !!f && (r.facility === "housing" || r.facility === "tavern" || (!!f.worker && f.efficiency > 0));
      output =
        r.facility === "housing"
          ? `주거 칸 · 수용 +${ROOMS.housing + b.effects.housing / ROOMS.base + ((r.level ?? 1) - 1)}`
          : r.facility === "tavern"
            ? "픽서의 의뢰 게시판 · 칸을 눌러 술집에 들어가기"
          : r.facility === "chemlab"
            ? f?.alcohol
              ? `합성 알코올 ${f.alcohol.toFixed(1)}/h · 보유 ${Math.floor(s.alcohol ?? 0)}`
              : `합성 알코올 · 보유 ${Math.floor(s.alcohol ?? 0)}`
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
      activity =
        r.facility === "tavern"
          ? 1
          : f
            ? Math.max(0, Math.min(1, f.efficiency / Math.max(0.01, b.suitability[r.facility])))
            : 0;
    } else if (r) {
      output = home
        ? "무너진 암석이 막고 있습니다 · 개척하면 잔해를 치우고 시설을 짓습니다"
        : "잔해 더미가 막고 있습니다 · 개척하면 잔해를 치우고 시설을 짓습니다";
    } else if (room.kind === "locked" && digRooms.includes(room.id)) {
      // 지금 파고(올리고) 있는 층
      active = workers.length > 0;
      progress = growMain.progress;
      job = roomJob(s, findJob(s, growMain.id));
      output = `${home ? "굴착" : "증축"} ${Math.round(growMain.progress)}% · 이 칸 인원 ${workers.length}명`;
      warning = crewOn(growMain.id) ? "" : "공사 인원 없음 · 멈춤";
      activity = active ? 1 : 0;
    } else if (room.kind === "locked") {
      output = home
        ? "단단한 암반 · 굴착하면 이 칸이 열립니다"
        : `증축하면 이 층에 칸 ${ROOMS.base}개가 열립니다`;
    } else if (room.kind === "repair") {
      active = b.status === "restoring";
      progress = active ? b.progress : null;
      job = active ? roomJob(s, findJob(s, b.id)) : null;
      warning = active && !workers.length ? "공사 인원 없음 · 멈춤" : "";
      output = active
        ? `수리 ${Math.round(b.progress)}% · 끝나면 칸이 열려요`
        : needsRepair(b) || b.status === "secured"
          ? "수리하면 열리는 칸"
          : "미복구 공간 · 되찾은 뒤 수리하세요";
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
      incident: slot !== null && r?.facility && !r.build ? (incidentAt(s, b.id, slot)?.kind ?? null) : null,
      level: r?.facility ? (r.level ?? 1) : 1,
      slot,
      job: accessible ? job : null,
    };
  };
  const rooms = layoutRooms
    .map((room) => {
      const workers = residents
          .filter(
            (p) =>
              p.present &&
              p.roomId === room.id &&
              (p.state === "working" || p.state === "repairing"),
          )
          .map((p) => p.id);
      if (!home || room.kind !== "entry") return outpostRoom(room, workers);
      // 쉘터 출입구: 칸 밖에서 하는 기초 작업(채집·정수·발전·경계) 현황
      const base = (["food", "water", "power", "materials"] as const)
        .map((k) => [k, Math.max(0, flow.production[k] - allOutput[k])] as const)
        .filter(([, v]) => v > 0.005)
        .map(([k, v]) => `${resourceNames[k]} ${v.toFixed(1)}/h`)
        .join(" · ");
      return {
        ...outpostRoom(room, workers),
        label: room.label,
        active: accessible && workers.length > 0,
        output: base ? `기초 작업 · ${base}` : "쉘터 출입구 · 기초 작업 대기",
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
        name: buildingDisplayName(m),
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
    siteExpeditions: s.expeditions
      .filter((e) => e.site)
      .map((e) => ({ site: e.site!, hours: Math.max(0, e.returns - s.hour) })),
    paused,
    timeScale: paused ? 0 : s.clock.speed,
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
      name: b.status === "unknown" ? "미탐사 구조물" : buildingDisplayName(b),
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
      timeScale: paused ? 0 : s.clock.speed,
      progress: b.progress,
      warning:
        b.status === "restoring" && !crewOn(b.id)
          ? "공사 인원 없음 · 멈춤"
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
          delta:
            Math.min(storage(s), Math.max(0, s.resources[k] + flow.delta[k])) - s.resources[k],
        },
      ]),
    ) as GamePresentation["feedback"],
  };
}

/** 지도 위 갱단 표지: 행동대장·두목이 있는 곳, 잠긴 본거지 */
export function gangMarkOf(s: GameState, b: Building): string | null {
  const g = gangAt(s, b);
  if (!g) return null;
  const leaders = gangLeadersAt(s, b);
  if (leaders.length) return leaders.map((m) => `${m.title} ${m.alias ?? m.name}`).join(" · ");
  if (b.id === g.hq) return `${GANGS[g.id]?.name ?? "갱단"} 본거지${g.boss === "sealed" ? " · 잠김" : ""}`;
  return null;
}
