// 굶주림·갈증: 모자란 식량·식수를 사람마다 나누고(rationOut), 결핍이 몸을 해치는 속도를 사람마다 다르게 한다(needDamage).
// - 나누기: 절약 배급이면 모두 같은 비율로 조금씩, 그 밖에는 가장 굶주린(목마른) 사람부터 온전한 몫을 준다.
// - 피해: 갈증은 하루 반, 굶주림은 4~5일쯤에 목숨을 잃는다. 튼튼함·부상·남은 체력·타고난 버팀(사람마다 ±20%)에 따라 다르다.
import { ECONOMY, LIFE } from "./config";
import { foodFactor } from "./origins";
import type { GameState, Person, Stock } from "./model";

/** 받은 비율(0~1). 안드로이드는 power(충전)도 */
export type Fed = Record<string, { food: number; water: number; power?: number }>;
type Need = "food" | "water";

/** 이 사람이 한 시간에 먹는 몫 */
export function shareOf(s: GameState, p: Person, key: Need) {
  if (p.android) return 0; // 안드로이드는 먹고 마시지 않는다(전력은 economy가 따로 센다)
  return key === "food"
    ? foodFactor(p) * ECONOMY.consumption.food * (s.policy === "ration" ? ECONOMY.rationMultiplier : 1)
    : ECONOMY.consumption.water;
}

/** 공급된 식량·식수를 사람마다 나눈다. 값은 받은 비율(0~1) */
export function rationOut(s: GameState, alive: Person[], supplied: Pick<Stock, Need>): Fed {
  const fed: Fed = Object.fromEntries(alive.map((p) => [p.id, { food: 1, water: 1 }]));
  for (const key of ["food", "water"] as const) {
    const total = alive.reduce((n, p) => n + shareOf(s, p, key), 0);
    let left = supplied[key];
    if (left >= total - 1e-9) continue;
    if (s.policy === "ration") {
      const f = total > 0 ? Math.max(0, left) / total : 0;
      for (const p of alive) fed[p.id][key] = f;
      continue;
    }
    const need = (p: Person) => (key === "food" ? p.hunger : p.thirst);
    const order = [...alive].sort(
      (a, b) => need(b) - need(a) || a.health - b.health || a.id.localeCompare(b.id),
    );
    for (const p of order) {
      const share = shareOf(s, p, key),
        got = Math.min(share, Math.max(0, left));
      fed[p.id][key] = share > 0 ? got / share : 1;
      left -= got;
    }
  }
  return fed;
}

/** 받은 비율 f에 따른 한 시간의 욕구 변화(덜 받을수록 오르고, 받은 만큼 가라앉는다) */
export const needChange = (gain: number, recovery: number, f: number) =>
  gain * (1 - f) - recovery * f;

/** 타고난 버팀: 공동체·사람마다 정해진 0.8~1.2 배(시드 난수를 쓰지 않아 다른 사건 순서를 바꾸지 않는다) */
export function grit(s: GameState, p: Person) {
  let h = 2166136261;
  for (const c of s.campaignId + ":" + p.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return 0.8 + ((h >>> 0) % 41) / 100;
}

/** 지금 결핍이 이 사람의 체력을 시간당 얼마나 깎는지. 결핍이 없으면 0 */
export function needDamage(s: GameState, p: Person) {
  if (p.android) return 0; // 방전은 몸을 해치지 않고 효율만 떨어뜨린다
  const thirst = p.thirst >= LIFE.criticalNeed ? LIFE.thirstDamage : 0,
    hunger =
      p.hunger >= LIFE.criticalNeed ? LIFE.hungerDamage * (p.trait === "glutton" ? 1.25 : 1) : 0;
  if (!thirst && !hunger) return 0;
  return (
    ((thirst + hunger) *
      (p.trait === "tough" ? 0.75 : 1) *
      (1 + (p.injury / 100) * 0.6) *
      // 약해질수록 더 빨리 무너진다
      (1 + (1 - p.health / 100) * 0.6)) /
    grit(s, p)
  );
}
