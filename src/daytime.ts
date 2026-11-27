// 하루 24시간과 시간대. 저장의 hour는 그대로 두고, 표시 시각만 06:00에서 시작하도록 민다.
import type { GameState } from "./model";

/** hour 0 = 첫날 06:00 아침 */
export const DAY_START_HOUR = 6;
export const PHASES = [
  { name: "새벽", from: 4, to: 6 },
  { name: "아침", from: 6, to: 11 },
  { name: "점심", from: 11, to: 15 },
  { name: "오후", from: 15, to: 18 },
  { name: "석양", from: 18, to: 20 },
  { name: "밤", from: 20, to: 28 },
] as const;
export type PhaseName = (typeof PHASES)[number]["name"];

/** 0 이상 24 미만의 시계 시각(소수 가능) */
export const clockHour = (hour: number) =>
  (((hour + DAY_START_HOUR) % 24) + 24) % 24;
export const dayNumber = (hour: number) =>
  Math.floor((hour + DAY_START_HOUR) / 24) + 1;
export function phaseOf(clock: number): PhaseName {
  const c = clock < 4 ? clock + 24 : clock;
  return PHASES.find((p) => c >= p.from && c < p.to)?.name ?? "밤";
}
/** 야간 조명 수요 배율: 밤 1, 새벽·석양 0.5, 낮 0 */
export function lightingFactor(clock: number) {
  const phase = phaseOf(clock);
  return phase === "밤" ? 1 : phase === "새벽" || phase === "석양" ? 0.5 : 0;
}
export const formatClock = (hour: number) =>
  `D${String(dayNumber(hour)).padStart(2, "0")} · ${String(Math.floor(clockHour(hour))).padStart(2, "0")}:00`;
export const gamePhase = (s: GameState) => phaseOf(clockHour(s.hour));
