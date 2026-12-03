// 술집 의뢰: 세력이 직접 보내지 않는다. 술집이 열리면 픽서가 매일 아침 6시에 게시판에 의뢰를 건다.
// 플레이어가 술집에 들어가 원하는 의뢰를 골라 받는다(동시에 받을 수 있는 수는 술집 단계만큼).
// - 납품(deliver): 기한(받은 뒤 3일) 안에 자원을 가져오면 성공. 넘기거나 포기하면 실패.
// - 파견(dispatch): 역할이 맞는 주민을 정한 시간 보내면 돌아올 때 성공(그동안 일에서 빠진다).
// 성공하면 보상과 의뢰주 세력 관계, 픽서 평판이 오르고, 실패하면 평판·관계가 떨어진다.
// 술집 열기: 술집 칸(설계도 필요)을 짓거나, 시장 건물(교각 시장)을 확보·복구하면 그 안의 선술집이 열린다.
import { tally } from "./reign";
import { FACILITIES, RESOURCE_NAMES, ROLE_NAMES } from "./data";
import { clockHour } from "./daytime";
import { addReport } from "./progression";
import type { FactionRequest, GameState, Person, Resource, Role } from "./model";

/** 설계도 보상 후보(업그레이드용 6종). progression과 같은 목록(서로 가져오지 않게 여기 둔다) */
const BLUEPRINT_FACILITIES = ["farm", "pump", "generator", "workshop", "housing", "barracks"] as const;

export const REQUESTS = {
  /** 게시판이 바뀌는 시각(매일) */
  refreshHour: 6,
  /** 게시판 의뢰 수: 기본 + 평판 5마다 1(최대 +2) */
  boardBase: 3,
  boardMaxBonus: 2,
  /** 이보다 관계가 나쁜 세력은 의뢰주가 되지 않는다 */
  minRelation: -30,
  /** 납품 기한(받은 뒤 게임 시간), 기한 임박 알림 */
  deadlineHours: 72,
  warnHours: 12,
  /** 자원별 기본 요구량(게임이 흐를수록 늘어난다: 240시간마다 +100%, 최대 3배) */
  base: { food: 20, water: 20, power: 12, materials: 15 } as Record<Resource, number>,
  growEvery: 240,
  maxScale: 3,
  /** 파견 의뢰 비율, 걸리는 시간(최소~최대) */
  dispatchShare: 0.4,
  dispatchHours: [8, 16] as const,
  /** 성공하면 의뢰주 관계, 관계 보상이면 더 */
  relation: 10,
  relationReward: 20,
  /** 실패(기한 초과·포기)하면 */
  failRelation: -8,
  failRep: -2,
  /** 성공하면 픽서 평판, 평판마다 부품·자재 보상 +5%(최대 +100%) */
  successRep: 1,
  repBonus: 0.05,
  /** 설계도 보상 확률(못 얻은 설계도가 있을 때), 이미 있으면 대신 주는 부품 */
  blueprint: 0.25,
  duplicateParts: 3,
};

export const FIXER = { id: "fixer", name: "도윤", gender: "male" as const, role: "scavenger" as Role };

const RESOURCES: Resource[] = ["food", "water", "power", "materials"];
const ROLES: Role[] = ["farmer", "engineer", "scavenger", "guard"];
const isDispatch = (r: FactionRequest) => r.kind === "dispatch";

/** 술집 단계: 술집 칸의 최고 단계, 시장 건물을 확보했으면 최소 1. 0이면 닫힘 */
export function tavernLevel(s: GameState) {
  let level = 0;
  for (const b of s.buildings) {
    if (b.owner !== "player" || b.status !== "operating") continue;
    if (b.type === "market") level = Math.max(level, 1);
    b.rooms.forEach((r) => {
      if (r.facility === "tavern" && !r.build) level = Math.max(level, r.level ?? 1);
    });
  }
  return level;
}
export const tavernOpen = (s: GameState) => tavernLevel(s) > 0;
/** 동시에 받을 수 있는 의뢰 수 = 술집 단계 */
export const contractSlots = (s: GameState) => tavernLevel(s);

/** 파견 중인 주민 */
export const dispatchedIds = (s: GameState) =>
  new Set(s.requests.flatMap((r) => (isDispatch(r) && r.people ? r.people : [])));

/** 다음 게시판 갱신 시각 */
export function nextRefresh(s: GameState) {
  const day = Math.floor(s.hour / 24);
  return clockHour(s.hour) < REQUESTS.refreshHour
    ? day * 24 + REQUESTS.refreshHour
    : (day + 1) * 24 + REQUESTS.refreshHour;
}

export function requestText(s: GameState, r: FactionRequest) {
  const f = s.factions.find((x) => x.id === r.faction);
  const reward =
    r.reward.kind === "parts"
      ? `부품 ${r.reward.amount}`
      : r.reward.kind === "blueprint"
        ? `${FACILITIES[r.reward.facility!].name} 설계도`
        : r.reward.kind === "materials"
          ? `자재 ${r.reward.amount}`
          : `관계 +${REQUESTS.relationReward - REQUESTS.relation} 추가`;
  const want = isDispatch(r)
    ? `${ROLE_NAMES[r.role!]} ${r.count}명 · ${r.hours}시간 파견`
    : `${RESOURCE_NAMES[r.resource]} ${r.amount} 납품`;
  const left = !r.accepted
    ? Math.max(0, r.expires - s.hour)
    : isDispatch(r)
      ? Math.max(0, (r.returns ?? s.hour) - s.hour)
      : Math.max(0, (r.deadline ?? s.hour) - s.hour);
  return {
    faction: f?.name ?? "세력",
    kind: isDispatch(r) ? "파견" : "납품",
    want,
    reward: `${reward} · 관계 +${REQUESTS.relation}`,
    left,
  };
}

function makeContract(s: GameState, random: () => number, expires: number): FactionRequest | null {
  const clients = s.factions.filter((f) => f.relation >= REQUESTS.minRelation);
  if (!clients.length) return null;
  const f = clients[Math.floor(random() * clients.length)],
    scale = Math.min(REQUESTS.maxScale, 1 + s.hour / REQUESTS.growEvery),
    bonus = 1 + Math.min(1, s.fixerRep * REQUESTS.repBonus),
    dispatch = random() < REQUESTS.dispatchShare && s.people.filter((p) => p.alive).length >= 3;
  const resource = random() < 0.5 ? f.resource : RESOURCES[Math.floor(random() * RESOURCES.length)],
    amount = Math.round(REQUESTS.base[resource] * scale),
    role = ROLES[Math.floor(random() * ROLES.length)],
    count = scale > 1.5 && random() < 0.3 ? 2 : 1,
    [lo, hi] = REQUESTS.dispatchHours,
    hours = Math.round(lo + random() * (hi - lo)),
    // 보상 크기 기준: 납품량, 파견은 사람·시간
    size = dispatch ? count * hours * 1.2 : amount;
  const unknown = BLUEPRINT_FACILITIES.filter((x) => !s.blueprints.includes(x)),
    roll = random();
  const reward: FactionRequest["reward"] =
    unknown.length && roll < REQUESTS.blueprint
      ? { kind: "blueprint", amount: 1, facility: unknown[Math.floor(random() * unknown.length)] }
      : roll < 0.6
        ? { kind: "parts", amount: Math.round((2 + Math.floor(size / 15)) * bonus) }
        : roll < 0.8 && (dispatch || resource !== "materials")
          ? { kind: "materials", amount: Math.round(size * 1.2 * bonus) }
          : { kind: "relation", amount: REQUESTS.relationReward };
  return {
    id: s.nextRequest++,
    faction: f.id,
    kind: dispatch ? "dispatch" : "deliver",
    resource,
    amount,
    ...(dispatch ? { role, count, hours } : {}),
    reward,
    posted: s.hour,
    expires,
    accepted: false,
  };
}

/** 합성 알코올: 화학 창고가 만들고(저장 상한), 술집이 게시판을 갈 때 써서 손님(의뢰)을 늘린다 */
export const ALCOHOL = {
  max: 80,
  /** 게시판을 갈 때 의뢰 한 건을 더 걸 때마다 쓰는 양, 더 거는 최대 건수 */
  perPosting: 8,
  maxExtra: 2,
};

/** 이번 게시판에 알코올로 더 걸 수 있는 의뢰 수(0이면 알코올이 없어 손님이 적다: -1) */
export const alcoholPostings = (s: GameState) =>
  (s.alcohol ?? 0) <= 0 ? -1 : Math.min(ALCOHOL.maxExtra, Math.floor((s.alcohol ?? 0) / ALCOHOL.perPosting));

/** 게시판을 새로 건다(술집이 열려 있을 때). 알코올이 넉넉하면 더 걸고, 그만큼 쓴다 */
export function refreshBoard(s: GameState, random: () => number) {
  const extra = alcoholPostings(s);
  if (extra > 0) s.alcohol = Math.max(0, (s.alcohol ?? 0) - extra * ALCOHOL.perPosting);
  const n = Math.max(
      1,
      REQUESTS.boardBase + Math.min(REQUESTS.boardMaxBonus, Math.floor(s.fixerRep / 5)) + extra,
    ),
    expires = nextRefresh(s);
  s.board = [];
  for (let i = 0; i < n; i++) {
    const c = makeContract(s, random, expires);
    if (c) s.board.push(c);
  }
  s.boardDay = Math.floor(s.hour / 24);
}

function fail(s: GameState, r: FactionRequest) {
  const f = s.factions.find((x) => x.id === r.faction);
  if (f) f.relation = Math.max(-100, f.relation + REQUESTS.failRelation);
  s.fixerRep = Math.max(0, s.fixerRep + REQUESTS.failRep);
}

/** 성공 보상을 준다. 보상 문장을 돌려준다 */
function succeed(s: GameState, r: FactionRequest) {
  const f = s.factions.find((x) => x.id === r.faction),
    gain = r.reward.kind === "relation" ? REQUESTS.relationReward : REQUESTS.relation;
  if (f) f.relation = Math.min(100, f.relation + gain);
  s.fixerRep += REQUESTS.successRep;
  tally(s, "requests");
  let reward = requestText(s, r).reward.replace(/ · 관계 \+\d+$/, "");
  if (r.reward.kind === "parts") s.parts += r.reward.amount;
  if (r.reward.kind === "materials") s.resources.materials += r.reward.amount;
  if (r.reward.kind === "blueprint" && r.reward.facility) {
    // 그사이 같은 설계도를 얻었으면 부품으로 대신 준다
    if (s.blueprints.includes(r.reward.facility)) {
      s.parts += REQUESTS.duplicateParts;
      reward = `부품 ${REQUESTS.duplicateParts}(설계도는 이미 있음)`;
    } else s.blueprints.push(r.reward.facility);
  }
  return `${reward} · 관계 +${gain} · 픽서 평판 +${REQUESTS.successRep}`;
}

/**
 * 한 시간마다: 파견 귀환·납품 기한·기한 임박 알림, 그리고 매일 아침 게시판 갱신.
 * online이 아니면(부재 중) 게시판은 바꾸지만 알림 문장은 줄인다. 기록 문장을 돌려준다.
 */
export function tickRequests(s: GameState, random: () => number, online: boolean): string[] {
  const out: string[] = [];
  for (const r of [...s.requests]) {
    const t = requestText(s, r);
    if (isDispatch(r)) {
      if (s.hour >= (r.returns ?? 0)) {
        s.requests = s.requests.filter((x) => x !== r);
        const reward = succeed(s, r);
        out.push(`${t.faction} 파견 의뢰 완료(${t.want}). 보상: ${reward}.`);
        addReport(s, {
          kind: "dispatch",
          place: t.faction,
          people: (r.people ?? []).filter((id) => s.people.some((p) => p.id === id && p.alive)),
          found: reward.split(" · "),
          hurt: [],
          note: `${t.want} · 픽서 의뢰 완료`,
        });
      }
    } else if (s.hour >= (r.deadline ?? 0)) {
      s.requests = s.requests.filter((x) => x !== r);
      fail(s, r);
      out.push(`${t.faction} 의뢰 기한을 넘겼습니다(${t.want}). 관계 ${REQUESTS.failRelation} · 픽서 평판 ${REQUESTS.failRep}.`);
    } else if (!r.warned && (r.deadline ?? 0) - s.hour <= REQUESTS.warnHours) {
      r.warned = true;
      out.push(`${t.faction} 의뢰 기한이 ${REQUESTS.warnHours}시간 남았습니다: ${t.want}.`);
    }
  }
  if (!tavernOpen(s)) {
    s.board = [];
    return out;
  }
  const day = Math.floor(s.hour / 24),
    due = s.boardDay < 0 || (s.boardDay < day && clockHour(s.hour) >= REQUESTS.refreshHour);
  if (due) {
    const first = s.boardDay < 0;
    refreshBoard(s, random);
    if (online)
      out.push(
        first
          ? `술집이 열렸습니다. 픽서 ${FIXER.name}이(가) 의뢰 ${s.board.length}건을 게시판에 걸었습니다.`
          : `술집 게시판이 새로 바뀌었습니다. 의뢰 ${s.board.length}건.`,
      );
  }
  return out;
}

/** 파견 보낼 수 있는 주민인지(아니면 이유) */
export function dispatchBlocker(s: GameState, p: Person, busy: Set<string>, away: Set<string>) {
  if (!p.alive) return "보낼 수 없음";
  if (away.has(p.id)) return "탐사·파견 중";
  if (busy.has(p.id)) return "공사 중";
  if (p.id === s.leader && !s.expeditionLeader) return "지도자(원정 안 함)";
  if (p.health < 40 || p.injury >= 50) return "몸이 성치 않음";
  return "";
}

/**
 * 의뢰에 답한다. accept(게시판에서 받기, 파견이면 people 필요)·deliver(납품)·decline(받은 의뢰 포기).
 * busy·away는 공사·탐사 중인 주민. 실패하면 이유, 성공하면 기록 문장.
 */
export function answerRequest(
  s: GameState,
  id: number,
  action: "accept" | "decline" | "deliver",
  people: string[] | undefined,
  busy: Set<string>,
  away: Set<string>,
): { error: string } | { log: string } {
  if (action === "accept") {
    const r = s.board.find((x) => x.id === id);
    if (!r) return { error: s.requests.some((x) => x.id === id) ? "이미 받은 의뢰입니다." : "게시판에서 내려간 의뢰입니다." };
    if (!tavernOpen(s)) return { error: "술집이 열려 있어야 의뢰를 받을 수 있습니다." };
    if (s.requests.length >= contractSlots(s))
      return { error: `동시에 받을 수 있는 의뢰는 ${contractSlots(s)}건입니다(술집 단계를 올리면 늘어남).` };
    const t = requestText(s, r);
    if (isDispatch(r)) {
      const ids = [...new Set(people ?? [])];
      if (ids.length !== r.count) return { error: `${ROLE_NAMES[r.role!]} ${r.count}명을 골라 보내세요.` };
      for (const pid of ids) {
        const p = s.people.find((x) => x.id === pid);
        if (!p) return { error: "보낼 수 없는 주민이 있습니다." };
        if (p.role !== r.role) return { error: `${p.name}은(는) ${ROLE_NAMES[r.role!]}가 아닙니다.` };
        const why = dispatchBlocker(s, p, busy, away);
        if (why) return { error: `${p.name}: ${why}` };
      }
      r.people = ids;
      r.returns = s.hour + (r.hours ?? 8);
    } else r.deadline = s.hour + REQUESTS.deadlineHours;
    r.accepted = true;
    s.board = s.board.filter((x) => x !== r);
    s.requests.push(r);
    return {
      log: isDispatch(r)
        ? `${t.faction} 파견 의뢰를 받았습니다: ${r.people!.map((pid) => s.people.find((p) => p.id === pid)!.name).join(", ")} ${r.hours}시간 파견.`
        : `${t.faction} 의뢰를 받았습니다: ${t.want}(${REQUESTS.deadlineHours}시간 안에).`,
    };
  }
  const r = s.requests.find((x) => x.id === id);
  if (!r) return { error: "진행 중인 의뢰가 아닙니다." };
  const t = requestText(s, r);
  if (action === "decline") {
    if (isDispatch(r)) return { error: "파견 나간 주민은 돌아올 때까지 기다려야 합니다." };
    s.requests = s.requests.filter((x) => x !== r);
    fail(s, r);
    return { log: `${t.faction} 의뢰(${t.want})를 포기했습니다. 관계 ${REQUESTS.failRelation} · 픽서 평판 ${REQUESTS.failRep}.` };
  }
  if (isDispatch(r)) return { error: "파견 의뢰는 주민이 돌아오면 끝납니다." };
  if (s.resources[r.resource] < r.amount)
    return { error: `${RESOURCE_NAMES[r.resource]} ${r.amount} 필요(지금 ${Math.floor(s.resources[r.resource])})` };
  s.resources[r.resource] -= r.amount;
  s.requests = s.requests.filter((x) => x !== r);
  return { log: `${t.faction}에 ${RESOURCE_NAMES[r.resource]} ${r.amount} 납품 완료. 보상: ${succeed(s, r)}.` };
}
