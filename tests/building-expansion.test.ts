import { describe, expect, it } from "vitest";
import { buildingDisplayName } from "../src/buildings";
import { capacity, deserialize, dispatch, newGame, serialize } from "../src/engine";
import { presentGame } from "../src/game/presentation/GamePresentation";
import { finishWork, operate, run } from "./rooms-helpers";

describe("확보와 증축", () => {
  it("발견은 정원에 영향이 없고, 확보한 블록은 주거 칸이나 수리 없이 즉시 +2", () => {
    const initial = newGame(131);
    expect(initial.buildings[1].status).toBe("discovered");
    expect(capacity(initial)).toBe(10);
    expect(dispatch(initial, { type: "secure", building: 19 }).error).toBeDefined();
    let s = run(initial, { type: "secure", building: 1 });
    expect(s.buildings[1].owner).toBe("player");
    expect(s.buildings[1].rooms.some((room) => room.facility === "housing")).toBe(false);
    expect(capacity(s)).toBe(12);
    expect(capacity(deserialize(serialize(s), s.lastSavedAt, { offline: false }))).toBe(12);
    s = run(s, { type: "restore", building: 1 });
    expect(capacity(s)).toBe(12);
    expect(capacity(finishWork(s))).toBe(12);
  });

  it("단지로 병합해도 블록별 정원은 그대로, 주거 칸 보너스는 별도", () => {
    const s = operate(operate(newGame(), 1, ["housing", null]), 2, [null, null]);
    s.resources.materials = 500;
    expect(capacity(s)).toBe(16); // 쉘터 10 + 두 블록 4 + 주거 칸 2.5(내림)
    const merged = finishWork(run(s, { type: "merge", building: 1, target: 2 }));
    expect(merged.buildings[2].annexOf).toBe(1);
    expect(capacity(merged)).toBe(16);
  });

  it("공사 착수에는 이름을 유지하고, 완공하면 지도·내부에 새 이름을 낸다", () => {
    const initial = operate(newGame(), 1, [null, null]);
    initial.resources.materials = 500;
    const base = initial.buildings[1].name;
    const started = run(initial, { type: "expand", building: 1 });
    expect(presentGame(started, 1).city[1].name).toBe(base);
    const done = finishWork(started);
    const reloaded = deserialize(serialize(done), done.lastSavedAt, { offline: false });
    const visual = presentGame(reloaded, 1);
    expect(reloaded.buildings[1].name).toBe(base); // 저장의 이름과 ID는 이동하지 않는다
    expect(visual.city[1].name).toBe(base + " · 2층 확장동");
    expect(visual.interior.name).toBe(visual.city[1].name);
    expect(buildingDisplayName(reloaded.buildings[1], 4)).toBe(base + " · 4층 고층동");
    expect(buildingDisplayName(reloaded.buildings[1], 6)).toBe(base + " · 6층 마천루");
    expect(buildingDisplayName(reloaded.buildings[1], 9)).toBe(base + " · 9층 메가빌딩");
  });
});
