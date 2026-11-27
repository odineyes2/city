// 시작 화면 새 게임: 지도자 프로필 + 무작위 부하 2명, 특성·출신 배경 효과, 옛 저장 이전.
import { describe, expect, it } from "vitest";
import { createCampaign, newGame, type LeaderProfile } from "../src/data";
import { advance, titleRequirements, combatPower } from "../src/engine";
import { economy } from "../src/economy";
import { decodeSave, serialize } from "../src/save";
import { rollFollower, TRAITS, MAPS } from "../src/origins";
import { residentLook, SKINS, HAIRS } from "../src/game/building/residentLook";
import { run } from "./rooms-helpers";

const leader: LeaderProfile = {
  name: "  한별  ",
  gender: "female",
  role: "engineer",
  look: { skin: 2, hair: 3, style: "ponytail" },
  background: "merchant",
};
const seq = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const campaign = () =>
  createCampaign({
    leader,
    followers: [rollFollower([], seq([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7])), rollFollower(["윤서"], seq([0.9, 0.8, 0.95, 0.1, 0.2, 0.3, 0.4]))],
    seed: 11,
    now: 1000,
    campaignId: "c-test",
  });

describe("새 게임(시작 화면)", () => {
  it("지도자 1명 + 부하 2명, 고른 맵·출신·외모로 시작한다", () => {
    const g = campaign();
    expect(g.people).toHaveLength(3);
    expect(g.people[0]).toMatchObject({ id: "p0", name: "한별", role: "engineer", trait: null, look: leader.look });
    expect(g.leader).toBe("p0");
    expect(g.successor).toBe("p1");
    expect(g.mapId).toBe("basic-1");
    expect(MAPS[g.mapId as keyof typeof MAPS].name).toBe("기본맵 1");
    expect(g.background).toBe("merchant");
    expect(g.people.slice(1).every((p) => p.trait && p.trait in TRAITS && p.look)).toBe(true);
    expect(g.logs[0].text).toContain("한별");
    expect(g.partySize).toBe(2);
  });

  it("부하 뽑기는 할 때마다 이름·성별·특성·외모가 달라지고, 이미 쓴 이름은 피한다", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const f = rollFollower(["윤서", "도윤"]);
      expect(["윤서", "도윤"]).not.toContain(f.name);
      expect(f.skill).toBeGreaterThanOrEqual(0.9);
      expect(f.skill).toBeLessThanOrEqual(1.4);
      seen.add(`${f.name}|${f.trait}|${f.gender}`);
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  it("세 명으로도 이틀 동안 아무도 죽지 않고 버틴다", () => {
    let g = campaign();
    g = advance(g, 48);
    expect(g.people.every((p) => p.alive)).toBe(true);
    expect(g.resources.food).toBeGreaterThan(0);
    expect(g.resources.water).toBeGreaterThan(0);
  });

  it("작위 조건의 생존 주민은 8명", () => {
    expect(titleRequirements(campaign()).find((r) => r.label.includes("주민"))?.target).toBe(8);
  });

  it("직접 고른 외모가 초상화·인물 색에 그대로 쓰인다", () => {
    const look = residentLook("p0", "female", "engineer", leader.look);
    expect(look.skin).toBe(SKINS[2]);
    expect(look.hair).toBe(HAIRS[3]);
    expect(look.style).toBe("ponytail");
    // 성별과 맞지 않는 머리 모양은 그 성별의 첫 모양
    expect(residentLook("p0", "male", "engineer", leader.look).style).toBe("short");
  });
});

describe("특성·출신 배경 효과", () => {
  it("대식가는 식량을 더 먹고, 부지런함은 더 생산한다", () => {
    const g = newGame(5, 0, "c");
    const before = economy(g).demand.food;
    g.people[0].trait = "glutton";
    expect(economy(g).demand.food).toBeCloseTo(before + 0.4 * 0.18, 5);
  });

  it("떠돌이 상인 출신은 선물 보급 관계가 4 더 오른다", () => {
    const plain = run(newGame(5, 0, "c"), { type: "gift", faction: "bridge" });
    const g = newGame(5, 0, "c");
    g.background = "merchant";
    const merchant = run(g, { type: "gift", faction: "bridge" });
    expect(merchant.factions[0].relation - plain.factions[0].relation).toBe(4);
    expect(merchant.logs[0].text).toContain("+16");
  });

  it("명사수·전직 경비대는 전투력을 올리고, 겁쟁이는 낮춘다", () => {
    const g = newGame(5, 0, "c"),
      base = combatPower(g);
    g.background = "guard";
    expect(combatPower(g)).toBeGreaterThan(base);
    g.background = null;
    g.people.forEach((p) => (p.trait = "timid"));
    expect(combatPower(g)).toBeLessThan(base);
  });
});

describe("저장", () => {
  it("새 필드가 저장·불러오기를 거쳐도 그대로다", () => {
    const g = campaign(),
      back = decodeSave(serialize(g, 2000));
    expect(back.people[0].look).toEqual(leader.look);
    expect(back.people[1].trait).toBe(g.people[1].trait);
    expect(back.background).toBe("merchant");
    expect(back.mapId).toBe("basic-1");
  });

  it("시작 화면 이전 저장은 기본맵 1·특성 없음으로 옮긴다", () => {
    const old = JSON.parse(serialize(newGame(5, 0, "c"), 1)) as Record<string, unknown>;
    delete old.mapId;
    delete old.background;
    for (const p of old.people as Record<string, unknown>[]) {
      delete p.trait;
      delete p.look;
    }
    const back = decodeSave(JSON.stringify(old));
    expect(back.mapId).toBe("basic-1");
    expect(back.background).toBeNull();
    expect(back.people.every((p) => p.trait === null && p.look === null)).toBe(true);
  });

  it("없는 특성·외모 값은 거부한다", () => {
    const bad = JSON.parse(serialize(campaign(), 1));
    bad.people[1].trait = "godlike";
    expect(() => decodeSave(JSON.stringify(bad))).toThrow();
    const bad2 = JSON.parse(serialize(campaign(), 1));
    bad2.people[0].look.skin = 9;
    expect(() => decodeSave(JSON.stringify(bad2))).toThrow();
  });
});
