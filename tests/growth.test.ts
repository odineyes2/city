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
import { ECONOMY, GROWTH } from "../src/config";

function run(s: GameState, command: Command) {
  const result = dispatch(s, command);
  expect(result.error).toBeUndefined();
  return result.state;
}
function own(s: GameState, ids: number[], facility: Facility = "farm") {
  for (const id of ids) {
    const b = s.buildings[id];
    b.owner = "player";
    b.status = "operating";
    b.facility = facility;
    b.structure = 100;
  }
  s.resources.materials = 140;
  return s;
}
function finish(s: GameState, id: number) {
  for (let i = 0; i < 60 && s.buildings[id].status === "restoring"; i++) {
    s = advance(s);
    s.resources.materials = Math.max(s.resources.materials, 60);
  }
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
    const after = economy(s).facilities[1];
    expect(after.efficiency).toBeGreaterThan(before.efficiency);
    expect(storageCapacity(s)).toBe(beforeStorage + GROWTH.storagePerLevel);
  });

  it("종류별 최대 단계를 넘지 못하고 쉘터는 증축할 수 없다", () => {
    let s = own(newGame(), [7], "workshop"); // 교역 시장: 최대 2단계
    s.buildings[7].level = 2;
    expect(dispatch(s, { type: "expand", building: 7 }).error).toMatch(
      /최대 2단계/,
    );
    expect(dispatch(s, { type: "expand", building: 0 }).error).toBeTruthy();
    s.resources.materials = 0;
    s.buildings[7].level = 1;
    expect(actionInfo(s, { type: "expand", building: 7 }).allowed).toBe(false);
  });

  it("3단계부터 배정 인원이 늘고 주거는 수용 인원이 는다", () => {
    let s = own(newGame(), [3], "housing");
    const base = capacity(s);
    s.buildings[3].level = 3;
    expect(capacity(s)).toBe(base + 2 * GROWTH.housingPerLevel);
    s = own(s, [1]);
    s.buildings[1].level = 3;
    s.people.forEach((p) => (p.role = "farmer"));
    s = run(s, { type: "priority", area: "food", priority: 2 });
    expect(economy(s).facilities[1].workers).toHaveLength(
      ECONOMY.facilityWorkers + 1,
    );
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

  it("다른 시설 건물도 병합하고 완공 때 별관을 본관 시설로 전환한다", () => {
    let s = own(newGame(), [1, 2]);
    const same = actionInfo(s, { type: "merge", building: 1, target: 2 });
    s.buildings[2].facility = "pump";
    const mixed = actionInfo(s, { type: "merge", building: 1, target: 2 });
    const price = (c: string) => Number(c.match(/자재 (\d+)/)![1]);
    expect(price(mixed.cost)).toBeGreaterThan(price(same.cost));
    s = run(s, { type: "merge", building: 1, target: 2 });
    expect(s.buildings[2].facility).toBe("pump"); // 공사 중에는 기존 시설 유지
    s = finish(s, 1);
    expect(s.buildings[2]).toMatchObject({ annexOf: 1, facility: "farm" });
    const loaded = deserialize(serialize(s), s.lastSavedAt, { offline: false });
    expect(loaded.buildings[2].facility).toBe("farm");
  });

  it("조건이 맞지 않으면 이유와 함께 거절한다", () => {
    let s = own(newGame(), [1, 2, 9]);
    s.buildings[1].facility = "generator"; // 집수 구조물(2)은 발전 설치 불가
    s.buildings[2].facility = "pump";
    expect(dispatch(s, { type: "merge", building: 1, target: 2 }).error).toMatch(
      /둘 수 없습니다/,
    );
    s.buildings[1].facility = "farm";
    expect(dispatch(s, { type: "merge", building: 1, target: 9 }).error).toMatch(
      /맞닿은/,
    );
    s.buildings[2].facility = "farm";
    s.buildings[2].level = 2;
    expect(dispatch(s, { type: "merge", building: 1, target: 2 }).error).toMatch(
      /단계/,
    );
    expect(dispatch(s, { type: "merge", building: 0, target: 1 }).error).toBe(
      "쉘터는 병합할 수 없습니다.",
    );
  });

  it("단지는 본관에서 증축·전환하고 별관 명령은 본관으로 이어진다", () => {
    let s = own(newGame(), [1, 2]);
    s = finish(run(s, { type: "merge", building: 1, target: 2 }), 1);
    expect(
      dispatch(s, { type: "facility", building: 2, facility: "workshop" })
        .error,
    ).toMatch(/본관/);
    s = run(s, { type: "expand", building: 2 });
    expect(s.buildings[1].project?.kind).toBe("expand");
    s = finish(s, 1);
    expect([s.buildings[1].level, s.buildings[2].level]).toEqual([2, 2]);
    s = finish(run(s, { type: "facility", building: 1, facility: "workshop" }), 1);
    expect(s.buildings[2].facility).toBe("workshop");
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
    for (const b of data.buildings) {
      delete b.level;
      delete b.annexOf;
    }
    const loaded = deserialize(JSON.stringify(raw), s.lastSavedAt, {
      offline: false,
    });
    expect(loaded.buildings.every((b) => b.level === 1 && b.annexOf === null)).toBe(
      true,
    );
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
    s.buildings[1].level = 3;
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
    for (const b of [s.buildings[1], s.buildings[2]])
      b.level = GROWTH.skyscraperLevel - 1;
    const before = s.factions.map((f) => f.relation);
    s.resources.materials = 400;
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
    for (const b of complexMembers(s, s.buildings[1])) b.level = 8;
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
