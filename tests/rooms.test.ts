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
import { decodeSave } from "../src/save";
import { ECONOMY, ROOMS } from "../src/config";
import { develop, finishWork, operate, run, withPump } from "./rooms-helpers";

describe("건물 칸", () => {
  it("되찾은 건물은 낡은 시설이 바로 돌고, 수리하면 그 칸은 남고 나머지 칸이 열린다", () => {
    let s = run(newGame(), { type: "negotiate", building: 1 });
    const b = s.buildings[1];
    expect(b.status).toBe("operating");
    expect(b.rooms).toEqual([{ facility: "farm", build: null }]);
    expect(b.condition).toBe(0.4);
    expect(b.locals!.count).toBeGreaterThan(0);
    // 원래 주민이 돌리므로 우리 일꾼 없이도 조금 생산한다
    const before = economy(s).facilities[1].rooms[0];
    expect(before.locals).toBe(b.locals!.count);
    expect(before.worker).toBeNull();
    expect(before.output.food).toBeGreaterThan(0);
    expect(actionInfo(s, { type: "restore", building: 1 }).cost).toContain("빈 칸 1개");
    s = run(s, { type: "restore", building: 1 });
    expect(s.buildings[1].status).toBe("restoring");
    s = finishWork(s);
    expect(s.buildings[1].status).toBe("operating");
    expect(s.buildings[1].condition).toBeUndefined();
    expect(s.buildings[1].rooms).toEqual([
      { facility: "farm", build: null },
      { facility: null, build: null },
    ]);
    // 수리 뒤에는 같은 원래 주민이 제 효율로 더 많이 생산한다
    expect(economy(s).facilities[1].rooms[0].output.food).toBeGreaterThan(before.output.food * 2);
  });

  it("칸마다 시설을 정하고 인원을 배정해 동시에 짓는다", () => {
    let s = withPump(operate(newGame(), 1, [null, null]));
    s = run(s, { type: "room", building: 1, room: 0, facility: "farm" });
    s = run(s, { type: "room", building: 1, room: 1, facility: "workshop" });
    expect(economy(s).builders).toHaveLength(4);
    const partial = finishWork(s, 20_000);
    expect(partial.buildings[1].rooms[0].build!.progress).toBeGreaterThan(0);
    expect(partial.buildings[1].rooms[1].build!.progress).toBeGreaterThan(0);
    s = develop(s, 1, "farm", []);
    expect(s.buildings[1].rooms.map((r) => r.facility)).toEqual([
      "farm",
      "workshop",
    ]);
    const rooms = economy(s).facilities[1].rooms;
    expect(rooms.map((r) => r.facility)).toEqual(["farm", "workshop"]);
    expect(s.logs.some((l) => l.text.includes("2번 칸 고물 분해대 완공"))).toBe(
      true,
    );
  });

  it("짓지 못하는 경우는 이유와 함께 거절하고 상태를 그대로 둔다", () => {
    const s = withPump(operate(newGame(), 3, [null, null])); // 공동 주택: 발전 불가
    const fail = (room: number, facility: "generator" | "farm") =>
      dispatch(s, { type: "room", building: 3, room, facility }).error;
    expect(fail(0, "generator")).toBe("이 건물에 둘 수 없는 시설입니다.");
    expect(fail(5, "farm")).toBe("없는 칸입니다.");
    s.resources.materials = 0;
    expect(fail(0, "farm")).toMatch(/칸 개발 자재/);
    const secured = run(newGame(), { type: "negotiate", building: 1 });
    expect(
      dispatch(secured, { type: "room", building: 1, room: 0, facility: "farm" })
        .error,
    ).toMatch(/수리해야/);
    // 굴착·증축 공사 중에는 그 이유를 알려 준다
    const digging = operate(newGame(), 1, [null, null]);
    digging.buildings[1].status = "restoring";
    digging.buildings[1].project = { kind: "expand", target: null, workRequired: 10, paidMaterials: 0 };
    expect(
      dispatch(digging, { type: "room", building: 1, room: 0, facility: "workshop" }).error,
    ).toMatch(/증축 공사 중에는 칸을 개발할 수 없습니다/);
  });

  it("수경 농장은 완공된 정수 시설이 있어야 짓는다(바꾸는 칸 자신은 세지 않음)", () => {
    const s = operate(newGame(), 5, [null, "pump"]); // 골목 정비소: 모든 시설 가능
    const farm = (room: number) =>
      dispatch(s, { type: "room", building: 5, room, facility: "farm" }).error;
    expect(farm(0)).toBeUndefined();
    expect(farm(1)).toMatch(/정수 시설을 먼저/);
    s.buildings[5].rooms[1].build = { target: "workshop", progress: 0, workRequired: 50, paidMaterials: 8 };
    expect(farm(0)).toMatch(/정수 시설을 먼저/);
  });

  it("수경 농장은 완공된 정수 시설이 있어야 짓는다(바꾸는 칸 자신은 세지 않음)", () => {
    const s = operate(newGame(), 5, [null, "pump"]); // 골목 정비소: 모든 시설 가능
    const farm = (room: number) =>
      dispatch(s, { type: "room", building: 5, room, facility: "farm" }).error;
    expect(farm(0)).toBeUndefined();
    expect(farm(1)).toMatch(/정수 시설을 먼저/);
    s.buildings[5].rooms[1].build = { target: "workshop", progress: 0, workRequired: 50, paidMaterials: 8 };
    expect(farm(0)).toMatch(/정수 시설을 먼저/);
  });

  it("쉘터도 지상 출입층의 빈 칸 2개에서 시작해 칸을 개발한다", () => {
    const s = newGame();
    expect(s.buildings[0].rooms).toEqual([
      { facility: null, build: null },
      { facility: null, build: null },
    ]);
    withPump(s);
    const r = dispatch(s, { type: "room", building: 0, room: 0, facility: "farm" });
    expect(r.error).toBeUndefined();
    expect(r.state.buildings[0].rooms[0].build?.target).toBe("farm");
    // 쉘터는 칸 시설과 상관없이 공동체 본부(주거)로 남는다.
    expect(r.state.buildings[0].facility).toBe("housing");
  });

  it("칸 하나는 주민 1명, 주거 칸은 수용 인원을 늘린다", () => {
    let s = operate(newGame(), 1, ["farm", null]);
    s.people.forEach((p) => (p.role = "farmer"));
    expect(economy(s).facilities[1].workers).toHaveLength(1);
    s = operate(s, 3, ["housing", "housing"]); // 공동 주택은 칸마다 추가 수용
    expect(capacity(s)).toBe(
      ECONOMY.housing + 2 * ECONOMY.housingPerSecuredBlock + 2 * (ROOMS.housing + s.buildings[3].effects.housing / 2),
    );
  });

  it("증축하면 칸이 늘고 칸 공사 중에는 증축할 수 없다", () => {
    let s = operate(newGame(), 1, ["farm", "farm"]);
    s.resources.materials = 200;
    s = run(s, { type: "room", building: 1, room: 0, facility: "pump" });
    expect(dispatch(s, { type: "expand", building: 1 }).error).toBe(
      "칸 공사를 먼저 마치세요.",
    );
    s = develop(s, 1, "farm", []);
    s = run(s, { type: "expand", building: 1 });
    s = finishWork(s);
    // 2층 = 4칸: 새 층의 두 칸은 비어 있다.
    expect(s.buildings[1].rooms).toHaveLength(4);
    expect(s.buildings[1].rooms.slice(2)).toEqual([
      { facility: null, build: null },
      { facility: null, build: null },
    ]);
  });
});

describe("칸 저장 이관과 검증", () => {
  it("칸 이전 저장의 운영 시설은 같은 시설 2칸 + 단계만큼 빈 칸으로 옮기고 배정을 다시 계산한다", () => {
    const s = operate(newGame(), 1, ["farm", "farm"]);
    s.buildings[1].level = 2;
    const raw = JSON.parse(serialize(s));
    for (const b of raw.buildings) delete b.rooms;
    raw.people[1].assignment = { area: "food", building: 1 };
    const loaded = deserialize(JSON.stringify(raw), s.lastSavedAt, {
      offline: false,
    });
    expect(loaded.buildings[1].rooms.map((r) => r.facility)).toEqual([
      "farm",
      "farm",
      null,
      null,
    ]);
    expect(loaded.people[1].assignment).toBeNull();
    expect(Object.keys(economy(loaded).facilities)).toContain("1");
  });

  it("시설을 미리 정하고 복구하던 이전 저장은 완공 때 그 시설로 첫 2칸을 채운다", () => {
    let s = run(newGame(), { type: "negotiate", building: 1 });
    s = run(s, { type: "restore", building: 1 });
    const raw = JSON.parse(serialize(s));
    // 칸·되찾은 구역 이전의 저장에는 칸도, 원래 주민·낡은 시설도 없다
    for (const b of raw.buildings) for (const k of ["rooms", "locals", "condition", "oldFacility"]) delete b[k];
    raw.buildings[1].facility = "farm";
    raw.buildings[1].project.target = "farm";
    for (const key of ["crew", "durationMs", "tickedAt"]) delete raw.buildings[1].project[key];
    // 실제 시간 공사 이전 저장: 인원이 비어 있으니 배정하면 이어서 진행한다.
    s = decodeSave(JSON.stringify(raw));
    expect(s.buildings[1].project?.crew).toEqual([]);
    s = finishWork(run(s, { type: "crew", building: 1, people: [s.people[0].id] }));
    expect(s.buildings[1].rooms.map((r) => r.facility)).toEqual(["farm", "farm"]);
    expect(s.buildings[1].facility).toBe("farm");
  });

  it("칸 수가 단계와 맞지 않거나 빈 칸 배정은 거부한다", () => {
    const short = operate(newGame(), 1, ["farm", "farm"]);
    short.buildings[1].rooms.pop();
    expect(() => decodeSave(serialize(short, 1000))).toThrow();
    const ghost = operate(newGame(), 1, ["farm", null]);
    ghost.people[1].assignment = { area: "food", building: 1, room: 1 };
    expect(() => decodeSave(serialize(ghost, 1000))).toThrow();
    const ok = operate(newGame(), 1, ["farm", null]);
    ok.people[1].assignment = { area: "food", building: 1, room: 0 };
    expect(decodeSave(serialize(ok, 1000)).people[1].assignment).toEqual({
      area: "food",
      building: 1,
      room: 0,
    });
  });
});

describe("층", () => {
  it("1층 단독 건물은 2칸, n층은 2n칸이고 내부도 실제 층으로 그린다", async () => {
    const { presentGame } = await import("../src/game/presentation/GamePresentation");
    const { roomSlots } = await import("../src/buildings");
    const s = operate(newGame(), 3, ["housing", null]);
    expect(roomSlots(s.buildings[3])).toBe(2);
    s.buildings[3].level = 3;
    expect(roomSlots(s.buildings[3])).toBe(6);
    s.buildings[3].level = 1;
    const floors = presentGame(s, 3).interior.layout.floors;
    // 위층부터: 증축 예정 2층(잠긴 칸 2) → 1층(출입구 + 칸 2)
    expect(floors.map((f) => f.label)).toEqual(["2F · 증축 예정", "1F · 출입층"]);
    expect(floors[1].rooms.map((r) => r.kind)).toEqual(["entry", "housing", "empty"]);
    expect(floors[0].rooms.map((r) => r.kind)).toEqual(["locked", "locked"]);
  });

  it("단계당 1칸 규칙으로 저장된 건물은 층당 2칸에 맞게 빈 칸을 채운다", () => {
    const s = operate(newGame(), 1, ["farm", "farm"]);
    s.buildings[1].level = 2;
    // 이전 규칙: 2칸 + 단계당 1칸 = 3칸
    s.buildings[1].rooms = [
      { facility: "farm", build: null },
      { facility: "farm", build: null },
      { facility: "pump", build: null },
    ];
    const loaded = decodeSave(serialize(s, 1000));
    expect(loaded.buildings[1].rooms.map((r) => r.facility)).toEqual([
      "farm",
      "farm",
      "pump",
      null,
    ]);
  });
});
