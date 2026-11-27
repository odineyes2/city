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
    for (let h = 0; h < 200 && !s.visitor; h++) s = advance(s);
    expect(s.visitor).toBeTruthy();
    return s;
  };

  it("12시간 주기로 찾아와 머물고, 답하지 않으면 떠난다", () => {
    const s = withVisitor();
    expect(s.hour % VISIT.every).toBe(0);
    expect(s.visitor!.leaves).toBe(s.hour + VISIT.stay);
    const gone = advance(s, VISIT.stay);
    expect(gone.visitor?.id).not.toBe(s.visitor!.id);
    expect(gone.logs.some((l) => l.text.includes("답을 기다리다 떠났습니다"))).toBe(true);
  });

  it("받아들이면 식량·식수를 쓰고 합류, 돌려보내면 사라진다, 자리가 없으면 받을 수 없다", () => {
    const s = withVisitor();
    const joined = run(s, { type: "visitor", accept: true });
    expect(living(joined)).toHaveLength(living(s).length + 1);
    expect(joined.resources.food).toBe(s.resources.food - 5);
    expect(joined.visitor).toBeNull();
    const refused = run(s, { type: "visitor", accept: false });
    expect(living(refused)).toHaveLength(living(s).length);
    expect(refused.visitor).toBeNull();
    const full = structuredClone(s);
    full.buildings[3].rooms = full.buildings[3].rooms.map(() => ({ facility: null, build: null }));
    expect(living(full).length).toBeGreaterThanOrEqual(capacity(full));
    expect(dispatch(full, { type: "visitor", accept: true }).error).toMatch(/수용 인원/);
  });

  it("부재 중에는 오지 않고, 저장·불러오기에서 방문자·지정이 유지된다", () => {
    let s = operate(newGame(), 3, ["housing", "housing"]);
    s.resources.food = s.resources.water = 150;
    expect(advance(s, 60, true).visitor).toBeNull();
    s = withVisitor();
    s = run(s, { type: "home", person: "p0", target: { building: 3, room: 0 } });
    const loaded = deserialize(serialize(s), s.lastSavedAt, { offline: false });
    expect(loaded.visitor).toEqual(s.visitor);
    expect(loaded.people[0].home).toEqual({ building: 3, room: 0 });
  });
});

describe("수용 인원", () => {
  it("사람 수라 내림한 정수다(주거 칸 하나 2.5명 → 12)", () => {
    expect(capacity(operate(newGame(), 1, ["housing", null]))).toBe(12);
  });
});
