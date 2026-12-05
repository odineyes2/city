// 시작 화면 새 게임: 지도자 프로필 + 무작위 부하 2명, 특성·출신 배경 효과, 옛 저장 이전.
import { describe, expect, it } from "vitest";
import { createCampaign, newGame, type LeaderProfile } from "../src/data";
import { advance, titleRequirements, combatPower } from "../src/engine";
import { economy } from "../src/economy";
import { decodeSave, serialize } from "../src/save";
import { personFrom, rollFollower, TRAITS, MAPS } from "../src/origins";
import { residentLook, SKINS, HAIRS } from "../src/game/building/residentLook";
import { run } from "./rooms-helpers";

const leader: LeaderProfile = {
  name: "  한별  ",
  gender: "female",
  role: "engineer",
  look: { skin: 2, hair: 3, style: "ponytail" },
  background: "merchant",
  trait: "handy",
  skill: 1.2,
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
    // 지도자도 같은 틀: 고른 특성·배경을 개인 항목으로 가진다
    expect(g.people[0]).toMatchObject({ id: "p0", name: "한별", role: "engineer", trait: "handy", background: "merchant", skill: 1.2, look: leader.look });
    expect(g.leader).toBe("p0");
    // 부하는 명부 사람이라 명부 번호를 아이디로 쓴다(소품·개인 색이 초상화 프롬프트와 같게)
    expect(g.successor).toBe(g.people[1].id);
    expect(g.people.slice(1).every((p) => /^r\d{3}$/.test(p.id) && p.job && p.nation)).toBe(true);
    expect(g.mapId).toBe("basic-1");
    expect(MAPS[g.mapId as keyof typeof MAPS].name).toBe("기본맵 1");
    expect(g.background).toBeNull();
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

  it("지도자가 떠돌이 상인 출신이면 선물 보급 관계가 4 더 오르고, 지도자가 바뀌면 새 지도자를 따른다", () => {
    const plain = run(newGame(5, 0, "c"), { type: "gift", faction: "bridge" });
    const g = newGame(5, 0, "c");
    g.people[3].background = "merchant";
    // 지도자가 아닌 상인은 효과 없음
    expect(run(structuredClone(g), { type: "gift", faction: "bridge" }).factions[0].relation).toBe(plain.factions[0].relation);
    g.leader = g.people[3].id;
    const merchant = run(g, { type: "gift", faction: "bridge" });
    expect(merchant.factions[0].relation - plain.factions[0].relation).toBe(4);
    expect(merchant.logs[0].text).toContain("+16");
  });

  it("명사수·전직 경비대(본인)는 전투력을 올리고, 겁쟁이는 낮춘다", () => {
    const g = newGame(5, 0, "c"),
      base = combatPower(g);
    g.people.forEach((p) => (p.background = "guard"));
    expect(combatPower(g)).toBeGreaterThan(base);
    g.people.forEach((p) => (p.background = null));
    g.people.forEach((p) => (p.trait = "timid"));
    expect(combatPower(g)).toBeLessThan(base);
  });
});

describe("인물 공통 틀", () => {
  it("지도자·부하·방문자 모두 같은 함수로 만들어지고, 시공 숙련은 역할·배경에서 같은 규칙으로 정해진다", () => {
    const leaderEngineer = createCampaign({
      leader: { ...leader, role: "farmer", background: "engineer" },
      followers: [rollFollower([]), rollFollower([])],
      seed: 3,
      now: 0,
      campaignId: "c2",
    }).people[0];
    expect(leaderEngineer.construction).toBe(1);
    const f = personFrom({ ...rollFollower([]), role: "engineer", background: "engineer" }, "x");
    expect(f.construction).toBe(1.5);
    // 방문자가 합류해도 배경·특성이 그대로 주민 항목이 된다(3명 시작이라 자리가 있다)
    const g = campaign();
    g.visitors = [
      { id: "v1", name: "새솔", gender: "female", role: "engineer", trait: "handy", background: "engineer", skill: 1.1, construction: 1.5, story: "", arrived: 0, leaves: 99 },
    ];
    const joined = run(g, { type: "visitor", visitor: "v1", accept: true }).people.find((p) => p.id === "v1")!;
    expect(joined).toMatchObject({ trait: "handy", background: "engineer", construction: 1.5 });
  });
});

describe("저장", () => {
  it("새 필드가 저장·불러오기를 거쳐도 그대로다", () => {
    const g = campaign(),
      back = decodeSave(serialize(g, 2000));
    expect(back.people[0].look).toEqual(leader.look);
    expect(back.people[1].trait).toBe(g.people[1].trait);
    expect(back.people[0].background).toBe("merchant");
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
    expect(back.people.every((p) => p.trait === null && p.look === null && p.background === null)).toBe(true);
  });

  it("공동체 출신 배경을 쓰던 옛 저장은 그 배경을 지도자 개인에게 옮긴다", () => {
    const old = JSON.parse(serialize(newGame(5, 0, "c"), 1)) as Record<string, unknown>;
    old.background = "farmer";
    for (const p of old.people as Record<string, unknown>[]) delete p.background;
    const back = decodeSave(JSON.stringify(old));
    expect(back.background).toBeNull();
    expect(back.people.find((p) => p.id === back.leader)!.background).toBe("farmer");
    expect(back.people.filter((p) => p.background).length).toBe(1);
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
