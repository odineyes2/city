// 도시 구조물의 적합성과 복구/용도 전환 견적. 의료·연구는 향후 확장용 특성만 둔다.
import type { Building, Facility, GameState, Room } from "./model";
import { ECONOMY, GROWTH, JOBS, LIBERATION, ROOMS, WORK } from "./config";
import { jobDuration } from "./jobs";
export const emptyRoom = (): Room => ({ facility: null, build: null });
const all: Facility[] = [
  "farm",
  "pump",
  "generator",
  "workshop",
  "housing",
  "barracks",
  "tavern",
  "chemlab",
];
type Profile = {
  label: string;
  fit: Partial<Record<Facility, number>>;
  blocked?: Facility[];
  storage?: number;
  housing?: number;
  healing?: number;
  /** 증축 최대 단계. 없으면 3 */
  maxLevel?: number;
  note: string;
};
export const BUILDING_TYPES: Record<string, Profile> = {
  shelter: {
    label: "지하 환승역",
    fit: { housing: 1 },
    /** 지상 출입층 + 지하 4층. 증축하면 아래로 한 층씩 판다. */
    maxLevel: 5,
    note: "공동체 본부 · 빈 칸에서 시작해 지하로 넓힌다",
  },
  store: {
    label: "식료품점",
    fit: { farm: 1.2, workshop: 1.1 },
    storage: 40,
    note: "기존 보관실을 활용 · 가동 시 저장 +40",
  },
  waterworks: {
    label: "집수 구조물",
    fit: { pump: 1.4, farm: 1.15 },
    blocked: ["generator"],
    note: "기존 배수 설비 · 정수 적합",
  },
  residential: {
    label: "공동 주택",
    fit: { housing: 1.35, farm: 1.05 },
    blocked: ["generator"],
    housing: 2,
    maxLevel: 5,
    note: "주거 운영 시 수용 인원 추가 +2",
  },
  substation: {
    label: "배전 시설",
    fit: { generator: 1.4, barracks: 1.1 },
    blocked: ["farm"],
    note: "잔존 배선 · 발전 적합",
  },
  workshop: {
    label: "정비 시설",
    fit: { workshop: 1.4, generator: 1.15, pump: 0.85 },
    note: "공구와 작업대 · 자재 회수 적합",
  },
  parking: {
    label: "철골 주차장",
    fit: { barracks: 1.35, workshop: 1.1, housing: 0.85 },
    storage: 30,
    maxLevel: 4,
    note: "넓은 면적 · 가동 시 저장 +30",
  },
  market: {
    label: "교역 시장",
    fit: { workshop: 1.2, farm: 1.1 },
    storage: 20,
    maxLevel: 2,
    note: "유통 공간 · 가동 시 저장 +20",
  },
  checkpoint: {
    label: "검문 초소",
    fit: { barracks: 1.4, housing: 0.8 },
    blocked: ["farm", "pump"],
    maxLevel: 4,
    note: "엄폐 구조 · 방위 적합",
  },
  lab: {
    label: "연구 구조물",
    fit: { farm: 1.3, pump: 1.2, generator: 1.1 },
    maxLevel: 4,
    note: "밀폐 설비 · 연구 시스템은 후속 단계",
  },
  library: {
    label: "공공 도서관",
    fit: { housing: 1.2, farm: 0.8 },
    blocked: ["generator"],
    maxLevel: 4,
    note: "공공 공간 · 공동 주거 적합",
  },
  warehouse: {
    label: "물류 창고",
    fit: { workshop: 1.3, barracks: 1.2 },
    storage: 50,
    maxLevel: 2,
    note: "물류 공간 · 가동 시 저장 +50",
  },
  clinic: {
    label: "폐병원",
    fit: { housing: 1.2, pump: 1.15 },
    healing: 0.3,
    maxLevel: 4,
    note: "위생 구획 · 가동 시 부상 회복 +0.3/h. 의료 시스템은 미구현",
  },
  rooftop: {
    label: "고층 옥상",
    fit: { generator: 1.4, farm: 1.2, housing: 0.7 },
    maxLevel: 5,
    note: "채광과 바람 · 발전·농장 적합",
  },
  machine: {
    label: "기계 보관소",
    fit: { workshop: 1.4, generator: 1.25 },
    blocked: ["housing", "farm"],
    note: "위험한 중장비 · 공업 시설 적합",
  },
  tower: {
    label: "관측 타워",
    fit: { barracks: 1.4, generator: 1.2, housing: 0.8 },
    blocked: ["pump"],
    maxLevel: 5,
    note: "높은 시야 · 방위 적합",
  },
};
const types = [
  "shelter",
  "store",
  "waterworks",
  "residential",
  "substation",
  "workshop",
  "parking",
  "market",
  "checkpoint",
  "lab",
  "library",
  "residential",
  "warehouse",
  "checkpoint",
  "residential",
  "clinic",
  "rooftop",
  "warehouse",
  "machine",
  "tower",
];
export function buildingTraits(
  id: number,
): Pick<
  Building,
  | "type"
  | "structure"
  | "repairDifficulty"
  | "allowedFacilities"
  | "suitability"
  | "effects"
  | "project"
  | "level"
  | "annexOf"
  | "rooms"
> {
  const type = types[id],
    p = BUILDING_TYPES[type];
  return {
    type,
    structure: id === 0 ? 100 : 65 + (id % 4) * 6,
    repairDifficulty: id === 0 ? 1 : 1 + (id % 3) * 0.05,
    allowedFacilities: all.filter((f) => !p.blocked?.includes(f)),
    suitability: Object.fromEntries(
      all.map((f) => [f, p.fit[f] ?? 1]),
    ) as Record<Facility, number>,
    effects: {
      storage: p.storage ?? 0,
      housing: p.housing ?? 0,
      healing: p.healing ?? 0,
    },
    project: null,
    level: 1,
    annexOf: null,
    // 쉘터는 처음부터 우리 거점이라 1층(지상 출입층)의 빈 칸 2개로 시작한다.
    rooms: id === 0 ? Array.from({ length: ROOMS.base }, emptyRoom) : [],
  };
}
/** 원래 주민이 돌리던 낡은 시설은 자원을 내는 시설 중에서 고른다(주거·초소·술집·화학은 아님) */
const OLD_FACILITIES: Facility[] = ["farm", "pump", "generator", "workshop"];
/** 그 건물에 가장 잘 맞는 생산 시설(낡은 시설 후보) */
export function bestOldFacility(
  b: Pick<Building, "allowedFacilities" | "suitability">,
): Facility | null {
  let best: Facility | null = null;
  for (const f of OLD_FACILITIES)
    if (b.allowedFacilities.includes(f) && (!best || b.suitability[f] > b.suitability[best]))
      best = f;
  return best;
}
/** 발견 전 건물에 들어 있는 것: 원래 주민 1~3명과 낡은 시설. 쉘터는 없음. */
export function originalDistrict(
  id: number,
  b: Pick<Building, "allowedFacilities" | "suitability">,
): Pick<Building, "locals" | "oldFacility"> {
  if (id === 0) return {};
  return { locals: { count: 1 + ((id * 7) % 3), trust: 0 }, oldFacility: bestOldFacility(b) };
}
/** 낡은 시설로 돌고 있어 수리가 필요한 건물 */
export const needsRepair = (b: Building) =>
  b.condition !== undefined && b.condition < 1;
export const isOperating = (b: Building) =>
  b.owner === "player" && b.status === "operating";
export const storageCapacity = (s: GameState) =>
  ECONOMY.storage +
  s.buildings
    .filter(isOperating)
    .reduce(
      (n, b) =>
        n +
        ECONOMY.storagePerBuilding +
        b.effects.storage +
        GROWTH.storagePerLevel * (b.level - 1),
      0,
    );

// ── 증축·병합 ──────────────────────────────────────────────
export const adjacent = (a: Building, b: Building) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
export const maxLevel = (b: Building) =>
  BUILDING_TYPES[b.type]?.maxLevel ?? 3;
/** 별관이면 본관, 아니면 자기 자신 */
export const complexMain = (s: GameState, b: Building) =>
  b.annexOf === null ? b : (s.buildings[b.annexOf] ?? b);
/** 본관을 첫 번째로 둔 단지 구성 동 */
export const complexMembers = (s: GameState, b: Building) => {
  const main = complexMain(s, b);
  return [main, ...s.buildings.filter((x) => x.annexOf === main.id)];
};
/** 증축 상한: 가장 낮은 동의 종류 상한 + 병합한 동마다 GROWTH.levelsPerAnnex */
export const complexMaxLevel = (s: GameState, b: Building) => {
  const members = complexMembers(s, b);
  return (
    Math.min(...members.map(maxLevel)) +
    GROWTH.levelsPerAnnex * (members.length - 1)
  );
};
export function growthStage(level: number) {
  if (level >= GROWTH.megaLevel) return "메가빌딩";
  if (level >= GROWTH.skyscraperLevel) return "마천루";
  if (level >= 4) return "고층 건물";
  if (level >= 2) return "증축 건물";
  return "재건 건물";
}
/** 저장의 원래 이름은 식별·전투 기록에 그대로 두고, 완공한 층수를 표시 이름에 붙인다. */
export function buildingDisplayName(b: Pick<Building, "id" | "name" | "level">, level = b.level) {
  if (level < 2) return b.name;
  if (b.id === 0) return `${b.name} · 지하 ${level - 1}층`;
  const suffix =
    level >= GROWTH.skyscraperLevel ? growthStage(level) : level >= 4 ? "고층동" : "확장동";
  return `${b.name} · ${level}층 ${suffix}`;
}
/**
 * 단지 위 탑의 바닥: 단지 동으로 꽉 찬 가장 큰 직사각형(본관 포함 우선).
 * 단지 밖 블록을 덮지 않도록 L자 단지는 두 칸 직사각형을 쓴다.
 */
export function towerRect(s: GameState, b: Building) {
  const members = complexMembers(s, b),
    main = members[0],
    has = (x: number, y: number) =>
      members.some((m) => m.x === x && m.y === y);
  let best = { x0: main.x, y0: main.y, x1: main.x, y1: main.y },
    bestScore = -1;
  for (const a of members)
    for (const c of members) {
      const x0 = Math.min(a.x, c.x),
        x1 = Math.max(a.x, c.x),
        y0 = Math.min(a.y, c.y),
        y1 = Math.max(a.y, c.y);
      let full = true;
      for (let x = x0; x <= x1 && full; x++)
        for (let y = y0; y <= y1 && full; y++) full = has(x, y);
      if (!full) continue;
      const area = (x1 - x0 + 1) * (y1 - y0 + 1),
        inside =
          main.x >= x0 && main.x <= x1 && main.y >= y0 && main.y <= y1,
        score = area * 2 + Number(inside);
      if (score > bestScore) {
        bestScore = score;
        best = { x0, y0, x1, y1 };
      }
    }
  return best;
}
/** 단지 전체가 받는 생산 배수: 단계 보너스 × 병합 보너스 */
export const growthOutput = (s: GameState, b: Building) =>
  (1 + GROWTH.outputPerLevel * (b.level - 1)) *
  (1 + GROWTH.mergeOutputBonus * (complexMembers(s, b).length - 1));
/** 칸 유지 자재 배수: 병합 단지는 할인 */
export const maintenanceFactor = (s: GameState, b: Building) =>
  complexMembers(s, b).length > 1 ? 1 - GROWTH.mergeMaintenanceDiscount : 1;

// ── 칸 ──────────────────────────────────────────────────
/** 이 건물(동)이 가질 칸 수 = 층마다 2칸 × 층수(증축 단계). 쉘터도 같다(지상 1층 + 지하층). */
export const roomSlots = (b: Building) => b.openRooms ?? ROOMS.base * b.level;
/** 쉘터 다음 굴착 칸이 속한 층(1 = 지상 출입층). 다른 건물은 다음 증축 단계 */
export const nextExpandLevel = (b: Building) =>
  b.id === 0 ? Math.floor(roomSlots(b) / ROOMS.base) + 1 : b.level + 1;
/** 더 증축·굴착할 수 없는가 */
export const atMaxLevel = (s: GameState, b: Building) =>
  b.id === 0
    ? roomSlots(b) >= ROOMS.base * complexMaxLevel(s, b)
    : b.level >= complexMaxLevel(s, b);
/** 칸 수를 단계에 맞춰 늘린다(줄이지는 않는다). */
export function fillRooms(b: Building) {
  while (b.rooms.length < roomSlots(b)) b.rooms.push(emptyRoom());
}
/** 가장 많이 지은 칸의 시설(같으면 먼저 지은 칸). 도시 외형과 대표 표시용. */
export function dominantFacility(rooms: Room[]): Facility | null {
  const count = new Map<Facility, number>();
  for (const r of rooms)
    if (r.facility) count.set(r.facility, (count.get(r.facility) ?? 0) + 1);
  let best: Facility | null = null;
  for (const [f, n] of count) if (!best || n > count.get(best)!) best = f;
  return best;
}
export const syncFacility = (b: Building) => {
  // 쉘터는 칸 시설과 상관없이 공동체 본부(주거)로 남는다.
  if (b.id === 0) return;
  b.facility = dominantFacility(b.rooms);
};
export const roomsOf = (s: GameState, b: Building) =>
  complexMembers(s, b).flatMap((m) =>
    m.rooms.map((room, index) => ({ building: m, room, index })),
  );
/** 주거 칸 하나의 정원(공동 주택은 칸마다 1명 더, 칸 단계마다 1명 더) */
export const homeCapacity = (b: Building, index?: number) =>
  Math.floor(
    ROOMS.housing +
      b.effects.housing / ROOMS.base +
      (index === undefined ? 0 : (b.rooms[index]?.level ?? 1) - 1),
  );
/** 칸이 지금 그 시설로 쓸 수 있는 상태인지(우리 소유·운영 중·완공·공사 중 아님) */
export function roomIs(s: GameState, ref: { building: number; room: number } | null, kind: "work" | "home") {
  if (!ref) return false;
  const b = s.buildings[ref.building],
    r = b?.rooms[ref.room];
  if (!b || !r || b.owner !== "player" || b.status !== "operating" || r.build || !r.facility) return false;
  // 침수 등으로 멈춘 칸은 쓸 수 없다
  if (s.incidents?.some((i) => i.building === ref.building && i.room === ref.room && i.kind !== "patched"))
    return false;
  return kind === "home" ? r.facility === "housing" : r.facility !== "housing";
}
/** 칸 개발(빈 칸) 또는 재개발(다른 시설 칸) 견적 */
export function roomQuote(b: Building, index: number, target: Facility) {
  const room = b.rooms[index],
    rebuild = !!room?.facility,
    fit = b.suitability[target],
    modifier = fit >= 1.15 ? 0.85 : fit < 1 ? 1.15 : 1;
  const materials = Math.ceil(
    (rebuild ? ROOMS.rebuildCost : ROOMS.buildCost) *
      b.repairDifficulty *
      modifier,
  );
  const work = (rebuild ? ROOMS.rebuildWork : ROOMS.buildWork) * b.repairDifficulty;
  const crew = JOBS.roomCrew,
    floor = Math.floor(index / ROOMS.base),
    ms = jobDuration(
      JOBS.roomMs *
        JOBS.roomFloorGrowth ** floor *
        b.repairDifficulty *
        (rebuild ? JOBS.rebuildFactor : 1),
      crew,
    );
  return {
    materials,
    work,
    ms,
    crew,
    fit,
    rebuild,
    allowed: b.allowedFacilities.includes(target),
    idealHours: Math.ceil(
      work / (WORK.repairWorkers * 1.2 * WORK.repairPerSkill),
    ),
  };
}
/** 복구 인력이 지금 맡을 공사: 건물 공사가 먼저, 그다음 칸 공사(건물·칸 순서) */
export function currentProject(s: GameState):
  | { kind: "building"; building: Building }
  | { kind: "room"; building: Building; index: number }
  | null {
  const building = s.buildings.find(
    (b) => b.owner === "player" && b.status === "restoring",
  );
  if (building) return { kind: "building", building };
  for (const b of s.buildings)
    if (b.owner === "player" && b.status === "operating") {
      const index = b.rooms.findIndex((r) => r.build);
      if (index >= 0) return { kind: "room", building: b, index };
    }
  return null;
}
/** 다른 건물의 병합 공사가 이 건물을 별관으로 예약했는지 */
export const pendingAnnex = (s: GameState, b: Building) =>
  s.buildings.some((x) => x.project?.kind === "merge" && x.project.annex === b.id);
/** 증축·굴착에 배정할 수 있는 인원: 높이 올릴수록 많이 붙을 수 있다 */
export const expandCrew = (level: number) =>
  Math.min(JOBS.expandCrewMax, JOBS.expandCrewBase + Math.floor((level - 1) / 2));
export function expandQuote(s: GameState, b: Building) {
  const members = complexMembers(s, b),
    // 쉘터 굴착은 한 번에 한 칸(층의 절반)이라 자재·작업·시간이 반이다
    dig = b.id === 0 ? 0.5 : 1,
    lv = nextExpandLevel(b) - 1;
  const materials = Math.ceil(
    members.reduce(
      (n, m) => n + m.cost * m.repairDifficulty * GROWTH.expandCostFraction,
      0,
    ) *
      (1 + 0.5 * (lv - 1)) *
      dig,
  );
  const work =
    GROWTH.expandWork *
    (1 + GROWTH.expandWorkPerLevel * (lv - 1)) *
    dig *
    Math.sqrt(members.length);
  const crew = expandCrew(lv),
    ms = jobDuration(
      JOBS.expandMs * JOBS.expandGrowth ** (lv - 1) * Math.sqrt(members.length) * dig,
      crew,
    );
  return {
    materials,
    work,
    ms,
    crew,
    idealHours: Math.ceil(
      work / (WORK.repairWorkers * 1.2 * WORK.repairPerSkill),
    ),
  };
}
/**
 * 병합 견적. 본관보다 낮은 단계면 별관을 본관 단계까지 끌어올리는
 * 비용·작업이 더해진다. 별관의 칸은 시설 그대로 단지에 합쳐진다.
 */
export function mergeQuote(s: GameState, main: Building, annex?: Building) {
  const n = complexMembers(s, main).length + 1;
  const conversion = 0;
  const gap = annex ? Math.max(0, main.level - annex.level) : 0;
  const catchUp = annex
    ? gap * annex.cost * annex.repairDifficulty * GROWTH.expandCostFraction
    : 0;
  const materials =
    Math.ceil(GROWTH.mergeCost * n * (1 + 0.5 * (main.level - 1)) + catchUp) +
    conversion;
  const work =
    GROWTH.mergeWork * (1 + 0.2 * (main.level - 1)) +
    gap * GROWTH.mergeCatchUpWork;
  const crew = JOBS.mergeCrew,
    ms = jobDuration(
      JOBS.mergeMs * JOBS.mergeGrowth ** (main.level - 1) + gap * JOBS.mergeCatchUpMs,
      crew,
    );
  return {
    materials,
    work,
    ms,
    crew,
    idealHours: Math.ceil(
      work / (WORK.repairWorkers * 1.2 * WORK.repairPerSkill),
    ),
  };
}
/** 단지에 붙어 있는 플레이어 소유 이웃(병합 후보, 조건 판정은 엔진) */
export const mergeNeighbors = (s: GameState, b: Building) => {
  const members = complexMembers(s, b);
  // 쉘터(지하)는 병합하지 않는다.
  if (members[0].id === 0) return [];
  return s.buildings.filter(
    (x) =>
      x.id !== 0 &&
      x.owner === "player" &&
      !members.includes(x) &&
      x.annexOf === null &&
      members.some((m) => adjacent(m, x)),
  );
};
/** 확보한 건물 복구 견적. 복구가 끝나면 빈 칸만 생긴다. */
export function restoreQuote(b: Building) {
  const condition = 1 + (100 - b.structure) / 500;
  // 싸워서 되찾아 시설이 상한 건물은 자재가 더 든다
  const damaged = b.condition !== undefined && b.condition < LIBERATION.negotiateCondition ? LIBERATION.battleRepair : 1;
  const materials = Math.ceil(b.cost * b.repairDifficulty * condition * damaged);
  const work = WORK.repairWork * b.repairDifficulty;
  const crew = JOBS.restoreCrew,
    ms = jobDuration(JOBS.restoreMs * b.repairDifficulty * condition, crew);
  return {
    materials,
    work,
    ms,
    crew,
    idealHours: Math.ceil(
      work / (WORK.repairWorkers * 1.2 * WORK.repairPerSkill),
    ),
  };
}
