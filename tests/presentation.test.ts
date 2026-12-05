import { describe, it, expect } from "vitest";
import { newGame, dispatch, advance } from "../src/engine";
import { presentGame } from "../src/game/presentation/GamePresentation";
import { createBuildingLayout } from "../src/game/building/BuildingLayout";
import { develop, finishWork, withPump } from "./rooms-helpers";
const freeze = (value: object) => {
  Object.freeze(value);
  Object.values(value).forEach((v) => {
    if (v && typeof v === "object" && !Object.isFrozen(v)) freeze(v);
  });
};
describe("시각화 투영", () => {
  it("20개 기존 ID·좌표를 독립된 도시 위치로 투영하며 미발견 정보를 숨긴다", () => {
    const s = newGame(727, 1000),
      p = presentGame(s);
    expect(p.city).toHaveLength(20);
    expect(p.city.map((b) => b.id)).toEqual(s.buildings.map((b) => b.id));
    expect(new Set(p.city.map((b) => b.position.join(","))).size).toBe(20);
    expect(p.city[19].name).toBe("미탐사 구조물");
    expect(p.city[0].owned).toBe(true);
  });
  it("동결한 상태를 읽기만 하며 자원·경제·저장 구조를 변경하지 않는다", () => {
    const s = newGame(727, 1000),
      before = JSON.stringify(s);
    freeze(s);
    presentGame(s, 0);
    presentGame(s, 5);
    expect(JSON.stringify(s)).toBe(before);
    expect(s.version).toBe(2);
  });
  it("실제 확보와 복구·칸 개발·재개발 상태를 반영한다", () => {
    let s = newGame(727, 1000);
    s = dispatch(s, { type: "negotiate", building: 1 }).state;
    s = dispatch(s, { type: "restore", building: 1 }).state;
    expect(presentGame(s, 1).city[1].status).toBe("restoring");
    // 수리 중 내부: 원래 주민이 돌리던 낡은 시설 칸(1번)과 수리하면 열리는 칸
    expect(presentGame(s, 1).interior.rooms.map((r) => r.kind)).toEqual([
      "entry",
      "hydro",
      "repair",
    ]);
    s = finishWork(s);
    expect(presentGame(s, 1).city[1].active).toBe(true);
    // 수리 직후: 낡은 시설은 그대로, 개척 가능한 빈 칸 1개(+ 증축하면 열릴 칸)
    const fresh = presentGame(s, 1).interior;
    expect(fresh.rooms.filter((r) => r.kind === "empty").map((r) => r.slot)).toEqual([1]);
    expect(fresh.rooms.some((r) => r.kind === "locked")).toBe(true);
    s = develop(withPump(s), 1, "farm");
    const built = presentGame(s, 1).interior;
    expect(built.rooms.filter((r) => r.kind === "hydro")).toHaveLength(2);
    expect(built.layoutKey).not.toBe(fresh.layoutKey);
    s = dispatch(s, { type: "room", building: 1, room: 0, facility: "pump" }).state;
    const rebuilding = presentGame(s, 1).interior.rooms.find((r) => r.slot === 0)!;
    expect(rebuilding.kind).toBe("repair");
    expect(rebuilding.output).toContain("빗물 여과통 재개발");
  });
  it("새 쉘터는 지상 출입층(출입구 + 빈 칸 2개)과 굴착 예정 지하층으로 시작한다", () => {
    const a = presentGame(newGame()).interior.layout,
      b = presentGame(newGame()).interior.layout;
    expect(a).toEqual(b);
    expect(a.floors.map((f) => f.label)).toEqual([
      "지상 출입층",
      "B1 · 굴착 예정",
    ]);
    expect(a.floors[0].rooms.map((r) => r.kind)).toEqual([
      "entry",
      "empty",
      "empty",
    ]);
    expect(a.floors[1].rooms.every((r) => r.kind === "locked")).toBe(true);
    const ids = new Set(a.nodes.map((n) => n.id));
    for (const n of a.nodes)
      for (const id of n.neighbors) expect(ids.has(id)).toBe(true);
  });
  it("주민 ID·작업·부상·사망·일시정지는 실제 상태에서 파생한다", () => {
    let s = dispatch(newGame(727, 1000), { type: "speed", speed: 1 }).state;
    let p = presentGame(s);
    expect(p.interior.residents.filter((r) => r.present).length).toBe(10);
    expect(
      p.interior.residents.some(
        (r) => r.area === "food" && r.state === "working",
      ),
    ).toBe(true);
    s.people[1].injury = 90;
    p = presentGame(s);
    expect(p.interior.residents.find((r) => r.id === "p1")?.state).toBe(
      "injured",
    );
    s.people[1].alive = false;
    s.people[1].health = 0;
    expect(presentGame(s).interior.residents.some((r) => r.id === "p1")).toBe(
      false,
    );
    s.clock.speed = 0;
    expect(presentGame(s).paused).toBe(true);
  });
});

describe("건물 화면 공사 진행", () => {
  it("공사 중인 칸은 진행률·속도·멈춘 이유를 칸 정보로 넘긴다", () => {
    let s = newGame(727, 1000);
    s.clock.speed = 1;
    const room = s.buildings[0].rooms.findIndex((r) => !r.facility && !r.build);
    const r = dispatch(s, { type: "room", building: 0, room, facility: "pump" });
    expect(r.error).toBeUndefined();
    s = r.state;
    const cell = presentGame(s, 0).interior.rooms.find((x) => x.slot === room)!;
    expect(cell.job).not.toBeNull();
    expect(cell.job!.rate).toBeGreaterThan(0);
    expect(cell.job!.stop).toBe("");
    s.clock.speed = 0;
    expect(presentGame(s, 0).interior.rooms.find((x) => x.slot === room)!.job!.stop).toBe("일시정지");
    const done = presentGame(s, 0).interior.rooms.filter((x) => x.slot !== room && x.slot !== null);
    expect(done.every((x) => x.job === null)).toBe(true);
  });
});

describe("자원 수지 요약", () => {
  it("생산·소비 항목의 합이 원장과 맞고, 식수 소비는 주민 수로 계산한다", async () => {
    const { summarize } = await import("../src/game/hud/ResourceSummary");
    const { economy } = await import("../src/economy");
    const s = develop(withPump(newGame(727, 1000)), 1, "farm");
    const flow = economy(s);
    for (const key of ["food", "water", "power"] as const) {
      const sum = summarize(s, key, flow);
      const prod = sum.production.reduce((n, r) => n + r.amount, 0),
        use = sum.consumption.reduce((n, r) => n + r.amount, 0);
      expect(Math.abs(prod - flow.production[key])).toBeLessThan(1e-6);
      expect(Math.abs(use - flow.demand[key])).toBeLessThan(1e-6);
    }
    const water = summarize(s, "water", flow);
    expect(water.consumption[0].label).toBe(`주민 ${s.people.filter((p) => p.alive).length}명`);
    expect(water.production.some((r) => r.label.includes("여과"))).toBe(true);
  });
});
