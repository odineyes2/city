// 갱단·세력에게서 되찾은 구역: 낡은 시설 즉시 가동, 전투·협상 차이, 원래 주민 신뢰와 합류, 옛 저장 이관.
import { describe, expect, it } from "vitest";
import { advance, dispatch, economy, living, newGame, serialize } from "../src/engine";
import { decodeSave } from "../src/save";
import { LIBERATION } from "../src/config";
import type { Command, GameState } from "../src/model";

function run(s: GameState, c: Command) {
  const r = dispatch(s, c);
  expect(r.error).toBeUndefined();
  return r.state;
}
/** 주사위에 지면 다시(협상 결렬은 오류가 아니라 상태만 남는다) */
function claim(s: GameState, kind: "negotiate" | "secure" = "negotiate", id = 1) {
  for (let i = 0; i < 12 && s.buildings[id].status === "discovered"; i++) s = run(s, { type: kind, building: id });
  expect(s.buildings[id].status).toBe("operating");
  return s;
}
/** 자리가 남도록 주민을 줄이고 식량·식수를 넉넉히 둔다 */
function roomy(seed = 131) {
  const s = newGame(seed);
  s.people = s.people.slice(0, 5);
  s.leader = s.people[0].id;
  s.successor = s.people[1].id;
  s.resources.food = s.resources.water = 400;
  return s;
}

describe("되찾은 구역", () => {
  it("발견 전 건물에는 원래 주민과 그 건물에 맞는 낡은 생산 시설이 있다", () => {
    const s = newGame();
    expect(s.buildings[0].locals).toBeUndefined();
    for (const b of s.buildings.slice(1)) {
      expect(b.locals!.count).toBeGreaterThanOrEqual(1);
      expect(b.locals!.count).toBeLessThanOrEqual(3);
      expect(["farm", "pump", "generator", "workshop"]).toContain(b.oldFacility);
      expect(b.allowedFacilities).toContain(b.oldFacility);
    }
    expect(s.buildings[1].oldFacility).toBe("farm"); // 옛 식료품점
    expect(s.buildings[2].oldFacility).toBe("pump"); // 빗물 집수장
  });

  it("협상은 시설 40%·신뢰 60·회수 자재 절반, 전투는 25%·신뢰 30·전부·수리 자재 더", () => {
    const base = newGame(131);
    const talk = claim(structuredClone(base), "negotiate");
    const fight = claim(structuredClone(base), "secure");
    const loot = base.buildings[1].loot, mats = base.resources.materials;
    expect(talk.buildings[1]).toMatchObject({ status: "operating", condition: 0.4 });
    expect(fight.buildings[1]).toMatchObject({ status: "operating", condition: 0.25 });
    expect(talk.buildings[1].locals!.trust).toBe(LIBERATION.negotiateTrust);
    expect(fight.buildings[1].locals!.trust).toBe(LIBERATION.battleTrust);
    expect(talk.resources.materials - mats).toBe(Math.floor(loot / 2));
    expect(fight.resources.materials - mats).toBe(loot);
    const cost = (s: GameState) => Number(/자재 -(\d+)/.exec(dispatch(s, { type: "restore", building: 1 }).state.logs[0].text)![1]);
    expect(cost(fight)).toBeGreaterThan(cost(talk));
    // 싸워서 되찾은 시설은 덜 생산한다
    const out = (s: GameState) => economy(s).facilities[1].rooms[0].output.food;
    expect(out(fight)).toBeLessThan(out(talk));
    expect(out(talk)).toBeGreaterThan(0);
  });

  it("수리 전에는 칸 개발·증축을 막고, 수리 중에는 시설이 멈춘다", () => {
    let s = claim(newGame());
    expect(dispatch(s, { type: "room", building: 1, room: 0, facility: "pump" }).error).toMatch(/수리/);
    expect(dispatch(s, { type: "expand", building: 1 }).error).toMatch(/수리/);
    s = run(s, { type: "restore", building: 1 });
    expect(economy(s).facilities[1]).toBeUndefined();
  });

  it("원래 주민은 하루마다 신뢰가 쌓이고, 70이 되면 한 명이 합류를 청한다(보급 없이, 그 건물 일꾼으로)", () => {
    let s = claim(roomy());
    const count = s.buildings[1].locals!.count;
    expect(s.buildings[1].locals!.trust).toBe(60);
    s = advance(s, 24 - (s.hour % 24));
    expect(s.buildings[1].locals!.trust).toBeGreaterThanOrEqual(66);
    for (let d = 0; d < 3 && !s.visitors.some((v) => v.from === 1); d++) s = advance(s, 24);
    const v = s.visitors.find((x) => x.from === 1)!;
    expect(v).toBeTruthy();
    expect(v.story).toContain("옛 식료품점");
    expect(v.leaves - v.arrived).toBe(LIBERATION.stay);
    const before = { ...s.resources }, trust = s.buildings[1].locals!.trust, n = living(s).length;
    s = run(s, { type: "visitor", visitor: v.id, accept: true });
    expect(living(s)).toHaveLength(n + 1);
    expect(s.resources.food).toBe(before.food);
    expect(s.buildings[1].locals!.count).toBe(count - 1);
    expect(s.buildings[1].locals!.trust).toBe(trust - LIBERATION.joinTrustCost);
    expect(s.people.at(-1)!.workplace).toEqual({ building: 1, room: 0 });
    // 저장 왕복에도 원래 주민·방문자 출신이 남는다
    expect(decodeSave(serialize(s, 1000)).buildings[1].locals).toEqual(s.buildings[1].locals);
  });

  it("원래 주민이 모두 합류하면 그 칸은 우리 일꾼 자리가 된다", () => {
    let s = claim(roomy());
    s.buildings[1].locals!.count = 0;
    const room = economy(s).facilities[1].rooms[0];
    expect(room.locals).toBeUndefined();
    expect(room.worker).not.toBeNull();
  });

  it("합류를 거절하면 신뢰가 내려가고, 식량·식수가 바닥나면 신뢰가 줄어든다", () => {
    let s = claim(roomy());
    s.buildings[1].locals!.trust = 75;
    s = advance(s, 24 - (s.hour % 24));
    const v = s.visitors.find((x) => x.from === 1)!;
    const trust = s.buildings[1].locals!.trust;
    s = run(s, { type: "visitor", visitor: v.id, accept: false });
    expect(s.buildings[1].locals!.trust).toBe(trust - LIBERATION.declinePenalty);
    const hungry = claim(roomy());
    hungry.resources.food = hungry.resources.water = 0;
    const t0 = hungry.buildings[1].locals!.trust;
    const later = advance(hungry, 24 - (hungry.hour % 24));
    expect(later.buildings[1].locals!.trust).toBeLessThan(t0 + LIBERATION.trustDaily);
  });

  it("옛 저장: 발견 건물엔 원래 주민을 넣고, 확보만 하고 복구 전이던 건물은 낡은 시설로 돌린다", () => {
    const s = newGame();
    s.buildings[5].status = "secured";
    s.buildings[5].owner = "player";
    const raw = JSON.parse(serialize(s, 1000));
    for (const b of raw.buildings) for (const k of ["locals", "condition", "oldFacility"]) delete b[k];
    const loaded = decodeSave(JSON.stringify(raw));
    expect(loaded.buildings[1].locals!.count).toBeGreaterThan(0);
    expect(loaded.buildings[5]).toMatchObject({ status: "operating", condition: 0.4, locals: { count: 0, trust: 0 } });
    expect(loaded.buildings[5].rooms).toEqual([{ facility: "workshop", build: null }]);
    expect(loaded.buildings[0].locals).toBeUndefined();
  });
});
