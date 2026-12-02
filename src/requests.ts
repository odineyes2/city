// 세력 의뢰: 세력이 가끔 자원 납품을 부탁한다. 받아들이면 기한 안에 그만큼 모아 납품해야 한다.
// 납품하면 관계와 보상(부품·설계도·자재·관계 크게)을 받고, 기한을 넘기면 관계가 떨어진다.
// 사이가 아주 나쁜 세력은 부탁하지 않는다. 의뢰는 세력마다 하나, 접속 중일 때만 새로 온다.
import { FACILITIES, RESOURCE_NAMES } from "./data";
import type { Facility, FactionRequest, GameState, Resource } from "./model";

export const REQUESTS = {
  /** 의뢰가 없는 세력이 한 시간에 의뢰를 낼 확률 */
  chance: 1 / 18,
  /** 이보다 관계가 나쁘면 부탁하지 않는다 */
  minRelation: -30,
  /** 받아들일지 고르는 시간, 받아들인 뒤 기한(게임 시간) */
  offerHours: 12,
  deadlineHours: 36,
  /** 자원별 기본 요구량(게임이 흐를수록 늘어난다: 240시간마다 +100%, 최대 3배) */
  base: { food: 20, water: 20, power: 12, materials: 15 } as Record<Resource, number>,
  growEvery: 240,
  maxScale: 3,
  /** 납품하면 늘 오르는 관계, 관계 보상이면 더 */
  relation: 10,
  relationReward: 20,
  /** 기한을 넘기면 */
  failRelation: -8,
  /** 설계도 보상 확률(못 얻은 설계도가 있을 때), 이미 있으면 대신 주는 부품 */
  blueprint: 0.25,
  duplicateParts: 3,
};

const RESOURCES: Resource[] = ["food", "water", "power", "materials"];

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
  return {
    faction: f?.name ?? "세력",
    want: `${RESOURCE_NAMES[r.resource]} ${r.amount}`,
    reward: `${reward} · 관계 +${REQUESTS.relation}`,
    left: r.accepted ? Math.max(0, (r.deadline ?? s.hour) - s.hour) : Math.max(0, r.expires - s.hour),
  };
}

/** 한 시간마다: 기한이 지난 의뢰를 정리하고, 새 의뢰를 낸다(online일 때만). 기록 문장을 돌려준다 */
export function tickRequests(s: GameState, random: () => number, online: boolean): string[] {
  const out: string[] = [];
  for (const r of [...s.requests]) {
    const f = s.factions.find((x) => x.id === r.faction);
    if (!r.accepted && s.hour >= r.expires) {
      s.requests = s.requests.filter((x) => x !== r);
      out.push(`${f?.name ?? "세력"}의 의뢰(${RESOURCE_NAMES[r.resource]} ${r.amount})가 답이 없어 거둬졌습니다.`);
    } else if (r.accepted && s.hour >= (r.deadline ?? 0)) {
      s.requests = s.requests.filter((x) => x !== r);
      if (f) f.relation = Math.max(-100, f.relation + REQUESTS.failRelation);
      out.push(
        `${f?.name ?? "세력"}의 의뢰 기한을 넘겼습니다(${RESOURCE_NAMES[r.resource]} ${r.amount}). 관계 ${REQUESTS.failRelation}.`,
      );
    }
  }
  if (!online) return out;
  for (const f of s.factions) {
    if (f.relation < REQUESTS.minRelation || s.requests.some((r) => r.faction === f.id)) continue;
    if (random() >= REQUESTS.chance) continue;
    // 절반은 그 세력이 좋아하는 자원, 나머지는 아무 자원
    const resource = random() < 0.5 ? f.resource : RESOURCES[Math.floor(random() * RESOURCES.length)];
    const scale = Math.min(REQUESTS.maxScale, 1 + s.hour / REQUESTS.growEvery),
      amount = Math.round(REQUESTS.base[resource] * scale),
      unknown = (Object.keys(FACILITIES) as Facility[]).filter((x) => !s.blueprints.includes(x)),
      roll = random();
    const reward: FactionRequest["reward"] =
      unknown.length && roll < REQUESTS.blueprint
        ? { kind: "blueprint", amount: 1, facility: unknown[Math.floor(random() * unknown.length)] }
        : roll < 0.6
          ? { kind: "parts", amount: 2 + Math.floor(amount / 15) }
          : roll < 0.8 && resource !== "materials"
            ? { kind: "materials", amount: Math.round(amount * 1.2) }
            : { kind: "relation", amount: REQUESTS.relationReward };
    s.requests.push({
      id: s.nextRequest++,
      faction: f.id,
      resource,
      amount,
      reward,
      posted: s.hour,
      expires: s.hour + REQUESTS.offerHours,
      accepted: false,
    });
    const t = requestText(s, s.requests.at(-1)!);
    out.push(`${t.faction}이(가) 의뢰를 보냈습니다: ${t.want} 납품 → ${t.reward}. ${REQUESTS.offerHours}시간 안에 답하세요.`);
  }
  return out;
}

/** 의뢰에 답한다. 실패하면 이유, 성공하면 기록 문장 */
export function answerRequest(
  s: GameState,
  id: number,
  action: "accept" | "decline" | "deliver",
): { error: string } | { log: string } {
  const r = s.requests.find((x) => x.id === id);
  if (!r) return { error: "이미 끝난 의뢰입니다." };
  const f = s.factions.find((x) => x.id === r.faction),
    t = requestText(s, r);
  if (action === "decline") {
    s.requests = s.requests.filter((x) => x !== r);
    // 받기 전에 거절하면 그만, 받아 놓고 포기하면 기한을 넘긴 것과 같다
    if (!r.accepted) return { log: `${t.faction}의 의뢰(${t.want})를 거절했습니다.` };
    if (f) f.relation = Math.max(-100, f.relation + REQUESTS.failRelation);
    return { log: `${t.faction}의 의뢰(${t.want})를 포기했습니다. 관계 ${REQUESTS.failRelation}.` };
  }
  if (action === "accept") {
    if (r.accepted) return { error: "이미 받아들인 의뢰입니다." };
    r.accepted = true;
    r.deadline = s.hour + REQUESTS.deadlineHours;
    return { log: `${t.faction}의 의뢰를 받아들였습니다: ${t.want}을(를) ${REQUESTS.deadlineHours}시간 안에 납품.` };
  }
  if (!r.accepted) return { error: "먼저 의뢰를 받아들이세요." };
  if (s.resources[r.resource] < r.amount)
    return { error: `${RESOURCE_NAMES[r.resource]} ${r.amount} 필요(지금 ${Math.floor(s.resources[r.resource])})` };
  s.resources[r.resource] -= r.amount;
  s.requests = s.requests.filter((x) => x !== r);
  const gain = r.reward.kind === "relation" ? REQUESTS.relationReward : REQUESTS.relation;
  if (f) f.relation = Math.min(100, f.relation + gain);
  if (r.reward.kind === "parts") s.parts += r.reward.amount;
  if (r.reward.kind === "materials") s.resources.materials += r.reward.amount;
  let reward = t.reward.replace(/ · 관계 \+\d+$/, "");
  if (r.reward.kind === "blueprint" && r.reward.facility) {
    // 그사이 탐사로 같은 설계도를 얻었으면 부품으로 대신 준다
    if (s.blueprints.includes(r.reward.facility)) {
      s.parts += REQUESTS.duplicateParts;
      reward = `부품 ${REQUESTS.duplicateParts}(설계도는 이미 있음)`;
    } else s.blueprints.push(r.reward.facility);
  }
  return { log: `${t.faction}에 ${t.want} 납품 완료. 보상: ${reward} · 관계 +${gain}.` };
}
