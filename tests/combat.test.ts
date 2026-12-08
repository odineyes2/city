import { describe, expect, it } from "vitest";
import { battleSides, dispatch, newGame } from "../src/engine";
import {
  alive,
  createBattle,
  estimateWin,
  outcomeOf,
  runToEnd,
  step,
  targetsFor,
  unitOf,
  usable,
  type AllyInput,
  type EnemyInput,
} from "../src/combat/battle";
import { ALL_JOB_KITS, CLASS_INFO, kitOf, openClasses } from "../src/combat/kit";
import { JOBS } from "../src/roster";

const g = newGame(131);
const sides = battleSides(g, g.buildings[1]);
const grunts = (n: number, power: number, style = "근접"): EnemyInput[] =>
  Array.from({ length: n }, () => ({ name: "갱단원", title: "갱단원", style, rank: "grunt", power }));

describe("전투 구성", () => {
  it("명부의 모든 직업이 계열·포지션·아이템·기술 4개(기본기·기술 둘·필살기)를 가진다", () => {
    for (const job of Object.keys(JOBS)) {
      expect(ALL_JOB_KITS[job], job).toBeTruthy();
      const k = kitOf({ job, role: "guard" });
      expect(k.skills).toHaveLength(4);
      expect(k.skills.filter((s) => s.ultimate)).toHaveLength(1);
      expect(k.item.name.length).toBeGreaterThan(0);
    }
    const positions = new Set(Object.values(ALL_JOB_KITS).map((k) => k.position));
    expect([...positions].sort()).toEqual(["dealer", "healer", "tank"]);
  });
  it("직업군 9개(갱은 직업군이 아니라 소속)를 정의하고, 기본맵 1에는 솔로·넷러너·테키만 열려 있으며 명부 직업은 모두 열린 직업군에 속한다", () => {
    expect(Object.keys(CLASS_INFO)).toHaveLength(9);
    expect(openClasses("basic-1").sort()).toEqual(["netrunner", "solo", "tech"]);
    for (const job of Object.keys(JOBS)) expect(openClasses("basic-1")).toContain(kitOf({ job, role: "guard" }).cls);
    for (const c of openClasses("basic-1")) expect(CLASS_INFO[c].passive).toBeTruthy();
  });
  it("직업이 없는 옛 주민도 게임 역할로 구성을 받는다", () => {
    expect(kitOf({ job: undefined, role: "farmer" }).position).toBe("healer");
  });
});

describe("턴제 전투 규칙", () => {
  it("같은 씨앗이면 같은 결과", () => {
    const a = createBattle(sides.allies, sides.enemies, 42),
      b = createBattle(sides.allies, sides.enemies, 42);
    runToEnd(a);
    runToEnd(b);
    expect(outcomeOf(a)).toEqual(outcomeOf(b));
  });
  it("우리 편 차례에는 멈춰서 기술을 기다리고, 고르면 쓴다", () => {
    const s = createBattle(sides.allies, sides.enemies, 7);
    for (let i = 0; i < 40 && !s.waiting; i++) step(s);
    expect(s.waiting).toBeTruthy();
    const u = unitOf(s, s.waiting!);
    const basic = usable(s, u)[0];
    const target = targetsFor(s, u, basic)[0].key;
    const ev = step(s, { choice: { skill: basic.id, target } });
    expect(ev.some((e) => e.t === "act" && e.unit === u.key)).toBe(true);
    expect(s.waiting).toBeNull();
  });
  it("필살기는 기세 100이 있어야 쓸 수 있다", () => {
    const s = createBattle(sides.allies, sides.enemies, 3);
    const u = s.units[0];
    expect(usable(s, u).some((k) => k.ultimate)).toBe(false);
    s.gauge.ally = 100;
    expect(usable(s, u).some((k) => k.ultimate)).toBe(true);
  });
  it("도발 중인 상대가 있으면 한 명을 겨누는 기술은 그 상대만 고를 수 있다", () => {
    const s = createBattle(sides.allies, grunts(3, 8), 5);
    const foes = alive(s, "enemy");
    foes[1].status.taunt = 2;
    const u = s.units[0];
    expect(targetsFor(s, u, u.skills[0]).map((t) => t.key)).toEqual([foes[1].key]);
  });
  it("전투력이 셀수록 자동 승률이 오르고, 비슷하면 반반 근처다", () => {
    const team: AllyInput[] = sides.allies;
    const ours = team.reduce((n, a) => n + a.power, 0);
    const at = (r: number) => estimateWin(team, grunts(3, Math.round((ours * r) / 3)), 11, 80);
    const strong = at(0.6), even = at(1), weak = at(1.6);
    expect(strong).toBeGreaterThan(even);
    expect(even).toBeGreaterThan(weak);
    expect(even).toBeGreaterThan(0.25);
    expect(even).toBeLessThan(0.8);
  });
});

describe("전투 결과를 엔진에 넘기기", () => {
  it("이기면 확보, 남은 체력만큼 다치고, 아무도 쓰러지지 않은 넉넉한 승리는 대승(20)", () => {
    const team = sides.allies.map((a) => a.person.id);
    const won = dispatch(g, { type: "secure", building: 1, team, result: { won: true, rounds: 3, units: team.map((id) => ({ id, hp: 0.9 })) } }).state!;
    expect(won.buildings[1].owner).toBe("player");
    expect(won.lastCheck!.battle).toEqual({ rounds: 3, down: 0, perfect: true });
    expect(won.lastCheck!.die).toBe(20);
    const before = g.people.find((p) => p.id === team[0])!.health;
    expect(won.people.find((p) => p.id === team[0])!.health).toBeGreaterThan(before - 10);
  });
  it("지면 확보하지 못하고, 쓰러진 출전자는 크게 다친다", () => {
    const team = sides.allies.map((a) => a.person.id);
    const lost = dispatch(g, { type: "secure", building: 1, team, result: { won: false, rounds: 5, units: team.map((id, i) => ({ id, hp: i === 0 ? 0 : 0.4 })) } }).state!;
    expect(lost.buildings[1].owner).not.toBe("player");
    expect(lost.lastCheck!.battle!.down).toBe(1);
    const p0 = g.people.find((p) => p.id === team[0])!, after = lost.people.find((p) => p.id === team[0])!;
    expect(p0.health - after.health).toBeGreaterThanOrEqual(45);
  });
});

import { decodeSave, serialize } from "../src/save";
import { rosterById } from "../src/roster";
describe("없어진 직업 이관", () => {
  it("옛 저장의 지하 격투사(brawler)는 지금 명부 직업으로 바뀌고, 명부 밖 사람은 직업 없음", () => {
    const s = newGame(131);
    const raw = JSON.parse(serialize(s));
    const body = raw.state ?? raw;
    body.people[0].job = "brawler";
    body.people[1].job = "brawler";
    const loaded = decodeSave(JSON.stringify(raw));
    for (const i of [0, 1]) {
      const p = loaded.people[i];
      expect(p.job).toBe(rosterById(p.id)?.job);
    }
  });
});

import { ALL_ROSTER, GANG_POOL, pickRoster, ROSTER } from "../src/roster";
describe("갱단 풀", () => {
  it("현역 갱단원은 따로 두고 게임에 나오는 명부·뽑기에서 빠진다(초상화·아이디로는 찾을 수 있다)", () => {
    expect(GANG_POOL.map((e) => e.name).sort()).toEqual(["타일러", "태오"]);
    expect(GANG_POOL.every((e) => e.affiliation === "rust-crows")).toBe(true);
    expect(ROSTER.length + GANG_POOL.length).toBe(ALL_ROSTER.length);
    const gangIds = new Set(GANG_POOL.map((e) => e.id));
    expect(ROSTER.some((e) => gangIds.has(e.id))).toBe(false);
    for (let i = 0; i < 200; i++) {
      const e = pickRoster({ ids: [] }, () => (i + 0.5) / 200);
      expect(gangIds.has(e!.id)).toBe(false);
    }
    expect(rosterById(GANG_POOL[0].id)?.name).toBe(GANG_POOL[0].name);
  });
  it("펠릭스는 바운서(솔로·탱커)로 일반 명부에 있다", () => {
    const f = ROSTER.find((e) => e.name === "펠릭스")!;
    expect(f.job).toBe("bouncer");
    expect(kitOf(f).cls).toBe("solo");
    expect(kitOf(f).position).toBe("tank");
  });
});

import { BACKGROUND_IDS, personFrom } from "../src/origins";
import { negotiationOdds } from "../src/engine";
describe("전직 갱단원", () => {
  it("준호·파올로는 전직 갱단원(스트리트 갱)으로 일반 명부에 있고, 무작위 출신으로는 나오지 않는다", () => {
    for (const n of ["준호", "파올로"]) {
      const e = ROSTER.find((x) => x.name === n)!;
      expect(e.background).toBe("gang");
      expect(e.formerGang).toBe("스트리트 갱");
    }
    expect(BACKGROUND_IDS).not.toContain("gang");
  });
  it("합류할 때 사기 -10, 갱단 건물 협상 보정 +2", () => {
    const e = ROSTER.find((x) => x.name === "준호")!;
    const p = personFrom({ ...e, look: e.look }, e.id, { morale: 70 });
    expect(p.morale).toBe(60);
    const s = newGame(131);
    const before = negotiationOdds(s, s.buildings[1]);
    s.people.push(personFrom({ ...e, look: e.look }, e.id));
    const after = negotiationOdds(s, s.buildings[1]);
    expect(after.ours.some((r) => r.label === "전직 갱단원" && r.value === 2)).toBe(true);
    expect(after.mod).toBeGreaterThanOrEqual(before.mod + 1);
  });
});

import { inPosition, lineOf, MOVE_FRONT, moves, rankOf, skillRanks } from "../src/combat/battle";
describe("대열(자리 1~4) 규칙", () => {
  const team = (jobs: string[]): AllyInput[] => jobs.map((job, i) => ({ ...sides.allies[0], person: { ...sides.allies[0].person, id: `t${i}`, job }, power: 10 }));
  it("처음 대열은 탱커·근접이 앞, 원거리·힐러가 뒤", () => {
    const s = createBattle(team(["sniper", "hydro", "bodyguard", "guide"]), grunts(3, 8), 1);
    expect(lineOf(s, "ally").map((u) => u.range)).toEqual(["melee", "melee", "mid", "ranged"]);
    expect(lineOf(s, "ally")[0].position).toBe("tank");
  });
  it("근접 기술은 앞 두 자리에서만, 앞 두 자리 상대에게만(기본기는 셋째 자리까지)", () => {
    const s = createBattle(team(["bodyguard", "guide", "scrap", "sniper"]), grunts(4, 8), 2);
    const third = lineOf(s, "ally")[2];
    expect(rankOf(s, third)).toBe(3);
    expect(third.range).toBe("melee");
    expect(inPosition(s, third, third.skills[0])).toBe(true);
    const special = third.skills.find((k, i) => i > 0 && !k.ultimate && (k.target === "enemy" || k.target === "enemies"))!;
    expect(inPosition(s, third, special)).toBe(false);
    const front = lineOf(s, "ally")[0];
    const reach = targetsFor(s, front, front.skills[0]).map((t) => rankOf(s, t));
    expect(reach.every((r) => r <= 2)).toBe(true);
    expect(skillRanks(front, front.skills.find((k) => k.ultimate)!).use).toEqual([1, 2, 3, 4]);
  });
  it("자리 바꾸기는 앞사람과 자리를 맞바꾸고, 쓰러지면 뒷사람이 앞으로 당겨진다", () => {
    const s = createBattle(team(["bodyguard", "guide", "hydro", "sniper"]), grunts(3, 8), 3);
    const second = lineOf(s, "ally")[1];
    s.waiting = second.key;
    expect(moves(s, second)).toEqual([-1, 1]);
    const ev = step(s, { choice: { skill: MOVE_FRONT, target: null } });
    expect(ev.some((e) => e.t === "move")).toBe(true);
    expect(rankOf(s, second)).toBe(1);
    const back = lineOf(s, "ally")[3];
    lineOf(s, "ally")[2].hp = 0;
    expect(rankOf(s, back)).toBe(3);
  });
});
