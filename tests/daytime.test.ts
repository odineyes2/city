import { describe, expect, it } from "vitest";
import {
  clockHour,
  formatClock,
  lightingFactor,
  phaseOf,
} from "../src/daytime";
import { economy, newGame } from "../src/engine";
import { ECONOMY } from "../src/config";
import { lightDirection, skyAt } from "../src/game/city/CitySky";

describe("하루 24시간", () => {
  it("새 게임은 첫날 06:00 아침에 시작하고 시간대를 나눈다", () => {
    expect(formatClock(0)).toBe("D01 · 06:00");
    expect(formatClock(18)).toBe("D02 · 00:00");
    expect(clockHour(13.5)).toBe(19.5);
    const names = [3, 4, 6, 11, 15, 18, 20, 23].map(phaseOf);
    expect(names).toEqual(["밤", "새벽", "아침", "점심", "오후", "석양", "밤", "밤"]);
  });

  it("밤에는 운영 중인 우리 건물마다 조명 전력을 더 쓴다", () => {
    const morning = newGame(); // 06:00
    const night = { ...newGame(), hour: 16 }; // 22:00
    const dusk = { ...newGame(), hour: 13 }; // 19:00
    expect(lightingFactor(22)).toBe(1);
    expect(economy(night).demand.power - economy(morning).demand.power).toBeCloseTo(
      ECONOMY.nightLightingPerBuilding,
    );
    expect(economy(dusk).demand.power - economy(morning).demand.power).toBeCloseTo(
      ECONOMY.nightLightingPerBuilding / 2,
    );
  });

  it("하늘과 해·달의 빛은 시각을 따라 끊김 없이 바뀐다", () => {
    for (let t = 0; t < 24; t += 0.05) {
      const a = skyAt(t),
        b = skyAt(t + 0.05);
      expect(Math.abs(a.sunI - b.sunI)).toBeLessThan(0.15);
      expect(Math.abs(a.haze[0] - b.haze[0])).toBeLessThan(0.05);
      expect(lightDirection(t).distanceTo(lightDirection(t + 0.05))).toBeLessThan(0.1);
    }
    expect(skyAt(12.5).sunI).toBeGreaterThan(skyAt(0).sunI * 5);
    expect(skyAt(1).glow).toBe(1);
    expect(skyAt(14).glow).toBe(0);
    expect(lightDirection(8).x).toBeGreaterThan(0); // 아침 해는 동쪽
    expect(lightDirection(17).x).toBeLessThan(0); // 오후 해는 서쪽
  });
});
