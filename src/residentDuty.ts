import { constructionLevel } from "./construction";
import { economy, workerEfficiency, type EconomyFlow } from "./economy";
import { awayIds } from "./progression";
import { MASTERY_AREAS, MASTERY_NAMES, masteryLevel } from "./residents";
import type { GameState, Person } from "./model";

export type Duty = { kind: "idle" | "working" | "away" | "recovering"; label: string };

// 현재 게임의 실제 배정만 읽는다. 후보로 체크한 것 자체는 현재 업무를 바꾸지 않는다.
export function residentDutyReader(game: GameState, flow: EconomyFlow = economy(game)) {
  const away = awayIds(game);
  return (person: Person): Duty => {
    const id = person.id;
    if (away.has(id)) return { kind: "away", label: flow.jobs[id] ?? "외출 중" };
    const assignment = flow.assignments[id];
    if (assignment) {
      const place = assignment.room !== undefined && assignment.area !== "repair"
        ? ` · ${assignment.room + 1}번 칸` : "";
      return { kind: "working", label: (flow.jobs[id] ?? "작업 배정") + place };
    }
    if (!workerEfficiency(person)) return { kind: "recovering", label: "회복 중" };
    return { kind: "idle", label: "유휴" };
  };
}

// 한 번도 경험이 없는 분야는 표시하지 않는다. 레벨은 주민 프로필과 같은 값을 쓴다.
export function residentMasteryBadges(person: Person) {
  const badges = MASTERY_AREAS.filter((area) => (person.mastery?.[area] ?? 0) > 0)
    .map((area) => ({ key: area as string, name: MASTERY_NAMES[area], level: masteryLevel(person, area) }));
  if (person.construction > 0) {
    badges.push({ key: "construction", name: "시공", level: constructionLevel(person) });
  }
  return badges;
}
