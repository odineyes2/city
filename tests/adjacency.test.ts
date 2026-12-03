// 칸 배치 효과: 같은 층 옆 칸·바로 위아래 칸의 시설이 생산 효율과 생활실 휴식에 영향을 준다.
import { describe, expect, it } from "vitest";
import { economy, newGame } from "../src/engine";
import {
  adjacencyEffects,
  adjacencyFactor,
  homeComfort,
  neighborImpact,
  roomNeighbors,
} from "../src/adjacency";
import { fillRooms } from "../src/buildings";
import { operate } from "./rooms-helpers";

describe("칸 배치 효과", () => {
  it("이웃은 같은 층 좌우와 바로 위·아래 칸이다(층마다 2칸)", () => {
    const s = operate(newGame(), 5, [null, null]);
    const b = s.buildings[5];
    b.level = 3;
    fillRooms(b);
    expect(b.rooms).toHaveLength(6);
    expect(roomNeighbors(b, 0).sort()).toEqual([1, 2]);
    expect(roomNeighbors(b, 3).sort()).toEqual([1, 2, 5]);
    expect(roomNeighbors(b, 5).sort()).toEqual([3, 4]);
  });

  it("수경 농장은 정수 시설 옆에서 +25%, 발전실 옆에서 -15%", () => {
    const s = operate(newGame(), 5, ["farm", "pump"]); // 골목 정비소: 모든 시설 가능
    const b = s.buildings[5];
    expect(adjacencyEffects(b, 0)).toEqual([
      { label: "물길", detail: "2번 칸 빗물 여과통", value: 0.25 },
    ]);
    expect(adjacencyFactor(b, 0)).toBeCloseTo(1.25);
    b.rooms[1].facility = "generator";
    expect(adjacencyFactor(b, 0)).toBeCloseTo(0.85);
    // 공사 중인 칸은 영향을 주지 않는다
    b.rooms[1].build = { target: "pump", progress: 0, workRequired: 50, paidMaterials: 8 };
    expect(adjacencyFactor(b, 0)).toBe(1);
  });

  it("경제 계산에 반영된다: 정수 시설 옆 농장이 더 효율적이다", () => {
    const withPump = operate(newGame(), 5, ["farm", "pump"]),
      without = operate(newGame(), 5, ["farm", "housing"]);
    const farm = (s: typeof withPump) =>
      economy(s).facilities[5].rooms.find((r) => r.room === 0)!;
    expect(farm(withPump).efficiency).toBeGreaterThan(farm(without).efficiency * 1.2);
  });

  it("생활실은 녹지 옆에서 휴식이 늘고, 발전·작업장 옆은 소음으로 줄거나 깎인다", () => {
    const s = operate(newGame(), 5, ["housing", "farm"]);
    const b = s.buildings[5];
    expect(homeComfort(b, 0)).toBeCloseTo(1.5);
    b.rooms[1].facility = "generator";
    expect(homeComfort(b, 0)).toBeCloseTo(0.25);
    b.level = 2;
    fillRooms(b);
    b.rooms[2].facility = "workshop"; // 위층(바로 위 칸)도 시끄럽다
    expect(homeComfort(b, 0)).toBeCloseTo(-0.5);
  });

  it("경계실은 출입층에서 +25%, 지으면 이웃이 받을 효과도 미리 알 수 있다", () => {
    const s = operate(newGame(), 5, ["barracks", "housing"]);
    const b = s.buildings[5];
    expect(adjacencyEffects(b, 0)).toContainEqual({
      label: "출입구 경계",
      detail: "출입층",
      value: 0.25,
    });
    // 1번 칸에 발전실을 지으면 2번 칸 생활실이 시끄러워진다
    expect(neighborImpact(b, 0, "generator")).toEqual([
      { label: "소음", detail: "2번 칸 침낭 바닥", value: -0.75, target: "housing" },
    ]);
  });
});
