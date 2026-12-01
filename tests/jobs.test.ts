import { describe, expect, it } from "vitest";
import { newGame, tickWork } from "../src/engine";
import { expandQuote, restoreQuote, roomQuote } from "../src/buildings";
import { crewFactor, findJob, remainingMs } from "../src/jobs";
import { JOBS } from "../src/config";
import { operate, run, withPump } from "./rooms-helpers";

describe("실제 시간 공사", () => {
  it("가장 빠른 공사도 최대 인원으로 30초 이상, 인원이 늘수록 빨라진다", () => {
    const s = operate(newGame(), 1, [null, null]);
    const quotes = [
      roomQuote(s.buildings[1], 0, "farm"),
      restoreQuote(s.buildings[5]),
      expandQuote(s, s.buildings[1]),
    ];
    for (const q of quotes) {
      expect(q.ms / crewFactor(q.crew)).toBeGreaterThanOrEqual(JOBS.minMs);
      for (let n = 2; n <= q.crew; n++)
        expect(q.ms / crewFactor(n)).toBeLessThan(q.ms / crewFactor(n - 1));
    }
  });
  it("높이 올릴수록 증축은 시간·하루 단위로 길어지고 배정 한도도 늘어난다", () => {
    const s = operate(newGame(), 1, ["farm", "farm"]),
      b = s.buildings[1];
    b.level = 5;
    const mid = expandQuote(s, b);
    b.level = 8;
    const late = expandQuote(s, b);
    expect(mid.ms).toBeGreaterThan(60 * 60_000);
    expect(late.ms).toBeGreaterThan(20 * 60 * 60_000);
    expect(late.crew).toBeGreaterThan(mid.crew);
  });
  it("공사는 게임 배속이 아니라 실제 시간으로 끝나고, 일시정지 중에는 멈춘다", () => {
    let s = withPump(operate(newGame(), 1, [null, null]));
    s.clock.speed = 1;
    const t0 = 1_000_000;
    s = run(s, { type: "room", building: 1, room: 0, facility: "farm", crew: ["p1"], at: t0 });
    const ref = findJob(s, 1, 0)!,
      left = remainingMs(s, ref, t0);
    expect(left).toBeCloseTo(ref.job.durationMs!, 3);
    expect(tickWork(s, t0 + left - 6000).buildings[1].rooms[0].build).not.toBeNull();
    expect(tickWork(s, t0 + left + 10).buildings[1].rooms[0].facility).toBe("farm");
    // 멈춘 동안은 진행하지 않는다
    const paused = run(s, { type: "speed", speed: 0, at: t0 });
    expect(tickWork(paused, t0 + left * 10)).toBe(paused);
  });
});
