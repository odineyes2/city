// 등장인물 명부와 안드로이드 규칙
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { advance, dispatch, economy, newGame, serialize } from "../src/engine";
import { workerEfficiency } from "../src/economy";
import { decodeSave } from "../src/save";
import { ANDROID, ECONOMY } from "../src/config";
import { ALL_ROSTER, JOBS, ROSTER, pickRoster } from "../src/roster";
import { personFrom } from "../src/origins";
import type { GameState } from "../src/model";

describe("등장인물 명부", () => {
  it("102명, 이름이 겹치지 않고, 직업이 역할을 정하며, 안드로이드 12명·초상화 프롬프트가 있다", () => {
    expect(ALL_ROSTER).toHaveLength(102);
    expect(new Set(ALL_ROSTER.map((e) => e.name)).size).toBe(102);
    expect(new Set(ALL_ROSTER.map((e) => e.id)).size).toBe(102);
    for (const e of ALL_ROSTER) {
      expect(JOBS[e.job].role).toBe(e.role);
      expect(e.prompt).toContain(e.gender === "female" ? "1girl" : "1boy");
      expect(e.prompt.includes("android")).toBe(e.android);
    }
    expect(ALL_ROSTER.filter((e) => e.android)).toHaveLength(12);
    expect(new Set(ALL_ROSTER.map((e) => e.nation)).size).toBeGreaterThan(15);
  });
  it("명부 모든 사람의 초상화 그림 파일이 있다", () => {
    for (const e of ALL_ROSTER) expect(existsSync(`public/portraits/${e.id}.webp`), e.id).toBe(true);
  });
  it("이미 나온 사람(아이디·이름)은 다시 뽑지 않는다", () => {
    const used = ROSTER.slice(0, -1).map((e) => e.id);
    expect(pickRoster({ ids: used }, () => 0)!.id).toBe(ROSTER.at(-1)!.id);
    expect(pickRoster({ ids: ROSTER.map((e) => e.id) }, () => 0)).toBeNull();
  });
});

/** 안드로이드 한 명을 넣은 게임 */
function withAndroid(): GameState {
  const s = newGame(9);
  const e = ROSTER.find((x) => x.android)!;
  s.people.push(personFrom({ ...e }, e.id, { android: true, job: e.job, nation: e.nation }));
  s.resources.food = s.resources.water = 300;
  return s;
}

describe("안드로이드", () => {
  it("먹고 마시지 않고 생활 전력을 쓴다", () => {
    const base = newGame(9), s = withAndroid();
    const a = economy(base), b = economy(s);
    expect(b.demand.food).toBeCloseTo(a.demand.food);
    expect(b.demand.water).toBeCloseTo(a.demand.water);
    expect(b.demand.power).toBeCloseTo(a.demand.power + ANDROID.power);
    expect(ECONOMY.consumption.food + ECONOMY.consumption.water).toBeGreaterThan(ANDROID.power);
  });
  it("전력이 모자라면 방전돼 느려지지만 다치거나 떠나지 않고, 사기는 고정이다", () => {
    let s = withAndroid();
    const id = s.people.at(-1)!.id;
    s.resources.power = 0;
    for (const b of s.buildings) b.rooms = b.rooms.map((r) => (r.facility === "generator" ? { ...r, facility: null } : r));
    s.priorities.power = 0;
    s.people.forEach((p) => p.role !== "engineer" || (p.role = "farmer"));
    s = advance(s, 8);
    const android = s.people.find((p) => p.id === id)!;
    expect(android.alive).toBe(true);
    expect(android.hunger).toBeGreaterThan(0);
    expect(android.thirst).toBe(0);
    expect(android.health).toBe(100);
    expect(android.morale).toBe(ANDROID.morale);
    expect(workerEfficiency(android)).toBeLessThan(1);
  });
  it("부상은 자재로만 수리하고, 자재가 없으면 낫지 않는다", () => {
    const s = withAndroid();
    const id = s.people.at(-1)!.id;
    s.people.at(-1)!.injury = 20;
    s.resources.materials = 50;
    const fixed = advance(s, 3);
    expect(fixed.people.find((p) => p.id === id)!.injury).toBe(20 - 3 * ANDROID.repairRate);
    const broke = structuredClone(s);
    broke.resources.materials = 0;
    broke.policy = "balanced";
    const still = advance(broke, 1);
    // 그 시간에 생산된 자재가 있으면 그만큼은 쓸 수 있으니, 부상이 늘지는 않고 많아야 한 번만 준다
    expect(still.people.find((p) => p.id === id)!.injury).toBeGreaterThanOrEqual(20 - ANDROID.repairRate);
  });
  it("합류할 때 식량·식수가 들지 않고, 저장 왕복에 안드로이드·직업·나라가 남는다", () => {
    let s = newGame(9);
    const e = ROSTER.find((x) => x.android)!;
    s.people = s.people.slice(0, 5);
    s.leader = s.people[0].id;
    s.successor = s.people[1].id;
    s.visitors.push({ id: e.id, name: e.name, gender: e.gender, role: e.role, trait: e.trait, background: null, skill: e.skill,
      construction: 0, story: e.story, arrived: 0, leaves: 12, look: e.look, job: e.job, nation: e.nation, android: true });
    const food = s.resources.food;
    s = dispatch(s, { type: "visitor", visitor: e.id, accept: true }).state;
    expect(s.resources.food).toBe(food);
    const back = decodeSave(serialize(s, 1000)).people.find((p) => p.id === e.id)!;
    expect(back).toMatchObject({ android: true, job: e.job, nation: "안드로이드", look: e.look });
  });
});
