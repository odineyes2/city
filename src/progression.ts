// 성장 순환: 탐사 → 희귀 부품·설계도 → 시설 업그레이드(2·3단계) → 더 많은 생산.
// - 탐사: 발견했지만 아직 확보하지 않은 폐허에 주민 1~3명을 몇 시간 보낸다(게임 시간).
//   돌아오면 부품과 확률로 설계도를 얻고, 위험한 곳일수록 다칠 수 있다. 같은 곳을 다시 뒤지면 덜 나온다.
// - 설계도: 시설 종류마다 하나. 있으면 그 시설 칸을 2·3단계로 올릴 수 있다.
// - 업그레이드: 칸 공사(실제 시간)로 진행하고, 공사 중에는 그 칸이 멈춘다. 재개발하면 1단계로 돌아간다.
import { tally } from "./reign";
import { FACILITIES, facilityName } from "./data";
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
/** 증류 노트가 나오는 폐허 종류(도서관·연구소·의원). 그런 곳의 첫 탐사에서 반드시 나온다 */
export const NOTE_SITES = ["library", "lab", "clinic"];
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
    return hasNote(s) ? null : "증류 노트가 필요합니다. 도서관·연구소·의원 폐허를 탐사하면 찾을 수 있습니다.";
  if (!s.blueprints.includes(room.facility))
    return `${FACILITIES[room.facility].name} 설계도가 필요합니다. 폐허 탐사에서 찾을 수 있습니다.`;
  return null;
}

/** 탐사 갈 수 있는 곳: 발견했지만 아무도 차지하지 않은 폐허 */
export const scavengeable = (b: Building) => b.status === "discovered" && b.owner === null;

export const expeditionHours = (b: Building) => EXPEDITION.baseHours + Math.floor(b.danger / 10);

/** 밖에 나가 있는 주민 id(탐사대 + 술집 파견 의뢰) */
export const awayIds = (s: GameState) =>
  new Set([
    ...s.expeditions.flatMap((e) => e.people),
    ...(s.requests ?? []).flatMap((r) => (r.kind === "dispatch" && r.people ? r.people : [])),
  ]);

/** 예상 보상(같은 곳을 다시 뒤질수록 줄어든다) */
export function expeditionPreview(s: GameState, b: Building, people: number) {
  const visits = s.scavenged[b.id] ?? 0,
    decay = 1 / (1 + visits),
    extra = Math.max(0, people - 1);
  return {
    hours: expeditionHours(b),
    parts: Math.max(1, Math.round((EXPEDITION.parts + extra * EXPEDITION.partsPerExtra + Math.floor(b.danger / 20)) * decay)),
    blueprint: BLUEPRINT_FACILITIES.every((f) => s.blueprints.includes(f))
      ? 0
      : s.blueprints.length === 0 && !s.expeditions.length && !(s.scavenged.some((n) => n > 0))
        ? 1
        : Math.min(0.9, (EXPEDITION.blueprint + extra * EXPEDITION.blueprintPerExtra) * decay),
    // 증류 노트: 도서관·연구소·의원의 첫 탐사에서 반드시, 다시 뒤지면 절반씩
    note: hasNote(s) || !NOTE_SITES.includes(b.type) ? 0 : decay >= 1 ? 1 : 0.5 * decay,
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
    const b = s.buildings[e.building],
      people = e.people
        .map((id) => s.people.find((p) => p.id === id))
        .filter((p): p is Person => !!p && p.alive);
    if (!people.length) continue;
    tally(s, "expeditions");
    const p = expeditionPreview(s, b, people.length);
    s.scavenged[b.id] = (s.scavenged[b.id] ?? 0) + 1;
    s.parts += p.parts;
    const found: string[] = [`부품 +${p.parts}`],
      // 보고서용(조금 더 자세히)
      report: string[] = [`희귀 부품 +${p.parts}`];
    if (random() < p.blueprint) {
      const unknown = BLUEPRINT_FACILITIES.filter((f) => !s.blueprints.includes(f));
      if (unknown.length) {
        const f = unknown[Math.floor(random() * unknown.length)];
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
    const hurt: string[] = [];
    for (const q of people)
      if (random() < p.injury) {
        q.injury = Math.min(100, q.injury + EXPEDITION.injury);
        q.health = Math.max(1, q.health - EXPEDITION.healthLoss);
        hurt.push(q.name);
      }
    out.push(
      `${b.name} 탐사대 귀환(${people.map((q) => q.name).join(", ")}): ${found.join(", ")}.${hurt.length ? ` ${hurt.join(", ")} 부상.` : ""}`,
    );
    addReport(s, {
      kind: "expedition",
      place: b.name,
      building: b.id,
      people: people.map((q) => q.id),
      found: report,
      hurt,
      note: `${b.name}은(는) ${s.scavenged[b.id]}번 뒤졌습니다. 다시 가면 덜 나옵니다.`,
    });
  }
  return out;
}
