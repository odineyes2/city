import { describe, expect, it } from "vitest";
import {
  advance,
  capacity,
  combatPower,
  deserialize,
  dispatch,
  economy,
  HOUR_MS,
  living,
  newGame,
  operating,
  party,
  requiredRelation,
  serialize,
  titleRequirements,
} from "../src/engine";
import type { Command, GameState, Role } from "../src/model";
import { develop, operate, finishWork } from "./rooms-helpers";
import { ECONOMY, TIME } from "../src/config";
import { needDamage, rationOut } from "../src/needs";

function run(s: GameState, command: Command) {
  const result = dispatch(s, command);
  expect(result.error).toBeUndefined();
  return result.state;
}

describe("정착지 시뮬레이션", () => {
  it("10명의 주민과 쉘터로 시작하고 중복 작업 없이 생산·소비한다", () => {
    const s = newGame();
    const f = economy(s);
    expect(living(s)).toHaveLength(10);
    expect(operating(s)).toHaveLength(1);
    expect(Object.keys(f.jobs)).toHaveLength(10);
    const next = advance(s);
    expect(next.resources.food).toBeCloseTo(s.resources.food + f.delta.food);
    expect(next.resources.water).toBeCloseTo(s.resources.water + f.delta.water);
    expect(next.resources.materials).toBeCloseTo(
      s.resources.materials + f.delta.materials,
    );
    expect(next.people.every((p) => p.task !== "대기")).toBe(true);
    expect(s.hour).toBe(0);
  });
  it("인접 제약과 자원 부족을 검사하고 실패 시 상태를 보존한다", () => {
    const s = newGame();
    expect(dispatch(s, { type: "explore", building: 19 }).error).toBeDefined();
    expect(dispatch(s, { type: "restore", building: 1 }).error).toBeDefined();
    s.resources.food = 0;
    const result = dispatch(s, { type: "secure", building: 1 });
    expect(result.error).toBeDefined();
    expect(result.state).toBe(s);
  });
  it("탐색·협상·복구·이주·귀족 교섭으로 새 게임부터 남작이 된다", () => {
    let s = newGame();
    for (const [id, facility] of [
      // 수경 농장은 정수 시설이 있어야 지을 수 있다.
      [5, "pump"],
      [1, "farm"],
      [6, "housing"],
    ] as const) {
      if (s.buildings[id].status === "unknown")
        s = run(s, { type: "explore", building: id });
      for (let i = 0; i < 10 && s.buildings[id].status === "discovered"; i++)
        s = run(s, { type: "negotiate", building: id });
      s = run(s, { type: "restore", building: id });
      expect(economy(s).builders.length).toBe(2);
      // 공사는 실제 시간으로 끝나고, 그동안 흐른 게임 시간만큼 자원이 쌓인다.
      s = advance(finishWork(s), 5);
      for (let h = 0; h < 72 && s.resources.materials < 30; h++) s = advance(s);
      expect(s.buildings[id].status).toBe("operating");
      // 수리하면 원래 주민이 돌리던 낡은 시설 칸은 남고 나머지 칸이 열린다
      const old = s.buildings[id].oldFacility;
      expect(s.buildings[id].rooms.map((r) => r.facility)).toEqual([old, null]);
      s = develop(s, id, facility);
      expect(s.buildings[id].rooms.map((r) => r.facility)).toEqual([old, facility]);
    }
    // 찾아오는 방문자를 자리가 있을 때마다 받아들인다(자동 이주는 없다).
    // 주거 건물의 첫 칸은 낡은 시설이라 주거 칸은 1개(수용 12명)
    expect(capacity(s)).toBe(12);
    for (let h = 0; h < 120 && living(s).length < 12; h++) {
      s = advance(s);
      if (s.visitors.length && living(s).length < capacity(s))
        s = run(s, { type: "visitor", visitor: s.visitors[0].id, accept: true });
    }
    expect(living(s)).toHaveLength(12);
    expect(titleRequirements(s).every((r) => r.current >= r.target)).toBe(true);
    expect(s.title).toBe("commoner");
    expect(
      dispatch(s, {
        type: "claim",
        faction: "bridge",
        allegiance: false,
        tax: false,
        military: false,
      }).error,
    ).toBeDefined();
    // Build a relationship through actual diplomatic actions, keeping independence.
    for (let i = 0; i < 4; i++) {
      if (s.resources.food < 15) s = advance(s, 8);
      s = run(s, { type: "gift", faction: "bridge" });
    }
    s = run(s, {
      type: "claim",
      faction: "bridge",
      allegiance: false,
      tax: false,
      military: false,
    });
    expect(s.title).toBe("baron");
    expect(s.contract).toEqual({
      patron: "bridge",
      allegiance: false,
      tax: false,
      military: false,
    });
    expect(advance(s).hour).toBe(s.hour + 1);
  });
  it("복구 작업은 배정한 인원만 차지하고 여러 현장을 동시에 진행한다", () => {
    let s = newGame();
    // 평화 협상은 주사위 판정이라 결렬되면 다시 시도한다.
    for (const id of [1, 5])
      for (let i = 0; i < 10 && s.buildings[id].status === "discovered"; i++)
        s = run(s, { type: "negotiate", building: id });
    const before = economy(s);
    s = run(s, { type: "restore", building: 1 });
    s = run(s, { type: "restore", building: 5 });
    const during = economy(s);
    expect(during.builders).toHaveLength(4);
    expect(during.delta.food + during.delta.water).toBeLessThan(
      before.delta.food + before.delta.water,
    );
    const partial = finishWork(s, 20_000);
    expect(partial.buildings[1].progress).toBeGreaterThan(0);
    expect(partial.buildings[5].progress).toBeGreaterThan(0);
    expect(partial.buildings[1].status).toBe("restoring");
    s = finishWork(s);
    expect(s.buildings[1].status).toBe("operating");
    expect(s.buildings[5].status).toBe("operating");
  });
  it("부족은 욕구·사기·건강에 영향을 주고 발전 부족은 시설을 감산한다", () => {
    const s = newGame();
    s.resources.food = 0;
    s.resources.water = 0;
    s.people.forEach((p) => (p.role = "guard"));
    const next = advance(s, 12);
    expect(next.people[0].morale).toBeLessThan(s.people[0].morale);
    expect(next.people[0].health).toBeLessThan(100);
    expect(next.people[0].hunger).toBeGreaterThan(0);
    const powered = operate(newGame(), 1, ["farm", "farm"]);
    const full = economy(powered).delta.food;
    powered.resources.power = 0;
    powered.people
      .filter((p) => p.role === "engineer")
      .forEach((p) => (p.role = "guard"));
    expect(economy(powered).delta.food).toBeLessThan(full);
  });
});

describe("전투와 지도자", () => {
  it("같은 시드의 전투는 재현 가능하고 부상과 영토에 반영된다", () => {
    const s = newGame(131);
    const a = run(s, { type: "secure", building: 1 });
    const b = run(s, { type: "secure", building: 1 });
    expect(a).toEqual(b);
    expect(a.battles[0].won).toBe(true);
    expect(a.buildings[1].owner).toBe("player");
    expect(a.people.some((p) => p.injury > 0)).toBe(true);
    expect(party(s).some((p) => p.id === s.leader)).toBe(false);
    expect(s.buildings[1].owner).toBeNull();
  });
  it("장비·경비·사기·지형은 전투 결과와 세력 관계를 바꾼다", () => {
    let s = newGame();
    const old = combatPower(s);
    s = run(s, { type: "equipment" });
    expect(combatPower(s)).toBeGreaterThan(old);
    s.people.forEach((p) => (p.morale = 20));
    expect(combatPower(s)).toBeLessThan(old);
    s.buildings[1].owner = "iron";
    const relation = s.factions[2].relation;
    const result = run(s, { type: "secure", building: 1 });
    expect(result.factions[2].relation).toBe(relation - 20);
    expect(result.battles[0].defense).toBe(27);
  });
  it("지도자가 전사하면 시간을 멈추고 후계자로 상태를 이어간다", () => {
    let s = newGame();
    s.buildings[1].danger = 500;
    s = run(s, { type: "expeditionLeader", value: true });
    expect(party(s).some((p) => p.id === s.leader)).toBe(true);
    s = run(s, { type: "secure", building: 1 });
    expect(s.people.find((p) => p.id === s.leader)?.alive).toBe(false);
    expect(s.pendingSuccession).toBe(true);
    expect(advance(s, 5).hour).toBe(s.hour);
    expect(
      dispatch(s, { type: "policy", policy: "ration" }).error,
    ).toBeDefined();
    const continued = run(s, { type: "succeed" });
    expect(continued.leader).toBe("p1");
    expect(continued.pendingSuccession).toBe(false);
    expect(advance(continued).hour).toBe(continued.hour + 1);
    const ended = run(s, { type: "end" });
    expect(ended.ended).toBe(true);
    expect(advance(ended, 5).hour).toBe(ended.hour);
  });
  it("전사한 지도자의 사망 원인·장소와 재임 업적을 남기고, 계승 때 후계자를 고른다", () => {
    let s = newGame();
    s.buildings[1].danger = 500;
    s = run(s, { type: "expeditionLeader", value: true });
    s = run(s, { type: "secure", building: 1 });
    const dead = s.people.find((p) => p.id === s.leader)!;
    expect(dead.death).toMatchObject({ cause: "battle", place: s.buildings[1].name });
    expect(s.reign.battlesLost).toBe(1);
    expect(s.reign.lost).toBeGreaterThanOrEqual(1);
    const pick = living(s).find((p) => p.id !== s.successor)!;
    const next = run(s, { type: "succeed", person: pick.id });
    expect(next.leader).toBe(pick.id);
    expect(next.reign).toMatchObject({ since: next.hour, battlesLost: 0, lost: 0 });
    expect(dispatch(s, { type: "succeed", person: dead.id }).error).toBeDefined();
    // 저장했다 불러와도 기록이 남는다
    const back = deserialize(serialize(s, 1000), 1000);
    expect(back.people.find((p) => p.id === dead.id)?.death?.cause).toBe("battle");
  });
  it("갈증으로 지도자가 위독해지면 시간을 멈추고, 전원 사망이면 계승 없이 전멸로 끝난다", () => {
    let s = newGame();
    s.clock.speed = 1;
    s.resources.water = 0;
    s.people.forEach((p) => {
      p.thirst = 100;
      p.health = 42;
    });
    // 정수 칸을 없애고 쉘터 기본 정수도 멈춰 식수가 전혀 들어오지 않게 한다
    s.buildings.forEach((b) => b.rooms.forEach((r) => r.facility === "pump" && (r.facility = null)));
    const base = ECONOMY.baseProduction.water;
    ECONOMY.baseProduction.water = 0;
    try {
    s = advance(s, 1);
    expect(s.crisis).toMatchObject({ person: s.leader, cause: "thirst" });
    expect(s.clock.speed).toBe(0);
    expect(advance(s, 5).hour).toBe(s.hour);
    s = run(s, { type: "ack" });
    expect(s.crisis).toBeNull();
    // 사람마다 쓰러지는 시각이 달라 중간에 지도자가 먼저 죽으면 계승하며 끝까지 본다
    for (let i = 0; i < 60 && !s.ended; i++) {
      s = advance(s, 1);
      if (s.pendingSuccession) s = run(s, { type: "succeed" });
    }
    expect(living(s)).toHaveLength(0);
    expect(s.ended).toBe(true);
    expect(s.pendingSuccession).toBe(false);
    expect(s.people.every((p) => p.departed || p.death?.cause === "thirst")).toBe(true);
    } finally {
      ECONOMY.baseProduction.water = base;
    }
  });
});

describe("굶주림·갈증의 개인차", () => {
  const dry = (s: GameState) =>
    s.buildings.forEach((b) => b.rooms.forEach((r) => r.facility === "pump" && (r.facility = null)));
  it("식수가 전혀 없으면 같은 체력이어도 사람마다 다른 시각에 쓰러진다", () => {
    let s = newGame();
    s.clock.speed = 1;
    s.resources.water = 0;
    dry(s);
    const base = ECONOMY.baseProduction.water;
    ECONOMY.baseProduction.water = 0;
    try {
      for (let i = 0; i < 80 && living(s).length; i++) {
        s = advance(s, 1);
        if (s.crisis) s = run(s, { type: "ack" });
        if (s.pendingSuccession) s = run(s, { type: "succeed" });
      }
    } finally {
      ECONOMY.baseProduction.water = base;
    }
    const hours = s.people.map((p) => p.death?.hour).filter((h): h is number => h !== undefined);
    // 사기가 바닥나 떠난 주민을 빼면 모두 갈증으로 쓰러진다
    expect(hours.length + s.people.filter((p) => p.departed).length).toBe(s.people.length);
    expect(new Set(hours).size).toBeGreaterThan(3);
    // 갈증은 대략 하루 반 안팎
    expect(Math.min(...hours)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...hours)).toBeLessThanOrEqual(60);
  });
  it("모자란 식수는 가장 목마른 사람부터 온전히, 절약 배급이면 모두 같은 비율로 나눈다", () => {
    const s = newGame();
    const alive = living(s);
    alive.forEach((p, i) => (p.thirst = i * 5));
    const half = (alive.length * ECONOMY.consumption.water) / 2;
    const fed = rationOut(s, alive, { food: 999, water: half });
    const thirstiest = alive[alive.length - 1].id,
      calmest = alive[0].id;
    expect(fed[thirstiest].water).toBe(1);
    expect(fed[calmest].water).toBe(0);
    s.policy = "ration";
    const equal = rationOut(s, alive, { food: 999, water: half });
    expect(alive.every((p) => Math.abs(equal[p.id].water - 0.5) < 1e-9)).toBe(true);
  });
  it("사기가 바닥난 채 목마른 주민은 식수를 챙겨 떠나고, 지도자는 떠나지 않는다", () => {
    let s = newGame();
    s.clock.speed = 1;
    s.resources.water = 0;
    s.people.forEach((p) => {
      p.morale = 0;
      p.thirst = 50;
    });
    dry(s);
    const base = ECONOMY.baseProduction.water;
    ECONOMY.baseProduction.water = 0;
    try {
      // 떠나는 사람이 나올 때까지 진행
      for (let i = 0; i < 40 && !s.people.some((p) => p.departed); i++) {
        s = advance(s, 1);
        if (s.crisis) s = run(s, { type: "ack" });
      }
    } finally {
      ECONOMY.baseProduction.water = base;
    }
    const gone = s.people.filter((p) => p.departed);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.every((p) => !p.alive && !p.death && p.id !== s.leader)).toBe(true);
    expect(s.reign.departed).toBe(gone.length);
    expect(s.logs.some((l) => l.text.includes("공동체를 떠났습니다"))).toBe(true);
    // 저장했다 불러와도 그대로
    const back = deserialize(serialize(s, 1000), 1000);
    expect(back.people.filter((p) => p.departed)).toHaveLength(gone.length);
  });
  it("굶주림은 갈증보다 훨씬 느리게, 튼튼한 사람과 다친 사람은 다르게 체력을 잃는다", () => {
    const s = newGame();
    const p = { ...living(s)[0], health: 100, injury: 0, trait: null, hunger: 100, thirst: 0 };
    const hunger = needDamage(s, p),
      thirst = needDamage(s, { ...p, hunger: 0, thirst: 100 });
    expect(thirst).toBeGreaterThan(hunger * 3);
    expect(needDamage(s, { ...p, trait: "tough" })).toBeLessThan(hunger);
    expect(needDamage(s, { ...p, injury: 60 })).toBeGreaterThan(hunger);
    expect(needDamage(s, { ...p, hunger: 0 })).toBe(0);
  });
});

describe("외교와 저장", () => {
  it("NPC 영토를 협상하면 소유권과 관계가 함께 변한다", () => {
    const s = newGame();
    s.buildings[1].owner = "tower";
    expect(dispatch(s, { type: "negotiate", building: 1 }).error).toBeDefined();
    s.factions[1].relation = 25;
    const next = run(s, { type: "negotiate", building: 1 });
    // 주사위 판정: 성공하면 양도·관계 +5, 결렬되면 보급 절반·관계 -3
    const won = next.lastCheck!.won;
    expect(next.buildings[1].owner).toBe(won ? "player" : "tower");
    expect(next.factions[1].relation).toBe(won ? 30 : 22);
    expect(next.resources.food).toBe(s.resources.food - (won ? 30 : 15));
  });
  it("작위와 봉신 계약을 구별하고 의무는 정기적으로 정산한다", () => {
    expect(requiredRelation(false, false, false)).toBe(65);
    expect(requiredRelation(true, true, true)).toBe(30);
    const s = newGame();
    s.hour = 23;
    s.title = "baron";
    s.contract = {
      patron: "bridge",
      allegiance: false,
      tax: true,
      military: true,
    };
    const delta = economy(s).delta.food;
    const next = advance(s);
    expect(next.resources.food).toBeCloseTo(s.resources.food + delta - 8);
    const offline = advance(s, 1, true);
    expect(offline.resources.food).toBeCloseTo(s.resources.food + delta);
  });
  it("영토 인정은 건물별로 저장되며 같은 영토의 반복 인정은 차단한다", () => {
    let s = run(newGame(), { type: "recognition", faction: "bridge" });
    expect(s.factions[0].recognized).toEqual([0]);
    expect(s.factions[0].relation).toBe(33);
    expect(
      dispatch(s, { type: "recognition", faction: "bridge" }).error,
    ).toBeDefined();
    s = run(s, { type: "negotiate", building: 1 });
    s = run(s, { type: "recognition", faction: "bridge" });
    expect(s.factions[0].recognized).toEqual([0, 1]);
    expect(deserialize(serialize(s)).factions[0].recognized).toEqual([0, 1]);
  });
  it("저장 왕복으로 상태를 보존하고 부재 진행을 12시간으로 제한한다", () => {
    const s = newGame();
    s.clock.speed = 1;
    const now = 100000;
    const raw = serialize(s, now);
    const same = deserialize(raw, now);
    expect(same).toEqual({ ...s, lastSavedAt: now });
    const later = deserialize(raw, now + TIME.offlineHourMs * 1000);
    expect(later.hour).toBe(12);
    expect(later.offlineSummary).toContain("12시간");
    expect(deserialize(raw, now - 1000).hour).toBe(0);
  });
  it("오프라인에는 치명적 결핍에서도 사망을 방지하고 계승은 보류한다", () => {
    const s = newGame();
    s.clock.speed = 1;
    s.resources.food = 0;
    s.resources.water = 0;
    s.people.forEach((p) => {
      p.role = "guard";
      p.health = 3;
      p.hunger = 100;
      p.thirst = 100;
    });
    const next = deserialize(
      serialize(s, 1000),
      1000 + TIME.offlineHourMs * 200,
    );
    expect(next.people.every((p) => p.alive && p.health >= 25)).toBe(true);
    expect(next.pendingSuccession).toBe(false);
    s.pendingSuccession = true;
    s.clock.speed = 0;
    s.people[0].alive = false;
    s.people[0].health = 0;
    s.people[0].assignment = null;
    expect(deserialize(serialize(s, 1000), 1000 + HOUR_MS * 200).hour).toBe(0);
  });
  it("잘못된 버전·손상 데이터·JSON을 거부한다", () => {
    expect(() => deserialize("not json")).toThrow();
    expect(() => deserialize('{"version":99}')).toThrow();
    const s = newGame();
    s.resources.food = NaN;
    expect(() => deserialize(serialize(s))).toThrow();
    const bad = newGame();
    bad.people[0].role = "invalid" as Role;
    expect(() => deserialize(serialize(bad))).toThrow();
  });
});

describe("옛 저장의 지도자 사망 기록", () => {
  it("전원 사망 후 계승 대기로 멈춘 저장은 전멸로 끝내고, 원인은 남은 수치로 추정한다", () => {
    const s = newGame();
    s.clock.speed = 0;
    s.pendingSuccession = true;
    s.people.forEach((p) => {
      p.alive = false;
      p.health = 0;
      p.thirst = 100;
      p.assignment = null;
    });
    const raw = JSON.parse(serialize(s, 1000));
    const state = raw.state ?? raw;
    delete state.reign;
    delete state.crisis;
    state.people.forEach((p: { death?: unknown }) => delete p.death);
    const back = deserialize(JSON.stringify(raw), 1000);
    expect(back.ended).toBe(true);
    expect(back.pendingSuccession).toBe(false);
    expect(back.people.every((p) => p.death?.cause === "thirst" && p.death.hour === undefined)).toBe(true);
    expect(back.reign.trackedFrom).toBe(0);
  });
});
