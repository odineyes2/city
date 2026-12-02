// 지도자의 재임 업적과 주민의 사망 원인. 엔진은 tally로 세고, 화면은 reignFacts·deathText로 읽는다.
import { LIFE } from "./config";
import type { DeathCause, GameState, Person, Reign } from "./model";

export const blankReign = (since: number): Reign => ({
  since,
  secured: 0,
  battlesWon: 0,
  battlesLost: 0,
  joined: 0,
  lost: 0,
  expeditions: 0,
  requests: 0,
  built: 0,
});

export type ReignCount = Exclude<keyof Reign, "since" | "trackedFrom">;
export const REIGN_COUNTS: ReignCount[] = [
  "secured",
  "battlesWon",
  "battlesLost",
  "joined",
  "lost",
  "expeditions",
  "requests",
  "built",
];

export function tally(s: GameState, key: ReignCount, n = 1) {
  if (!s.reign) s.reign = blankReign(s.hour);
  s.reign[key] += n;
}

export const DEATH_NAMES: Record<DeathCause, string> = {
  hunger: "굶주림",
  thirst: "갈증(탈수)",
  battle: "전투 부상",
  unknown: "원인 기록 없음",
};

/** 지금 몸을 해치는 결핍(굶주림·갈증). 둘 다면 더 심한 쪽, 없으면 null */
export function needHarm(p: Person): "hunger" | "thirst" | null {
  const thirst = p.thirst >= LIFE.criticalNeed,
    hunger = p.hunger >= LIFE.criticalNeed;
  if (thirst && hunger) return p.thirst >= p.hunger ? "thirst" : "hunger";
  return thirst ? "thirst" : hunger ? "hunger" : null;
}

/** 원인별로 다음에 무엇을 하면 되는지 */
export const DEATH_ADVICE: Record<DeathCause, string> = {
  thirst: "식수가 바닥났습니다. 정수 시설을 늘리거나 식수 작업 우선순위를 올리세요.",
  hunger: "식량이 바닥났습니다. 식량 생산 칸을 늘리거나 식량 작업 우선순위를 올리세요.",
  battle: "전력이 방어보다 약하면 탐사대가 크게 다칩니다. 장비와 경비를 먼저 갖추세요.",
  unknown: "",
};

/** "갈증(탈수) · 「역 앞 상가」" 형태의 사망 원인 한 줄 */
export function deathText(p: Person) {
  if (!p.death) return DEATH_NAMES.unknown;
  return `${DEATH_NAMES[p.death.cause]}${p.death.place ? ` · ${p.death.place}` : ""}`;
}

/** 업적 표: 0인 항목은 뺀다(전투 패배·잃은 주민은 0이어도 의미가 없어 뺀다) */
export function reignFacts(r: Reign): { label: string; value: string }[] {
  const facts: [string, number, string][] = [
    ["확보한 건물", r.secured, "곳"],
    ["완공한 공사", r.built, "건"],
    ["전투 승리", r.battlesWon, "회"],
    ["전투 패배", r.battlesLost, "회"],
    ["합류한 주민", r.joined, "명"],
    ["다녀온 탐사", r.expeditions, "회"],
    ["끝낸 의뢰", r.requests, "건"],
    ["잃은 주민", r.lost, "명"],
  ];
  return facts.filter(([, n]) => n > 0).map(([label, n, unit]) => ({ label, value: `${n}${unit}` }));
}

/** 재임 기간(시간) → "3일 5시간" */
export function spanText(hours: number) {
  const h = Math.max(0, Math.floor(hours)),
    d = Math.floor(h / 24);
  return d ? `${d}일${h % 24 ? ` ${h % 24}시간` : ""}` : `${h}시간`;
}
