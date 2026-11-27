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
    expect(skyAt(12.5).sunI).toBeGreaterThan(skyAt(0).sunI * 3);
    // 밤은 어둡되 달빛으로 윤곽이 보인다(완전한 어둠이 아니다).
    expect(skyAt(1).sunI).toBeGreaterThanOrEqual(0.7);
    expect(skyAt(1).haze.reduce((a, b) => a + b) / 3).toBeGreaterThan(0.15);
    expect(skyAt(1).sun[2]).toBeGreaterThan(skyAt(1).sun[0]); // 푸른 달빛
    expect(skyAt(1).glow).toBe(1);
    expect(skyAt(14).glow).toBe(0);
    expect(lightDirection(8).x).toBeGreaterThan(0); // 아침 해는 동쪽
    expect(lightDirection(17).x).toBeLessThan(0); // 오후 해는 서쪽
  });
});

import { dayWeather, weatherAt } from "../src/weather";
import { applyWeather } from "../src/game/city/CitySky";
import { presentGame } from "../src/game/presentation/GamePresentation";

describe("날씨", () => {
  it("시드와 날짜로 정해지고 시작·끝은 서서히 변한다", () => {
    expect(weatherAt(727, 40.5)).toEqual(weatherAt(727, 40.5));
    const days = Array.from({ length: 200 }, (_, d) => dayWeather(727, d));
    const kinds = days.flat().map((w) => w.kind);
    expect(kinds).toContain("mist");
    expect(kinds).toContain("rain");
    expect(kinds).toContain("dust");
    expect(days.filter((d) => d.length === 0).length).toBeGreaterThan(30);
    const rain = days.findIndex((d) => d.some((w) => w.kind === "rain"));
    const w = days[rain].find((x) => x.kind === "rain")!;
    const at = (clock: number) => weatherAt(727, rain * 24 + clock - 6);
    expect(at(w.from + 0.5)).toEqual({ kind: "rain", intensity: 0.5 });
    expect(at((w.from + w.to) / 2).intensity).toBe(1);
  });

  it("안개·먼지는 시야를 좁히고 비는 해를 가리고 불빛을 켠다", () => {
    const noon = skyAt(13);
    const mist = applyWeather(noon, { kind: "mist", intensity: 1 });
    const rain = applyWeather(noon, { kind: "rain", intensity: 1 });
    const dust = applyWeather(noon, { kind: "dust", intensity: 1 });
    expect(mist.fogFar).toBeLessThan(230);
    expect(dust.fogFar).toBeLessThan(mist.fogFar);
    expect(rain.sunI).toBeLessThan(noon.sunI * 0.5);
    expect(rain.glow).toBeGreaterThan(noon.glow);
    expect(applyWeather(noon, { kind: "clear", intensity: 0 }).fogNear).toBe(85);
  });

  it("밤 조명 전력이 모자라면 우리 건물의 전력 공급률이 떨어진다", () => {
    const night = { ...newGame(), hour: 16 };
    night.resources.power = 0;
    night.people.forEach((p) => (p.alive = false));
    const lit = presentGame({ ...newGame(), hour: 16 }, 0).city[0].powerSupply;
    const dark = presentGame(night, 0).city[0].powerSupply;
    expect(lit).toBe(1);
    expect(dark).toBeLessThan(1);
  });
});

import { birdsFly, cloudCover } from "../src/game/city/CityAtmosphere";

describe("구름과 새", () => {
  it("비 오는 날은 구름이 짙고 그림자도 진하며, 새는 낮의 맑은 날에만 난다", () => {
    const clear = cloudCover({ kind: "clear", intensity: 0 }),
      rain = cloudCover({ kind: "rain", intensity: 1 });
    expect(rain.visible).toBeGreaterThan(clear.visible);
    expect(rain.shadow).toBeGreaterThan(clear.shadow);
    expect(clear.shadow).toBeLessThan(1); // 구름 그림자는 건물 그림자보다 옅다
    expect(birdsFly(9, { kind: "clear", intensity: 0 })).toBe(true);
    expect(birdsFly(7, { kind: "mist", intensity: 1 })).toBe(true);
    expect(birdsFly(22, { kind: "clear", intensity: 0 })).toBe(false);
    expect(birdsFly(13, { kind: "rain", intensity: 1 })).toBe(false);
    expect(birdsFly(13, { kind: "dust", intensity: 0.8 })).toBe(false);
  });
});
