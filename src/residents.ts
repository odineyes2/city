// 주민 개성: 누구를 어디에 보내느냐가 결과를 바꾸게 한다.
// - 작업 숙련(mastery): 식량·식수·전력·자재·경비 분야마다 0~5. 그 분야 칸에서 일한 시간만큼 오르고,
//   단계마다 그 분야 생산이 +8%. 오래 한 일을 계속 맡기면 이득, 바꾸면 처음부터.
// - 궁합(chemistry): 두 주민 사이는 잘 맞음·보통·안 맞음 중 하나(이름표로 정해져 늘 같다).
//   같은 건물(단지)에서 일하면 잘 맞는 동료마다 생산 +5%·사기 회복, 안 맞는 동료마다 -5%·사기 하락(각 ±2명까지).
//   쾌활한 주민은 누구와도 안 맞지 않는다.
import type { GameState, Person, WorkArea } from "./model";

export type MasteryArea = "food" | "water" | "power" | "materials" | "guard";
export const MASTERY_AREAS: MasteryArea[] = ["food", "water", "power", "materials", "guard"];
export const MASTERY_NAMES: Record<MasteryArea, string> = {
  food: "재배",
  water: "정수",
  power: "발전",
  materials: "재활용",
  guard: "경비",
};

export const MASTERY = {
  max: 5,
  /** 시설 칸에서 한 시간 일하면 얻는 경험(쉘터 기초 작업은 절반) */
  gain: 0.02,
  baseWorkFactor: 0.5,
  /** 숙련이 오를수록 천천히 는다: 경험 / (1 + slow × 단계) */
  slow: 0.5,
  /** 성실한 주민은 더 빨리 는다 */
  diligent: 1.25,
  /** 단계마다 생산 증가 */
  bonus: 0.08,
};

export const CHEMISTRY = {
  /** 두 주민이 잘 맞을 확률·안 맞을 확률 */
  like: 0.2,
  dislike: 0.15,
  /** 동료 한 명당 생산 증감, 셈하는 동료 수 상한 */
  output: 0.05,
  cap: 2,
  /** 시간당 사기 증감(한 명당) */
  morale: 0.3,
};

const isMastery = (a: WorkArea | undefined | null): a is MasteryArea =>
  !!a && (MASTERY_AREAS as string[]).includes(a);

export const masteryLevel = (p: Pick<Person, "mastery">, area: WorkArea | null | undefined) =>
  isMastery(area) ? Math.min(MASTERY.max, Math.floor(p.mastery?.[area] ?? 0)) : 0;

export const masteryFactor = (p: Pick<Person, "mastery">, area: WorkArea | null | undefined) =>
  1 + MASTERY.bonus * masteryLevel(p, area);

/** 한 시간 일한 경험을 더한다. 단계가 올랐으면 새 단계를 돌려준다 */
export function addMastery(p: Person, area: WorkArea, inRoom: boolean): number | null {
  if (!isMastery(area)) return null;
  const before = masteryLevel(p, area);
  if (before >= MASTERY.max) return null;
  const gain =
    (MASTERY.gain * (inRoom ? 1 : MASTERY.baseWorkFactor) * (p.trait === "diligent" ? MASTERY.diligent : 1)) /
    (1 + MASTERY.slow * before);
  p.mastery = { ...(p.mastery ?? {}) };
  p.mastery[area] = Math.min(MASTERY.max, Math.round(((p.mastery[area] ?? 0) + gain) * 10000) / 10000);
  const after = masteryLevel(p, area);
  return after > before ? after : null;
}

/** 두 주민의 궁합: 1 잘 맞음, 0 보통, -1 안 맞음. 이름표(id)로 정해져 늘 같다 */
export function affinity(a: Pick<Person, "id" | "trait">, b: Pick<Person, "id" | "trait">): -1 | 0 | 1 {
  if (a.id === b.id) return 0;
  const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  const r = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  if (r < CHEMISTRY.like) return 1;
  if (r < CHEMISTRY.like + CHEMISTRY.dislike)
    return a.trait === "cheerful" || b.trait === "cheerful" ? 0 : -1;
  return 0;
}

/** 일하는 건물(단지 본관 기준)이 같은 동료 */
export interface Chemistry {
  /** 잘 맞는 동료 id */
  likes: string[];
  /** 안 맞는 동료 id */
  dislikes: string[];
  /** 반영 점수(±cap) */
  score: number;
}

/**
 * 주민마다 같은 건물에서 일하는 동료와의 궁합.
 * workplaceOf: 주민 id → 일하는 건물(단지 본관) id, 일하지 않으면 없음
 */
export function chemistryOf(
  s: GameState,
  workplaceOf: Record<string, number | undefined>,
): Record<string, Chemistry> {
  const out: Record<string, Chemistry> = {},
    alive = s.people.filter((p) => p.alive);
  for (const p of alive) {
    const here = workplaceOf[p.id];
    const result: Chemistry = { likes: [], dislikes: [], score: 0 };
    if (here !== undefined)
      for (const q of alive) {
        if (q === p || workplaceOf[q.id] !== here) continue;
        const a = affinity(p, q);
        if (a > 0) result.likes.push(q.id);
        if (a < 0) result.dislikes.push(q.id);
      }
    result.score =
      Math.min(CHEMISTRY.cap, result.likes.length) - Math.min(CHEMISTRY.cap, result.dislikes.length);
    out[p.id] = result;
  }
  return out;
}

export const chemistryFactor = (c: Chemistry | undefined) => 1 + CHEMISTRY.output * (c?.score ?? 0);
