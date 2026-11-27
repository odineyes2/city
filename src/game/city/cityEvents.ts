// 지도 위 순간 사건: 직전 상태와 지금 상태를 비교해 찾는다(표시 전용, 저장하지 않음).
import type { Building, GameState } from "../../model";
import { FACILITIES } from "../../data";
import { GROWTH } from "../../config";

export type CityEventKind =
  | "explore"
  | "battle"
  | "negotiate"
  | "complete"
  | "room"
  | "landmark";
export interface CityEvent {
  kind: CityEventKind;
  building: number;
  /** 탐사대·사절이 출발한 우리 블록(맞닿은 곳) */
  from?: number;
  /** 전투 승패 */
  won?: boolean;
  label: string;
}
/** 사건별 재생 시간(초) */
export const EVENT_SECONDS: Record<CityEventKind, number> = {
  explore: 2.4,
  battle: 3.2,
  negotiate: 2.6,
  complete: 2.6,
  room: 2,
  landmark: 4,
};

const adjacent = (a: Building, b: Building) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
/** 대상에 맞닿은 우리 블록 하나(쉘터를 먼저) */
function origin(s: GameState, target: Building) {
  return s.buildings
    .filter((b) => b.owner === "player" && b.id !== target.id && adjacent(b, target))
    .sort((a, b) => a.id - b.id)[0]?.id;
}

export function diffEvents(prev: GameState, next: GameState): CityEvent[] {
  // 다른 캠페인을 불러왔거나 같은 상태면 사건이 없다.
  if (prev === next || prev.campaignId !== next.campaignId) return [];
  const events: CityEvent[] = [];
  const battle = next.battles[0],
    lastBattle = prev.battles[0],
    newBattle =
      !!battle &&
      (next.battles.length !== prev.battles.length ||
        !lastBattle ||
        battle.hour !== lastBattle.hour ||
        battle.building !== lastBattle.building ||
        battle.roll !== lastBattle.roll);
  let battleAt: number | undefined;
  if (newBattle) {
    const target = next.buildings.find((b) => b.name === battle.building);
    if (target) {
      battleAt = target.id;
      events.push({
        kind: "battle",
        building: target.id,
        from: origin(prev, target),
        won: battle.won,
        label: battle.won ? "확보 성공" : "전투 패배",
      });
    }
  }
  for (const b of next.buildings) {
    const p = prev.buildings[b.id];
    if (!p) continue;
    if (p.status === "unknown" && b.status !== "unknown")
      events.push({ kind: "explore", building: b.id, from: origin(prev, b), label: "탐색 완료" });
    if (p.owner !== "player" && b.owner === "player" && b.id !== battleAt)
      events.push({ kind: "negotiate", building: b.id, from: origin(prev, b), label: "협상 · 양도" });
    if (p.status === "restoring" && b.status === "operating") {
      const kind = p.project?.kind ?? "restore";
      const label =
        kind === "expand"
          ? `증축 완료 · ${b.level}층`
          : kind === "merge"
            ? "단지 병합 완료"
            : kind === "convert"
              ? "시설 전환 완료"
              : "복구 완료";
      events.push({ kind: "complete", building: b.id, label });
      // 도시 첫 마천루·메가빌딩(엔진의 관계 보너스와 같은 기준)
      if (kind === "expand")
        for (const [level, title] of [
          [GROWTH.megaLevel, "도시 첫 메가빌딩"],
          [GROWTH.skyscraperLevel, "도시 첫 마천루"],
        ] as const)
          if (
            b.level === level &&
            !prev.buildings.some((x) => x.annexOf === null && x.level >= level)
          ) {
            events.push({ kind: "landmark", building: b.id, label: title });
            break;
          }
    }
    b.rooms.forEach((r, i) => {
      const before = p.rooms[i];
      if (before?.build && !r.build && r.facility === before.build.target)
        events.push({
          kind: "room",
          building: b.id,
          label: `${FACILITIES[r.facility].name} 칸 완공`,
        });
    });
  }
  return events;
}
