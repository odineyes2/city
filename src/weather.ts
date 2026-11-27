// 날씨: 캠페인 시드와 날짜로 정해지는 표시 전용 일정. 저장에 넣지 않고 어느 화면에서나 같은 값을 계산한다.
import { DAY_START_HOUR } from "./daytime";

export type WeatherKind = "clear" | "mist" | "rain" | "dust";
export const WEATHER_NAMES: Record<WeatherKind, string> = {
  clear: "맑음",
  mist: "안개",
  rain: "비",
  dust: "먼지 폭풍",
};
export interface Weather {
  kind: WeatherKind;
  /** 0–1, 시작·끝 1시간은 서서히 변한다 */
  intensity: number;
}
const roll = (seed: number, day: number, salt: number) => {
  const n = Math.sin(seed * 12.9898 + day * 78.233 + salt * 37.719) * 43758.5453;
  return n - Math.floor(n);
};
type Window = { kind: WeatherKind; from: number; to: number };
/** 그날(시계 0시 기준)의 날씨 구간. 시각은 그날 0시부터의 시계 시각. */
export function dayWeather(seed: number, day: number): Window[] {
  const result: Window[] = [];
  if (roll(seed, day, 1) < 0.45) result.push({ kind: "mist", from: 4, to: 9.5 });
  const r = roll(seed, day, 2);
  if (r < 0.28) {
    const from = 10 + Math.floor(roll(seed, day, 3) * 10),
      length = 3 + Math.floor(roll(seed, day, 4) * 6);
    result.push({ kind: "rain", from, to: from + length });
  } else if (r < 0.38) {
    const from = 11 + Math.floor(roll(seed, day, 5) * 6),
      length = 2 + Math.floor(roll(seed, day, 6) * 3);
    result.push({ kind: "dust", from, to: from + length });
  }
  return result;
}
const RAMP = 1;
/** 게임 시간(저장 hour, 소수 가능)의 날씨 */
export function weatherAt(seed: number, hour: number): Weather {
  const absolute = hour + DAY_START_HOUR;
  let best: Weather = { kind: "clear", intensity: 0 };
  // 자정을 넘는 비 구간을 위해 전날도 본다.
  for (const offset of [0, -1]) {
    const day = Math.floor(absolute / 24) + offset,
      local = absolute - day * 24;
    for (const w of dayWeather(seed, day)) {
      if (local < w.from || local >= w.to) continue;
      const intensity = Math.min(
        1,
        (local - w.from) / RAMP,
        (w.to - local) / RAMP,
      );
      if (intensity > best.intensity) best = { kind: w.kind, intensity };
    }
  }
  return best;
}
