// 성장 순환: 탐사 → 희귀 부품·설계도 → 시설 업그레이드(2·3단계) → 더 많은 생산.
// - 탐사: 발견했지만 아직 확보하지 않은 폐허에 주민 1~3명을 몇 시간 보낸다(게임 시간).
//   돌아오면 부품과 확률로 설계도를 얻고, 위험한 곳일수록 다칠 수 있다. 같은 곳을 다시 뒤지면 덜 나온다.
// - 설계도: 시설 종류마다 하나. 있으면 그 시설 칸을 2·3단계로 올릴 수 있다.
// - 업그레이드: 칸 공사(실제 시간)로 진행하고, 공사 중에는 그 칸이 멈춘다. 재개발하면 1단계로 돌아간다.
import { tally } from "./reign";
import { FACILITIES, facilityName } from "./data";
import { SITE_RECOVERY_HOURS, siteById, siteStock, siteVisits, type ExpeditionSite } from "./sites";
import { storageCapacity } from "./buildings";
import { JOBS, ROOMS } from "./config";
import { jobDuration } from "./jobs";
import type { Building, Facility, GameState, OutingReport, Person } from "./model";

export const LEVELS = {
  max: 3,
  /** 단계별 생산 효율 배수(방위 초소는 대신 단계만큼 경비 자리가 는다) */
  output: [1, 1.4, 1.8],
  /** 주거 칸은 단계마다 수용 +1 */
  housing: 1,
  /** 올라갈 단계별 비용(자재는 건물 복구 난도만큼 는다) */
  cost: {
    2: { materials: 14, parts: 2 },
    3: { materials: 24, parts: 5 },
  } as Record<number, { materials: number; parts: number }>,
  /** 업그레이드 공사 시간: 칸 재개발 시간 × 이 값 × 단계 */
  time: 0.8,
  /** 배정 한도(칸 공사와 같다: 진행 중 인원 조정이 칸 공사 한도를 쓴다) */
  crew: JOBS.roomCrew,
};

export const EXPEDITION = {
  maxPeople: 3,
  /** 걸리는 게임 시간: 기본 + 위험도 10마다 1시간 */
  baseHours: 6,
  /** 출발할 때 한 명마다 식량·식수 */
  food: 2,
  water: 2,
  /** 부품: 기본 + 추가 인원마다 + 위험도 20마다 */
  parts: 2,
  partsPerExtra: 1,
  /** 설계도를 찾을 확률(추가 인원마다 +0.1). 첫 탐사는 반드시 하나 */
  blueprint: 0.35,
  blueprintPerExtra: 0.1,
  /** 한 명이 다칠 확률 = 위험도 / injuryDivisor */
  injuryDivisor: 150,
  injury: 25,
  healthLoss: 10,
};

/** 설계도가 있는 시설(업그레이드용). 술집·화학 창고는 설계도 대신 증류 노트로 연다 */
export const BLUEPRINT_FACILITIES: Facility[] = ["farm", "pump", "generator", "workshop", "housing", "barracks"];
/** 증류 노트: 합성 알코올 제조법이 적힌 노트. 화학 창고·술집을 짓고 올리는 데 필요하다 */
export const DISTILL_NOTE = "distill-note";
export const ITEM_NAMES: Record<string, string> = { [DISTILL_NOTE]: "증류 노트" };
export const hasNote = (s: GameState) => (s.items ?? []).includes(DISTILL_NOTE);
export const noteFacility = (f: Facility) => f === "tavern" || f === "chemlab";

export const roomLevel = (r: { level?: number } | undefined) => r?.level ?? 1;
/** 방위 초소 경비 자리: 단계만큼(1·2·3명) */
export const guardSeats = (r: { level?: number } | undefined) => roomLevel(r);
export const levelOutput = (level: number) => LEVELS.output[Math.min(LEVELS.max, level) - 1] ?? 1;

/** 업그레이드 비용·시간·인원(올라갈 단계 기준). 더 못 올리면 null */
export function upgradeQuote(b: Building, index: number) {
  const room = b.rooms[index];
  if (!room?.facility) return null;
  const next = roomLevel(room) + 1;
  if (next > LEVELS.max) return null;
  const cost = LEVELS.cost[next],
    floor = Math.floor(index / ROOMS.base);
  return {
    next,
    materials: Math.ceil(cost.materials * b.repairDifficulty),
    parts: cost.parts,
    work: ROOMS.rebuildWork * b.repairDifficulty * next,
    crew: LEVELS.crew,
    ms: jobDuration(
      JOBS.roomMs * JOBS.roomFloorGrowth ** floor * b.repairDifficulty * JOBS.rebuildFactor * LEVELS.time * next,
      LEVELS.crew,
    ),
  };
}

/** 업그레이드를 못 하는 이유(할 수 있으면 null). 자재·부품은 따로 본다 */
export function upgradeBlocker(s: GameState, b: Building, index: number): string | null {
  const room = b.rooms[index];
  if (!room?.facility) return "시설이 있는 칸만 올릴 수 있습니다.";
  if (room.build) return "이미 공사 중인 칸입니다.";
  if (roomLevel(room) >= LEVELS.max) return `이미 최고 단계(${LEVELS.max}단계)입니다.`;
  if (noteFacility(room.facility))
    return hasNote(s) ? null : "증류 노트가 필요합니다. 대학 도서관·종합병원을 탐사하면 찾을 수 있습니다(상단 탐사).";
  if (!s.blueprints.includes(room.facility))
    return `${FACILITIES[room.facility].name} 설계도가 필요합니다. 도시 밖 탐사에서 찾을 수 있습니다(상단 탐사).`;
  return null;
}

/** (이전 방식) 도시 안 폐허 탐사 대상. 지금은 도시 밖 탐사지(sites.ts)로 간다 */
export const scavengeable = (b: Building) => b.status === "discovered" && b.owner === null;

/** 밖에 나가 있는 주민 id(탐사대 + 술집 파견 의뢰) */
export const awayIds = (s: GameState) =>
  new Set([
    ...s.expeditions.flatMap((e) => e.people),
    ...(s.requests ?? []).flatMap((r) => (r.kind === "dispatch" && r.people ? r.people : [])),
  ]);

/** 첫 탐사인가(첫 탐사는 설계도를 반드시 하나 찾는다) */
const firstTrip = (s: GameState) =>
  s.blueprints.length === 0 &&
  !s.expeditions.length &&
  !s.scavenged.some((n) => n > 0) &&
  !Object.keys(s.siteVisits ?? {}).length;

/** 탐사지 예상 보상(같은 곳을 다시 뒤질수록 줄고, 며칠 지나면 다시 차오른다) */
export function expeditionPreview(s: GameState, site: ExpeditionSite, people: number) {
  const visits = siteVisits(s, site.id),
    decay = 1 / (1 + visits),
    extra = Math.max(0, people - 1),
    missing = BLUEPRINT_FACILITIES.filter((f) => !s.blueprints.includes(f)),
    // 이곳에서 잘 나오는 설계도 중 아직 없는 것(다 있으면 다른 설계도가 낮은 확률로)
    favored = site.blueprints.filter((f) => missing.includes(f)),
    base = (EXPEDITION.blueprint + extra * EXPEDITION.blueprintPerExtra) * (site.blueprintBonus ?? 1);
  return {
    hours: site.hours,
    parts: Math.max(1, Math.round((site.parts + extra * EXPEDITION.partsPerExtra) * decay)),
    materials: site.materials ? Math.round(site.materials * (1 + 0.3 * extra) * decay) : 0,
    food: site.food ? Math.round(site.food * (1 + 0.3 * extra) * decay) : 0,
    blueprint: !missing.length
      ? 0
      : firstTrip(s)
        ? 1
        : Math.min(0.9, base * decay * (favored.length ? 1 : 0.4)),
    /** 나올 수 있는 설계도 */
    blueprintPool: favored.length ? favored : missing,
    // 증류 노트: 도서관·병원 첫 탐사에서 반드시, 다시 뒤지면 절반씩
    note: hasNote(s) || !site.note ? 0 : decay >= 1 ? 1 : 0.5 * decay,
    relation: site.relation ? Math.max(1, Math.round(site.relation * decay)) : 0,
    injury: Math.min(0.9, site.danger / EXPEDITION.injuryDivisor),
    visits,
  };
}
/** (이전 저장) 도시 안 폐허로 나간 탐사대의 보상 */
function ruinPreview(s: GameState, b: Building, people: number) {
  const visits = s.scavenged[b.id] ?? 0,
    decay = 1 / (1 + visits),
    extra = Math.max(0, people - 1),
    missing = BLUEPRINT_FACILITIES.filter((f) => !s.blueprints.includes(f));
  return {
    hours: EXPEDITION.baseHours,
    parts: Math.max(1, Math.round((EXPEDITION.parts + extra * EXPEDITION.partsPerExtra + Math.floor(b.danger / 20)) * decay)),
    materials: 0,
    food: 0,
    blueprint: missing.length ? Math.min(0.9, (EXPEDITION.blueprint + extra * EXPEDITION.blueprintPerExtra) * decay) : 0,
    blueprintPool: missing,
    note: hasNote(s) || !["library", "lab", "clinic"].includes(b.type) ? 0 : decay >= 1 ? 1 : 0.5 * decay,
    relation: 0,
    injury: Math.min(0.9, b.danger / EXPEDITION.injuryDivisor),
    visits,
  };
}

/** 귀환 보고서를 남긴다(확인할 때까지 저장에 남고, 너무 쌓이면 오래된 것부터 버린다) */
export function addReport(s: GameState, r: Omit<OutingReport, "id" | "hour">) {
  const list = s.reports ?? [],
    id = list.reduce((n, x) => Math.max(n, x.id), 0) + 1;
  s.reports = [...list, { ...r, id, hour: s.hour }].slice(-REPORT_LIMIT);
}
export const REPORT_LIMIT = 20;
/**
 * 돌아온 탐사대를 정산한다. 기록 문장들을 돌려준다.
 * random은 게임 시드 난수.
 */
export function returnExpeditions(s: GameState, random: () => number): string[] {
  const out: string[] = [];
  for (const e of s.expeditions.filter((x) => s.hour >= x.returns)) {
    s.expeditions = s.expeditions.filter((x) => x !== e);
    const site = siteById(e.site),
      ruin = !site && e.building !== undefined ? s.buildings[e.building] : null,
      people = e.people
        .map((id) => s.people.find((p) => p.id === id))
        .filter((p): p is Person => !!p && p.alive);
    if (!people.length || (!site && !ruin)) continue;
    tally(s, "expeditions");
    const p = site ? expeditionPreview(s, site, people.length) : ruinPreview(s, ruin!, people.length),
      place = site?.name ?? ruin!.name;
    let times = 0;
    if (site) {
      times = siteVisits(s, site.id) + 1;
      s.siteVisits = { ...(s.siteVisits ?? {}), [site.id]: { n: times, at: s.hour } };
    } else {
      s.scavenged[ruin!.id] = (s.scavenged[ruin!.id] ?? 0) + 1;
      times = s.scavenged[ruin!.id];
    }
    s.parts += p.parts;
    const found: string[] = [`부품 +${p.parts}`],
      // 보고서용(조금 더 자세히)
      report: string[] = [`희귀 부품 +${p.parts}`];
    if (p.materials) {
      const before = s.resources.materials;
      s.resources.materials = Math.min(storageCapacity(s), before + p.materials);
      const got = Math.round(s.resources.materials - before);
      found.push(`자재 +${got}`);
      report.push(`자재 +${got}${got < p.materials ? `(창고가 차서 ${p.materials - got} 버림)` : ""}`);
    }
    if (p.food) {
      const before = s.resources.food;
      s.resources.food = Math.min(storageCapacity(s), before + p.food);
      const got = Math.round(s.resources.food - before);
      found.push(`식량 +${got}`);
      report.push(`식량 +${got}`);
    }
    if (random() < p.blueprint) {
      const pool = p.blueprintPool.filter((f) => !s.blueprints.includes(f));
      if (pool.length) {
        const f = pool[Math.floor(random() * pool.length)];
        s.blueprints.push(f);
        found.push(`${FACILITIES[f].name} 설계도`);
        report.push(`${FACILITIES[f].name} 설계도 · ${[1, 2, 3].map((l) => facilityName(f, l)).join(" → ")} 업그레이드를 열어 줍니다`);
      }
    }
    if (p.note && random() < p.note) {
      s.items = [...(s.items ?? []), DISTILL_NOTE];
      found.push(`${ITEM_NAMES[DISTILL_NOTE]}(합성 알코올 제조법 · 화학 창고·술집을 지을 수 있다)`);
      report.push(`${ITEM_NAMES[DISTILL_NOTE]} · 화학 창고·술집을 지을 수 있습니다`);
    }
    if (p.relation && s.factions.length) {
      // 가장 사이가 나쁜 세력의 길목 소식을 듣고 오해를 푼다
      const f = [...s.factions].sort((a, b) => a.relation - b.relation)[0];
      f.relation = Math.min(100, f.relation + p.relation);
      found.push(`${f.name} 관계 +${p.relation}`);
      report.push(`${f.name}의 길목 소식 · 관계 +${p.relation}`);
    }
    const hurt: string[] = [];
    for (const q of people)
      if (random() < p.injury) {
        q.injury = Math.min(100, q.injury + EXPEDITION.injury);
        q.health = Math.max(1, q.health - EXPEDITION.healthLoss);
        hurt.push(q.name);
      }
    out.push(
      `${place} 탐사대 귀환(${people.map((q) => q.name).join(", ")}): ${found.join(", ")}.${hurt.length ? ` ${hurt.join(", ")} 부상.` : ""}`,
    );
    addReport(s, {
      kind: "expedition",
      place,
      ...(site ? { site: site.id } : {}),
      people: people.map((q) => q.id),
      found: report,
      hurt,
      note: site
        ? `${place} · ${siteStock(times)}. 다시 가면 덜 나오고, ${SITE_RECOVERY_HOURS / 24}일마다 조금씩 다시 차오릅니다.`
        : `${place}은(는) ${times}번 뒤졌습니다.`,
    });
  }
  return out;
}
