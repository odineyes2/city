// 시공 숙련: 첫 층 해금은 숙련 없이, 그다음 층부터는 숙련을 갖춘 현장 책임자가 필요하다.
import { describe, expect, it } from "vitest";
import { actionInfo, deserialize, dispatch, newGame, serialize } from "../src/engine";
import { fillRooms } from "../src/buildings";
import { GROWTH } from "../src/config";
import {
  addConstruction,
  constructionLevel,
  expandRequirement,
} from "../src/construction";
import { findJob, jobRate } from "../src/jobs";
import type { GameState } from "../src/model";
import { finishWork, operate, run } from "./rooms-helpers";

function setup(level = 1) {
  const s = newGame();
  s.people.forEach((p) => (p.construction = 0));
  s.resources.materials = 400;
  s.buildings[0].level = level;
  fillRooms(s.buildings[0]);
  return s;
}
const peopleIds = (s: GameState, n: number) => s.people.slice(0, n).map((p) => p.id);

describe("시공 숙련", () => {
  it("요구치: 첫 층 0, 그 뒤로 단계마다 1씩, 5단계 위는 마천루·메가빌딩 구간에서만 오른다", () => {
    expect([2, 3, 4, 5, 6, 8, 9, 14].map(expandRequirement)).toEqual([0, 1, 2, 3, 4, 4, 5, 5]);
    expect(expandRequirement(GROWTH.skyscraperLevel)).toBe(4);
  });

  it("암반 굴착은 시공 숙련 1 이상인 주민만 참여하고, 자동 선택도 그런 주민만 고른다", () => {
    const s = setup(1);
    expect(dispatch(s, { type: "expand", building: 0 }).error).toMatch(
      /암반 굴착은 시공 숙련 1 이상인 주민만/,
    );
    s.people[5].construction = 1;
    expect(
      dispatch(s, { type: "expand", building: 0, crew: [s.people[5].id, s.people[0].id] }).error,
    ).toMatch(/암반 굴착은 시공 숙련 1 이상인 주민만/);
    const next = run(s, { type: "expand", building: 0 });
    expect(next.buildings[0].project?.crew).toEqual([s.people[5].id]);
    // 진행 중 인원 조정도 같은 조건
    expect(
      dispatch(next, { type: "crew", building: 0, people: [s.people[0].id] }).error,
    ).toMatch(/암반 굴착은 시공 숙련 1 이상인 주민만/);
    // 일반 건물 증축에는 이 조건이 없다
    operate(s, 1, ["farm", "farm"]);
    expect(
      dispatch(s, { type: "expand", building: 1, crew: [s.people[0].id] }).error,
    ).toBeUndefined();
  });

  it("쉘터 지하 1층 굴착은 책임자 없이 되고, 지하 2층부터는 책임자가 필요하다", () => {
    const first = setup(1);
    first.people[0].construction = 1;
    expect(dispatch(first, { type: "expand", building: 0 }).error).toBeUndefined();
    const s = setup(2);
    expect(dispatch(s, { type: "expand", building: 0 }).error).toMatch(
      /지하 2층 굴착에는 시공 숙련 1 이상인 현장 책임자/,
    );
    expect(actionInfo(s, { type: "expand", building: 0 }).allowed).toBe(false);
    s.people[5].construction = 1.2;
    // 책임자 없는 인원을 직접 고르면 거절
    expect(
      dispatch(s, { type: "expand", building: 0, crew: peopleIds(s, 2) }).error,
    ).toMatch(/시공 숙련 1 이상인 주민/);
    // 자동 선택은 책임자를 넣는다
    const next = run(s, { type: "expand", building: 0 });
    expect(next.buildings[0].project?.foreman).toBe(1);
    expect(next.buildings[0].project?.crew).toContain(s.people[5].id);
    expect(actionInfo(s, { type: "expand", building: 0 }).cost).toMatch(/시공 1 책임자 필요/);
  });

  it("일반 건물도 3단계 증축부터 책임자가 필요하다", () => {
    const s = setup();
    operate(s, 1, ["farm", "farm"]);
    expect(dispatch(s, { type: "expand", building: 1 }).error).toBeUndefined();
    s.buildings[1].level = 2;
    fillRooms(s.buildings[1]);
    expect(dispatch(s, { type: "expand", building: 1 }).error).toMatch(
      /3단계 증축에는 시공 숙련 1/,
    );
  });

  it("책임자가 빠지면 공사가 멈추고, 책임자를 빼는 인원 조정은 거절한다", () => {
    // 지하 3층(책임자 시공 2). 굴착 인원은 모두 시공 1 이상이어야 한다.
    const s = setup(3);
    s.people[5].construction = 2;
    s.people[0].construction = 1;
    const ids = [s.people[5].id, s.people[0].id];
    let g = run(s, { type: "expand", building: 0, crew: ids });
    expect(
      dispatch(g, { type: "crew", building: 0, people: [s.people[0].id] }).error,
    ).toMatch(/현장 책임자/);
    // 0명(멈춤)으로 바꾸는 것은 된다
    expect(dispatch(g, { type: "crew", building: 0, people: [] }).error).toBeUndefined();
    g = structuredClone(g);
    g.clock.speed = 1;
    const ref = findJob(g, 0)!;
    expect(jobRate(g, ref.job)).toBeGreaterThan(0);
    g.people[5].alive = false;
    g.people[5].health = 0;
    expect(jobRate(g, findJob(g, 0)!.job)).toBe(0);
  });

  it("공사를 마치면 인원이 경험을 얻고, 기술자가 더 빨리 늘며 숙련이 오르면 기록한다", () => {
    // 숙련 없는 주민도 참여하는 일반 건물 첫 증축으로 본다(쉘터 굴착은 시공 숙련자만).
    let s = operate(setup(1), 1, ["farm", "farm"]);
    const engineer = s.people.find((p) => p.role === "engineer")!,
      farmer = s.people.find((p) => p.role === "farmer" && !p.trait)!;
    s = run(s, { type: "expand", building: 1, crew: [engineer.id, farmer.id] });
    s = finishWork(s);
    const e = s.people.find((p) => p.id === engineer.id)!,
      f = s.people.find((p) => p.id === farmer.id)!;
    expect(f.construction).toBeCloseTo(0.6, 5); // 0.4 + 0.1×2단계
    expect(e.construction).toBeCloseTo(0.9, 5); // 기술자 ×1.5
    const p = { construction: 0.9, role: "engineer" as const, trait: null };
    expect(addConstruction(p, "room")).toBe(1);
    expect(constructionLevel(p)).toBe(1);
    // 숙련이 높을수록 천천히 는다
    const before = p.construction;
    addConstruction(p, "room");
    expect(p.construction - before).toBeCloseTo(0.25, 5); // 0.25×1.5 / 1.5
  });

  it("숙련이 오르면 기록하고, 시공 숙련 이전 저장은 기술자 0.5 · 그 밖 0으로 불러온다", () => {
    let s = operate(setup(1), 1, ["farm", "farm"]);
    const engineer = s.people.find((p) => p.role === "engineer")!;
    engineer.construction = 0.5;
    s = run(s, { type: "expand", building: 1, crew: [engineer.id] });
    s = finishWork(s);
    expect(s.logs.some((l) => l.text.includes(`${engineer.name} 시공 숙련 1 달성`))).toBe(true);

    const old = JSON.parse(serialize(newGame()));
    old.people.forEach((p: { construction?: number }) => delete p.construction);
    const loaded = deserialize(JSON.stringify(old), Date.now(), { offline: false });
    expect(loaded.people.map((p) => p.construction)).toEqual(
      loaded.people.map((p) => (p.role === "engineer" ? 0.5 : 0)),
    );
  });
});
