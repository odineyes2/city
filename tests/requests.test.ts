// 세력 의뢰: 부탁이 오고, 받아서 기한 안에 납품하면 보상, 넘기면 관계가 떨어진다.
import { describe, expect, it } from "vitest";
import { advance, deserialize, dispatch, newGame, serialize } from "../src/engine";
import { REQUESTS, tickRequests } from "../src/requests";
import type { FactionRequest, GameState } from "../src/model";

function offer(s: GameState, patch: Partial<FactionRequest> = {}) {
  const r: FactionRequest = {
    id: s.nextRequest++,
    faction: s.factions[0].id,
    resource: "water",
    amount: 10,
    reward: { kind: "parts", amount: 3 },
    posted: s.hour,
    expires: s.hour + REQUESTS.offerHours,
    accepted: false,
    ...patch,
  };
  s.requests.push(r);
  return r;
}

describe("세력 의뢰", () => {
  it("접속 중에는 세력마다 하나씩 의뢰가 오고, 부재 중이나 사이가 아주 나쁜 세력은 보내지 않는다", () => {
    const s = newGame();
    s.factions[2].relation = REQUESTS.minRelation - 1;
    tickRequests(s, () => 0, true);
    expect(s.requests.map((r) => r.faction).sort()).toEqual(
      [s.factions[0].id, s.factions[1].id].sort(),
    );
    // 이미 의뢰가 있는 세력은 또 보내지 않는다
    tickRequests(s, () => 0, true);
    expect(s.requests).toHaveLength(2);
    const away = newGame();
    tickRequests(away, () => 0, false);
    expect(away.requests).toEqual([]);
  });

  it("받으면 기한이 생기고, 납품하면 자원을 내고 관계와 보상을 받는다", () => {
    let s = newGame();
    const r = offer(s);
    expect(dispatch(s, { type: "request", request: r.id, action: "deliver" }).error).toMatch(/받아들이/);
    s = dispatch(s, { type: "request", request: r.id, action: "accept" }).state;
    expect(s.requests[0].deadline).toBe(s.hour + REQUESTS.deadlineHours);
    s.resources.water = 5;
    expect(dispatch(s, { type: "request", request: r.id, action: "deliver" }).error).toMatch(/식수 10 필요/);
    s.resources.water = 30;
    const before = s.factions[0].relation;
    s = dispatch(s, { type: "request", request: r.id, action: "deliver" }).state;
    expect(s.resources.water).toBe(20);
    expect(s.parts).toBe(3);
    expect(s.factions[0].relation).toBe(before + REQUESTS.relation);
    expect(s.requests).toEqual([]);
  });

  it("설계도 보상은 설계도를 주고, 그사이 이미 얻었으면 부품으로 대신 준다", () => {
    const s = newGame();
    s.resources.food = 100;
    const a = offer(s, { resource: "food", reward: { kind: "blueprint", amount: 1, facility: "pump" }, accepted: true, deadline: 99 });
    let next = dispatch(s, { type: "request", request: a.id, action: "deliver" }).state;
    expect(next.blueprints).toEqual(["pump"]);
    s.blueprints = ["pump"];
    next = dispatch(s, { type: "request", request: a.id, action: "deliver" }).state;
    expect(next.parts).toBe(REQUESTS.duplicateParts);
  });

  it("답하지 않으면 거둬지고(관계 그대로), 받은 의뢰는 기한을 넘기거나 포기하면 관계가 떨어진다", () => {
    let s = newGame();
    const before = s.factions[0].relation;
    offer(s);
    s = advance(s, REQUESTS.offerHours, true);
    expect(s.requests.filter((r) => r.faction === s.factions[0].id && r.id === 1)).toEqual([]);
    expect(s.factions[0].relation).toBe(before);

    const t = newGame();
    const r = offer(t, { accepted: true, deadline: t.hour + 2 });
    const late = advance(t, 2, true);
    expect(late.requests.some((x) => x.id === r.id)).toBe(false);
    expect(late.factions[0].relation).toBe(before + REQUESTS.failRelation);

    const u = newGame();
    const q = offer(u, { accepted: true, deadline: u.hour + 30 });
    const quit = dispatch(u, { type: "request", request: q.id, action: "decline" }).state;
    expect(quit.factions[0].relation).toBe(before + REQUESTS.failRelation);
    const v = newGame();
    const w = offer(v);
    expect(dispatch(v, { type: "request", request: w.id, action: "decline" }).state.factions[0].relation).toBe(before);
  });

  it("의뢰는 저장에 남고, 이전 저장은 의뢰 없이 불러온다", () => {
    const s = newGame();
    offer(s, { accepted: true, deadline: 40 });
    expect(deserialize(serialize(s), Date.now(), { offline: false }).requests).toEqual(s.requests);
    const old = JSON.parse(serialize(newGame()));
    delete old.requests;
    delete old.nextRequest;
    const legacy = deserialize(JSON.stringify(old), Date.now(), { offline: false });
    expect(legacy.requests).toEqual([]);
    expect(legacy.nextRequest).toBe(1);
  });
});
