// 주민 개성: 분야별 작업 숙련과 동료 궁합.
import { describe, expect, it } from "vitest";
import { advance, deserialize, economy, newGame, serialize } from "../src/engine";
import {
  addMastery,
  affinity,
  chemistryOf,
  MASTERY,
  masteryFactor,
  masteryLevel,
} from "../src/residents";
import type { Person } from "../src/model";
import { operate } from "./rooms-helpers";

const person = (id: string, trait: Person["trait"] = null) =>
  ({ id, trait, mastery: {} }) as unknown as Person;

describe("작업 숙련", () => {
  it("시설 칸에서 일하면 오르고(기초 작업은 절반), 높을수록 천천히, 단계마다 생산 +8%", () => {
    const p = person("a");
    addMastery(p, "food", true);
    expect(p.mastery!.food).toBeCloseTo(MASTERY.gain);
    const q = person("b");
    addMastery(q, "food", false);
    expect(q.mastery!.food).toBeCloseTo(MASTERY.gain * MASTERY.baseWorkFactor);
    p.mastery!.food = 0.999;
    expect(addMastery(p, "food", true)).toBe(1);
    expect(masteryFactor(p, "food")).toBeCloseTo(1.08);
    // 공사(repair)는 숙련 분야가 아니다
    expect(addMastery(p, "repair", true)).toBeNull();
    expect(masteryLevel(p, "repair")).toBe(0);
  });

  it("시간이 흐르면 실제로 일한 분야 숙련이 쌓이고, 숙련자가 일하는 칸은 더 생산한다", () => {
    let s = operate(newGame(), 5, ["pump", "housing"]);
    s = advance(s, 10);
    const worker = economy(s).facilities[5].rooms.find((r) => r.room === 0)!.worker!;
    expect(s.people.find((p) => p.id === worker)!.mastery?.water ?? 0).toBeGreaterThan(0);
    const before = economy(s).facilities[5].rooms.find((r) => r.room === 0)!.output.water;
    s.people.find((p) => p.id === worker)!.mastery = { water: 3 };
    const after = economy(s).facilities[5].rooms.find((r) => r.room === 0)!.output.water;
    expect(after / before).toBeCloseTo(1.24, 2);
  });

  it("숙련은 저장에 남고, 이전 저장(숙련 없음)도 불러온다", () => {
    const s = newGame();
    s.people[0].mastery = { food: 2.5 };
    const loaded = deserialize(serialize(s), Date.now(), { offline: false });
    expect(loaded.people[0].mastery).toEqual({ food: 2.5 });
    expect(loaded.people[1].mastery).toBeUndefined();
  });
});

describe("궁합", () => {
  it("두 주민의 궁합은 순서와 상관없이 늘 같고, 쾌활한 주민은 누구와도 안 맞지 않는다", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `p${i}`);
    let likes = 0,
      dislikes = 0;
    for (const a of ids)
      for (const b of ids) {
        expect(affinity(person(a), person(b))).toBe(affinity(person(b), person(a)));
        if (a < b) {
          const v = affinity(person(a), person(b));
          if (v > 0) likes++;
          if (v < 0) dislikes++;
          expect(affinity(person(a, "cheerful"), person(b))).not.toBe(-1);
        }
      }
    expect(likes).toBeGreaterThan(0);
    expect(dislikes).toBeGreaterThan(0);
  });

  it("같은 건물에서 일하는 동료만 세고, 각 ±2명까지 생산·사기에 반영한다", () => {
    const s = newGame();
    const [a] = s.people,
      others = s.people.slice(1);
    const where: Record<string, number | undefined> = { [a.id]: 3 };
    for (const q of others) where[q.id] = 3;
    const chem = chemistryOf(s, where)[a.id];
    const likes = others.filter((q) => affinity(a, q) > 0).length,
      dislikes = others.filter((q) => affinity(a, q) < 0).length;
    expect(chem.likes).toHaveLength(likes);
    expect(chem.dislikes).toHaveLength(dislikes);
    expect(chem.score).toBe(Math.min(2, likes) - Math.min(2, dislikes));
    // 다른 건물 동료는 세지 않는다
    for (const q of others) where[q.id] = 4;
    expect(chemistryOf(s, where)[a.id].score).toBe(0);
  });
});
