import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine";
import { nameWithTitles, titlesOf } from "../src/titles";

describe("주민 직책 뱃지", () => {
  it("지도자에게만 지도자 직책이 붙고, 계승하면 새 지도자로 옮겨 간다", () => {
    const s = newGame();
    const leader = s.people.find((p) => p.id === s.leader)!,
      other = s.people.find((p) => p.id !== s.leader)!;
    expect(titlesOf(s, leader).map((t) => t.id)).toEqual(["leader"]);
    expect(titlesOf(s, other)).toEqual([]);
    expect(nameWithTitles(s, leader)).toBe(`${leader.name} · 지도자`);
    expect(nameWithTitles(s, other)).toBe(other.name);
    s.leader = other.id;
    expect(titlesOf(s, other.id).map((t) => t.id)).toEqual(["leader"]);
    expect(titlesOf(s, leader)).toEqual([]);
  });
});
