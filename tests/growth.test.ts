import { describe, expect, it } from "vitest";
import {
  actionInfo,
  advance,
  capacity,
  deserialize,
  dispatch,
  economy,
  newGame,
  serialize,
} from "../src/engine";
import type { Command, Facility, GameState } from "../src/model";
import {
  complexMaxLevel,
  complexMembers,
  growthStage,
  storageCapacity,
  towerRect,
} from "../src/buildings";
import { presentGame } from "../src/game/presentation/GamePresentation";
import { fillRooms } from "../src/buildings";
import { develop, finishWork, operate, withPump } from "./rooms-helpers";
import { ECONOMY, GROWTH } from "../src/config";

function run(s: GameState, command: Command) {
  const result = dispatch(s, command);
  expect(result.error).toBeUndefined();
  return result.state;
}
function own(s: GameState, ids: number[], facility: Facility = "farm") {
  for (const id of ids) operate(s, id, [facility, facility]);
  s.resources.materials = 140;
  return s;
}
/** 테스트에서 단계를 바로 정할 때 칸 수도 그 단계에 맞춘다. */
function setLevel(s: GameState, ids: number[], level: number) {
  for (const id of ids) {
    s.buildings[id].level = level;
    fillRooms(s.buildings[id]);
  }
}
function finish(s: GameState, id: number) {
  s = finishWork(s);
  s.resources.materials = Math.max(s.resources.materials, 60);
  expect(s.buildings[id].status).toBe("operating");
  return s;
}

describe("건물 증축", () => {
  it("공사 동안 생산이 멈추고 끝나면 단계·생산·저장이 오른다", () => {
    let s = own(newGame(), [1]);
    const before = economy(s).facilities[1];
    const beforeStorage = storageCapacity(s);
    s = run(s, { type: "expand", building: 1 });
    expect(s.buildings[1].status).toBe("restoring");
    expect(s.buildings[1].project?.kind).toBe("expand");
    expect(economy(s).facilities[1]).toBeUndefined();
    s = finish(s, 1);
    expect(s.buildings[1].level).toBe(2);
    expect(s.buildings[1].facility).toBe("farm");
    expect(s.buildings[1].rooms.map((r) => r.facility)).toEqual([
      "farm",
      "farm",
      null,
      null,
    ]);
    const after = economy(s).facilities[1];
    expect(after.efficiency).toBeGreaterThan(before.efficiency);
    expect(storageCapacity(s)).toBe(beforeStorage + GROWTH.storagePerLevel);
  });

  it("종류별 최대 단계를 넘지 못하고 쉘터는 지하 4층(5단계)까지 판다", () => {
    let s = own(newGame(), [7], "workshop"); // 교역 시장: 최대 2단계
    setLevel(s, [7], 2);
    expect(dispatch(s, { type: "expand", building: 7 }).error).toMatch(
      /최대 2단계/,
    );
    s.people[0].construction = 1; // 암반 굴착은 시공 숙련자만
    expect(dispatch(s, { type: "expand", building: 0 }).error).toBeUndefined();
    setLevel(s, [0], 5);
    expect(s.buildings[0].rooms).toHaveLength(10);
    expect(dispatch(s, { type: "expand", building: 0 }).error).toMatch(
      /최대 5단계/,
    );
    s.resources.materials = 0;
    s.buildings[7].level = 1;
    expect(actionInfo(s, { type: "expand", building: 7 }).allowed).toBe(false);
  });

  it("증축으로 늘어난 칸에 시설을 지으면 배정 인원·수용 인원이 는다", () => {
    let s = own(newGame(), [3], "housing");
    const base = capacity(s);
    setLevel(s, [3], 3);
    expect(s.buildings[3].rooms).toHaveLength(6); // 3층 × 2칸
    expect(capacity(s)).toBe(base);
    s = develop(s, 3, "housing");
    // 2칸 → 6칸 주거: 늘어난 4칸만큼 수용 인원이 늘어난다.
    expect(capacity(s)).toBe(base + 2 * (base - ECONOMY.housing - ECONOMY.housingPerSecuredBlock));
    s = own(s, [1]);
    setLevel(s, [1], 3);
    s = develop(withPump(s), 1, "farm");
    s.people.forEach((p) => (p.role = "farmer"));
    s = run(s, { type: "priority", area: "food", priority: 2 });
    expect(economy(s).facilities[1].workers).toHaveLength(6);
  });
});

describe("건물 병합", () => {
  it("맞닿은 건물을 연결동 공사 후 하나의 단지로 묶는다", () => {
    let s = own(newGame(), [1, 2]);
    s.people.forEach((p) => (p.role = "farmer"));
    s = run(s, { type: "priority", area: "food", priority: 2 });
    const separate =
      economy(s).facilities[1].output.food +
      economy(s).facilities[2].output.food;
    s = run(s, { type: "merge", building: 1, target: 2 });
    expect(s.buildings[1].project).toMatchObject({ kind: "merge", annex: 2 });
    s = finish(s, 1);
    expect(s.buildings[2].annexOf).toBe(1);
    expect(complexMembers(s, s.buildings[2]).map((b) => b.id)).toEqual([1, 2]);
    const flow = economy(s);
    expect(flow.facilities[2]).toBeUndefined();
    expect(flow.facilities[1].workers).toHaveLength(
      ECONOMY.facilityWorkers * 2,
    );
    expect(flow.facilities[1].output.food).toBeGreaterThan(separate);
  });

  it("다른 시설 건물을 병합하면 칸이 시설 그대로 한 단지에서 돌아간다", () => {
    let s = own(newGame(), [1]);
    operate(s, 2, ["pump", "pump"]);
    s = run(s, { type: "merge", building: 1, target: 2 });
    s = finish(s, 1);
    expect(s.buildings[2]).toMatchObject({ annexOf: 1, facility: "pump" });
    s.people.forEach((p) => (p.role = p.role === "guard" ? "farmer" : p.role));
    const flow = economy(s);
    expect(flow.facilities[1].rooms.map((r) => r.facility)).toEqual([
      "farm",
      "farm",
      "pump",
      "pump",
    ]);
    expect(flow.facilities[1].output.food).toBeGreaterThan(0);
    expect(flow.facilities[1].output.water).toBeGreaterThan(0);
    const loaded = deserialize(serialize(s), s.lastSavedAt, { offline: false });
    expect(loaded.buildings[2].rooms.map((r) => r.facility)).toEqual([
      "pump",
      "pump",
    ]);
  });

  it("조건이 맞지 않으면 이유와 함께 거절한다", () => {
    let s = own(newGame(), [1, 2, 9]);
    expect(dispatch(s, { type: "merge", building: 1, target: 9 }).error).toMatch(
      /맞닿은/,
    );
    setLevel(s, [2], 2);
    expect(dispatch(s, { type: "merge", building: 1, target: 2 }).error).toMatch(
      /단계/,
    );
    expect(dispatch(s, { type: "merge", building: 0, target: 1 }).error).toBe(
      "쉘터는 병합할 수 없습니다.",
    );
  });

  it("단지는 본관에서 증축하고 별관 칸은 별관에서 개발한다", () => {
    let s = own(newGame(), [1, 2]);
    s = finish(run(s, { type: "merge", building: 1, target: 2 }), 1);
    s = run(s, { type: "expand", building: 2 });
    expect(s.buildings[1].project?.kind).toBe("expand");
    s = finish(s, 1);
    expect([s.buildings[1].level, s.buildings[2].level]).toEqual([2, 2]);
    expect([s.buildings[1].rooms.length, s.buildings[2].rooms.length]).toEqual([
      4, 4,
    ]);
    s = develop(s, 2, "workshop");
    expect(s.buildings[2].rooms.map((r) => r.facility)).toEqual([
      "farm",
      "farm",
      "workshop",
      "workshop",
    ]);
    expect(s.buildings[2].facility).toBe("farm");
  });

  it("최대 4동까지 병합하고 저장·불러오기 후에도 단지가 유지된다", () => {
    let s = own(newGame(), [1, 2, 3, 6, 7]); // 7은 단지에 맞닿은 다섯 번째 후보
    for (const t of [2, 3, 6]) {
      s.resources.materials = 140;
      s = finish(run(s, { type: "merge", building: 1, target: t }), 1);
    }
    s.resources.materials = 140;
    expect(complexMembers(s, s.buildings[1])).toHaveLength(4);
    expect(dispatch(s, { type: "merge", building: 1, target: 7 }).error).toMatch(
      /최대 4동/,
    );
    s = run(s, { type: "expand", building: 1 });
    const loaded = deserialize(serialize(s), s.lastSavedAt, { offline: false });
    expect(loaded.buildings.map((b) => [b.level, b.annexOf])).toEqual(
      s.buildings.map((b) => [b.level, b.annexOf]),
    );
    expect(loaded.buildings[1].project?.kind).toBe("expand");
  });

  it("증축·병합 필드가 없는 기존 v2 저장을 1단계 독립 건물로 불러온다", () => {
    const s = newGame();
    const raw = JSON.parse(serialize(s));
    const data = raw.state ?? raw;
    data.buildings[1] = {
      ...data.buildings[1],
      owner: "player",
      status: "operating",
      facility: "farm",
    };
    for (const b of data.buildings) {
      delete b.level;
      delete b.annexOf;
      delete b.rooms;
    }
    const loaded = deserialize(JSON.stringify(raw), s.lastSavedAt, {
      offline: false,
    });
    expect(loaded.buildings.every((b) => b.level === 1 && b.annexOf === null)).toBe(
      true,
    );
    // 칸 이전의 운영 시설은 같은 시설 2칸으로 옮긴다.
    expect(loaded.buildings[1].rooms.map((r) => r.facility)).toEqual([
      "farm",
      "farm",
    ]);
    expect(loaded.buildings[2].rooms).toEqual([]);
  });

  it("조작된 별관 정보는 거부한다", () => {
    const s = own(newGame(), [1, 9]);
    s.buildings[9].annexOf = 1; // 맞닿지 않음
    expect(() => deserialize(serialize(s), s.lastSavedAt, { offline: false })).toThrow();
  });
});

describe("폐허에서 메가빌딩으로", () => {
  it("병합할수록 증축 상한이 오르고 낮은 단계 별관은 본관 단계로 재건된다", () => {
    let s = own(newGame(), [1, 2]); // 식료품점 3 · 집수 구조물 3
    expect(complexMaxLevel(s, s.buildings[1])).toBe(3);
    setLevel(s, [1], 3);
    expect(dispatch(s, { type: "expand", building: 1 }).error).toMatch(
      /병합하면 더 높이/,
    );
    const quote = actionInfo(s, { type: "merge", building: 1, target: 2 });
    expect(quote.allowed).toBe(true);
    s.resources.materials = 300;
    s = finish(run(s, { type: "merge", building: 1, target: 2 }), 1);
    expect(s.buildings[2]).toMatchObject({ annexOf: 1, level: 3 });
    expect(complexMaxLevel(s, s.buildings[1])).toBe(3 + GROWTH.levelsPerAnnex);
    expect(dispatch(s, { type: "merge", building: 2, target: 1 }).error).toBe(
      "이미 같은 단지입니다.",
    );
  });

  it("도시 첫 마천루 완공 때 모든 세력과의 관계가 오른다", () => {
    let s = own(newGame(), [1, 2]);
    s = finish(run(s, { type: "merge", building: 1, target: 2 }), 1);
    setLevel(s, [1, 2], GROWTH.skyscraperLevel - 1);
    const before = s.factions.map((f) => f.relation);
    s.resources.materials = 400;
    s.people[3].construction = 4; // 마천루 증축의 현장 책임자
    s = finish(run(s, { type: "expand", building: 1 }), 1);
    expect(s.buildings[1].level).toBe(GROWTH.skyscraperLevel);
    expect(growthStage(s.buildings[1].level)).toBe("마천루");
    expect(s.factions.map((f) => f.relation)).toEqual(
      before.map((r) => r + GROWTH.skyscraperRelation),
    );
    // 저장 검증은 종류 상한이 아니라 단지 상한을 쓴다
    const loaded = deserialize(serialize(s), s.lastSavedAt, { offline: false });
    expect(loaded.buildings[2].level).toBe(GROWTH.skyscraperLevel);
  });

  it("포디움을 넘은 단지는 단지 안 블록만 덮는 하나의 탑으로 그린다", () => {
    let s = own(newGame(), [1, 2, 6]); // L자: (1,0) (2,0) (1,1)
    for (const t of [2, 6]) {
      s.resources.materials = 300;
      s = finish(run(s, { type: "merge", building: 1, target: t }), 1);
    }
    expect(towerRect(s, s.buildings[1])).toEqual({ x0: 1, y0: 0, x1: 2, y1: 0 });
    expect(presentGame(s, 1).towers).toHaveLength(0);
    setLevel(s, complexMembers(s, s.buildings[1]).map((b) => b.id), 8);
    const towers = presentGame(s, 1).towers;
    expect(towers).toHaveLength(1);
    expect(towers[0]).toMatchObject({
      mainId: 1,
      levels: 8 - GROWTH.podiumLevels,
      stage: "마천루",
      size: [30, 10],
    });
  });
});
