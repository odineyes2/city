import { describe, expect, it } from "vitest";
import { advance, capacity, deserialize, dispatch, economy, living, newGame, serialize } from "../src/engine";
import { ROLE_MISMATCH, VISIT } from "../src/config";
import type { GameState } from "../src/model";
import { operate, run } from "./rooms-helpers";

const farmRoom = (s: GameState) => economy(s).facilities[1].rooms.find((r) => r.room === 0)!;

describe("작업장 지정", () => {
  it("지정한 주민이 그 칸에 먼저 들어가고, 역할이 다르면 생산이 줄어든다", () => {
    const s = operate(newGame(), 1, ["farm", null]);
    const auto = farmRoom(s);
    expect(s.people.find((p) => p.id === auto.worker)!.role).toBe("farmer");
    const guard = s.people.find((p) => p.role === "guard")!;
    const pinned = run(s, { type: "workplace", person: guard.id, target: { building: 1, room: 0 } });
    const room = farmRoom(pinned);
    expect(room.worker).toBe(guard.id);
    expect(economy(pinned).jobs[guard.id]).toContain("(지정)");
    // 역할이 맞는 농부를 같은 숙련으로 지정했을 때보다 ROLE_MISMATCH만큼 적다
    const farmer = structuredClone(pinned);
    farmer.people.find((p) => p.id === guard.id)!.role = "farmer";
    expect(room.output.food).toBeCloseTo(farmRoom(farmer).output.food * ROLE_MISMATCH);
  });

  it("한 칸에는 한 명: 새로 지정하면 먼저 지정한 사람은 자동으로 돌아간다", () => {
    let s = operate(newGame(), 1, ["farm", null]);
    s = run(s, { type: "workplace", person: "p0", target: { building: 1, room: 0 } });
    s = run(s, { type: "workplace", person: "p7", target: { building: 1, room: 0 } });
    expect(s.people.find((p) => p.id === "p0")!.workplace).toBeNull();
    expect(farmRoom(s).worker).toBe("p7");
    s = run(s, { type: "workplace", person: "p7", target: null });
    expect(s.people.find((p) => p.id === "p7")!.workplace).toBeNull();
  });

  it("주거 칸·빈 칸·남의 건물은 작업장이 될 수 없고, 칸이 바뀌면 지정은 무시된다", () => {
    let s = operate(newGame(), 1, ["farm", "housing"]);
    const bad = (room: number, building = 1) =>
      dispatch(s, { type: "workplace", person: "p0", target: { building, room } }).error;
    expect(bad(1)).toMatch(/생산 칸/);
    expect(bad(0, 2)).toMatch(/생산 칸/);
    s = run(s, { type: "workplace", person: "p0", target: { building: 1, room: 0 } });
    s = run(s, { type: "room", building: 1, room: 0, facility: "pump" }); // 재개발 중
    expect(economy(s).assignments.p0?.room).not.toBe(0);
  });
});

describe("생활실 배정", () => {
  it("주거 칸 정원까지만 배정되고, 자기 생활실이 있으면 사기가 더 회복된다", () => {
    let s = operate(newGame(), 1, ["housing", "farm"]); // 식료품점: 칸 정원 2
    s = run(s, { type: "home", person: "p0", target: { building: 1, room: 0 } });
    s = run(s, { type: "home", person: "p1", target: { building: 1, room: 0 } });
    expect(dispatch(s, { type: "home", person: "p2", target: { building: 1, room: 0 } }).error).toMatch(/정원\(2명\)/);
    expect(dispatch(s, { type: "home", person: "p2", target: { building: 1, room: 1 } }).error).toMatch(/주거 칸/);
    s.people.forEach((p) => (p.morale = 50));
    const later = advance(s, 4);
    const withHome = later.people.find((p) => p.id === "p0")!.morale,
      without = later.people.find((p) => p.id === "p2")!.morale;
    expect(withHome).toBeGreaterThan(without);
    // 쉘터로 돌아가기
    s = run(s, { type: "home", person: "p0", target: null });
    expect(s.people.find((p) => p.id === "p0")!.home).toBeNull();
  });
});

describe("찾아오는 방문자", () => {
  const withVisitor = () => {
    let s = operate(newGame(), 3, ["housing", "housing"]);
    s.resources.food = s.resources.water = 150;
    for (let h = 0; h < 200 && !s.visitors.length; h++) s = advance(s);
    expect(s.visitors).toHaveLength(1);
    return s;
  };

  it("12시간 주기로 찾아와 줄을 서고, 답하지 않으면 시간이 지나 자연히 돌려보낸다", () => {
    const s = withVisitor(),
      v = s.visitors[0];
    expect(s.hour % VISIT.every).toBe(0);
    expect(v.leaves).toBe(s.hour + VISIT.stay);
    const gone = advance(s, VISIT.stay);
    expect(gone.visitors.some((x) => x.id === v.id)).toBe(false);
    expect(gone.logs.some((l) => l.text.includes(`답이 없어 ${v.name}을(를) 돌려보냈습니다`))).toBe(true);
  });

  it("대기열은 최대 VISIT.maxQueue명이고 이름이 겹치지 않는다", () => {
    let s = operate(newGame(), 3, ["housing", "housing"]);
    s.resources.food = s.resources.water = 150;
    let most = 0;
    for (let h = 0; h < 600; h++) {
      s = advance(s);
      // 떠나지 않게 매시간 머무를 시간을 늘린다
      s.visitors.forEach((v) => (v.leaves = s.hour + VISIT.stay));
      most = Math.max(most, s.visitors.length);
    }
    expect(most).toBe(VISIT.maxQueue);
    expect(new Set(s.visitors.map((v) => v.name)).size).toBe(s.visitors.length);
  });

  it("받아들이면 식량·식수를 쓰고 합류, 돌려보내면 사라진다, 자리가 없으면 받을 수 없다", () => {
    const s = withVisitor(),
      id = s.visitors[0].id;
    const joined = run(s, { type: "visitor", visitor: id, accept: true });
    expect(living(joined)).toHaveLength(living(s).length + 1);
    expect(joined.resources.food).toBe(s.resources.food - 5);
    expect(joined.visitors).toEqual([]);
    const refused = run(s, { type: "visitor", visitor: id, accept: false });
    expect(living(refused)).toHaveLength(living(s).length);
    expect(refused.visitors).toEqual([]);
    expect(dispatch(s, { type: "visitor", visitor: "nobody", accept: true }).error).toMatch(/방문자가 없습니다/);
    let full = structuredClone(s);
    const visitor = full.visitors[0];
    full.buildings[3].rooms = full.buildings[3].rooms.map(() => ({ facility: null, build: null }));
    expect(capacity(full) - living(full).length).toBe(2);
    full = run(full, { type: "visitor", visitor: id, accept: true });
    full.visitors.push({ ...visitor, id: "extra-visitor" });
    full = run(full, { type: "visitor", visitor: "extra-visitor", accept: true });
    expect(living(full)).toHaveLength(capacity(full));
    full.visitors.push({ ...visitor, id: "next-visitor" });
    expect(dispatch(full, { type: "visitor", visitor: "next-visitor", accept: true }).error).toMatch(/수용 인원/);
  });

  it("부재 중에는 오지 않고, 저장·불러오기에서 대기열·지정이 유지되며, 한 명짜리 옛 저장도 옮긴다", () => {
    let s = operate(newGame(), 3, ["housing", "housing"]);
    s.resources.food = s.resources.water = 150;
    expect(advance(s, 60, true).visitors).toEqual([]);
    s = withVisitor();
    s = run(s, { type: "home", person: "p0", target: { building: 3, room: 0 } });
    const loaded = deserialize(serialize(s), s.lastSavedAt, { offline: false });
    expect(loaded.visitors).toEqual(s.visitors);
    expect(loaded.people[0].home).toEqual({ building: 3, room: 0 });
    const raw = JSON.parse(serialize(s));
    raw.visitor = raw.visitors[0];
    delete raw.visitors;
    const old = deserialize(JSON.stringify(raw), s.lastSavedAt, { offline: false });
    expect(old.visitors).toEqual(s.visitors);
    expect("visitor" in old).toBe(false);
  });
});

describe("수용 인원", () => {
  it("사람 수라 내림한 정수다(기본 10 + 확보 2 + 주거 칸 2.5 → 14)", () => {
    expect(capacity(operate(newGame(), 1, ["housing", null]))).toBe(14);
  });
});
