import { describe, expect, it } from "vitest";
import { advance, dispatch, newGame } from "../src/engine";
import { diffEvents } from "../src/game/city/cityEvents";
import { fillRooms } from "../src/buildings";
import { GROWTH } from "../src/config";
import type { Command, GameState } from "../src/model";
import { operate } from "./rooms-helpers";

const run = (s: GameState, c: Command) => {
  const r = dispatch(s, c);
  expect(r.error).toBeUndefined();
  return r.state;
};
const finish = (s: GameState, id: number) => {
  for (let i = 0; i < 80 && s.buildings[id].status === "restoring"; i++) s = advance(s);
  return s;
};

describe("지도 순간 사건", () => {
  it("탐색은 맞닿은 우리 블록에서 출발한 탐색 사건이 된다", () => {
    const s = newGame();
    s.buildings[1].status = "unknown";
    const next = run(s, { type: "explore", building: 1 });
    expect(diffEvents(s, next)).toEqual([
      { kind: "explore", building: 1, from: 0, label: "탐색 완료" },
    ]);
  });

  it("자동 전투는 승패와 함께 전투 사건이 되고, 이긴 확보를 협상으로 또 세지 않는다", () => {
    const s = newGame(131);
    const won = run(s, { type: "secure", building: 1 });
    const events = diffEvents(s, won);
    expect(events).toEqual([
      { kind: "battle", building: 1, from: 0, won: true, label: "확보 성공" },
    ]);
    // 패배: 방어가 매우 높은 블록
    const hard = newGame(131);
    hard.buildings[1].danger = 999;
    const lost = run(hard, { type: "secure", building: 1 });
    expect(diffEvents(hard, lost)[0]).toMatchObject({ kind: "battle", won: false, label: "전투 패배" });
  });

  it("보급 협상으로 넘겨받으면 협상 사건이 된다", () => {
    const s = newGame();
    const next = run(s, { type: "negotiate", building: 1 });
    expect(diffEvents(s, next)).toEqual([
      { kind: "negotiate", building: 1, from: 0, label: "협상 · 양도" },
    ]);
  });

  it("복구·증축 완공과 칸 완공을 알아본다", () => {
    let s = run(newGame(), { type: "negotiate", building: 1 });
    s = run(s, { type: "restore", building: 1 });
    let before = s;
    s = finish(s, 1);
    // 완공된 그 시간만 비교한다
    for (let t = before; t !== s; ) {
      const n = advance(t);
      if (n.buildings[1].status === "operating") {
        expect(diffEvents(t, n)).toContainEqual({ kind: "complete", building: 1, label: "복구 완료" });
        break;
      }
      t = n;
    }
    s = run(s, { type: "room", building: 1, room: 0, facility: "farm" });
    before = s;
    let found = false;
    for (let i = 0; i < 20 && !found; i++) {
      const n = advance(before);
      found = diffEvents(before, n).some((e) => e.kind === "room" && e.label === "수경 농장 칸 완공");
      before = n;
    }
    expect(found).toBe(true);
  });

  it("도시 첫 마천루 증축은 랜드마크 사건을 함께 낸다", () => {
    let s = operate(newGame(), 1, ["farm", "farm"]);
    operate(s, 2, ["farm", "farm"]);
    s.resources.materials = 400;
    s = finish(run(s, { type: "merge", building: 1, target: 2 }), 1);
    for (const id of [1, 2]) {
      s.buildings[id].level = GROWTH.skyscraperLevel - 1;
      fillRooms(s.buildings[id]);
    }
    s.resources.materials = 400;
    s = run(s, { type: "expand", building: 1 });
    let prev = s;
    while (prev.buildings[1].status === "restoring") {
      const n = advance(prev);
      if (n.buildings[1].status === "operating") {
        const kinds = diffEvents(prev, n).map((e) => e.label);
        expect(kinds).toContain(`증축 완료 · ${GROWTH.skyscraperLevel}층`);
        expect(kinds).toContain("도시 첫 마천루");
      }
      prev = n;
    }
  });

  it("다른 캠페인을 불러오거나 그냥 시간이 흐르면 사건이 없다", () => {
    const s = newGame();
    expect(diffEvents(s, newGame(727, 2000, "other-campaign"))).toEqual([]);
    expect(diffEvents(s, advance(s))).toEqual([]);
  });
});

import { presentGame } from "../src/game/presentation/GamePresentation";

describe("공사 진행 표시", () => {
  it("복구 인력이 일하는 현장만 crew, 칸 공사는 현재 공사 칸의 진행률을 준다", () => {
    let s = run(newGame(), { type: "negotiate", building: 1 });
    s = run(s, { type: "restore", building: 1 });
    let city = presentGame(s).city;
    expect(city[1].crew).toBe(true);
    expect(city[0].crew).toBe(false);
    expect(city[1].roomBuild).toBeNull();
    // 일할 사람이 없으면 공사가 멈춘 것으로 보인다
    const idle = structuredClone(s);
    idle.people.forEach((p) => (p.role = "guard"));
    expect(presentGame(idle).city[1].crew).toBe(false);
    // 칸 공사: 두 칸을 걸면 지금 하는 첫 칸의 진행률만
    s = operate(s, 1, [null, null]);
    s = run(s, { type: "room", building: 1, room: 0, facility: "farm" });
    s = run(s, { type: "room", building: 1, room: 1, facility: "pump" });
    s = advance(s);
    city = presentGame(s).city;
    expect(city[1].roomBuild).toBe(s.buildings[1].rooms[0].build!.progress);
    expect(city[1].roomBuild).toBeGreaterThan(0);
    expect(city[1].crew).toBe(true);
  });
});

describe("시설별 가동 표시", () => {
  it("일하는 칸의 시설과 지은 주거만 working에 넣는다", () => {
    const s = operate(newGame(), 5, ["farm", "pump"]); // 골목 정비소: 모든 시설 가능
    s.people.forEach((p) => (p.role = "guard"));
    expect(presentGame(s).city[5].working).toEqual([]); // 일할 사람이 없다
    s.people[1].role = "farmer";
    expect(presentGame(s).city[5].working).toEqual(["farm"]);
    s.people[3].role = "engineer";
    expect(presentGame(s).city[5].working.sort()).toEqual(["farm", "pump"]);
    const homes = operate(newGame(), 5, ["housing", null]);
    homes.people.forEach((p) => (p.role = "guard"));
    expect(presentGame(homes).city[5].working).toEqual(["housing"]);
  });
});
