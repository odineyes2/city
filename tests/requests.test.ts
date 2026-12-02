// 술집 의뢰: 술집이 열려야 픽서가 매일 아침 게시판에 의뢰를 걸고, 플레이어가 골라 받는다.
import { describe, expect, it } from "vitest";
import { advance, deserialize, dispatch, economy, newGame, serialize } from "../src/engine";
import {
  contractSlots,
  REQUESTS,
  refreshBoard,
  tavernLevel,
  tavernOpen,
  tickRequests,
} from "../src/requests";
import type { FactionRequest, GameState } from "../src/model";
import { operate } from "./rooms-helpers";

/** 골목 정비소(모든 시설 가능)에 술집 칸을 지어 술집을 연다(알코올은 조금: 게시판 기본 수) */
const withTavern = (s: GameState = newGame()) => {
  operate(s, 5, ["tavern", "housing"]);
  s.alcohol = 1;
  return s;
};

function posted(s: GameState, patch: Partial<FactionRequest> = {}) {
  const r: FactionRequest = {
    id: s.nextRequest++,
    faction: s.factions[0].id,
    kind: "deliver",
    resource: "water",
    amount: 10,
    reward: { kind: "parts", amount: 3 },
    posted: s.hour,
    expires: s.hour + 24,
    accepted: false,
    ...patch,
  };
  s.board.push(r);
  return r;
}

describe("술집 의뢰", () => {
  it("술집은 술집 칸(증류 노트·화학 창고 필요)이나 시장 건물로 열리고, 닫혀 있으면 의뢰가 걸리지 않는다", () => {
    const s = newGame();
    expect(tavernOpen(s)).toBe(false);
    tickRequests(s, () => 0, true);
    expect(s.board).toEqual([]);
    // 화학 창고·술집은 증류 노트가 있어야 짓고, 술집은 완공된 화학 창고도 있어야 한다
    const t = operate(newGame(), 5, [null, null]);
    expect(dispatch(t, { type: "room", building: 5, room: 0, facility: "chemlab" }).error).toMatch(/증류 노트/);
    t.items = ["distill-note"];
    expect(dispatch(t, { type: "room", building: 5, room: 0, facility: "tavern" }).error).toMatch(/화학 창고를 먼저/);
    t.buildings[5].rooms[1].facility = "chemlab";
    expect(dispatch(t, { type: "room", building: 5, room: 0, facility: "tavern" }).error).toBeUndefined();
    // 시장 건물(교각 시장)을 확보·복구하면 열린다
    const m = newGame();
    const market = m.buildings.find((b) => b.type === "market")!;
    operate(m, market.id, [null, null]);
    expect(tavernLevel(m)).toBe(1);
  });

  it("열리면 바로 게시판이 걸리고, 그 뒤로는 매일 아침 6시에만 바뀐다", () => {
    const s = withTavern();
    const out = tickRequests(s, () => 0.3, true);
    expect(s.board.length).toBe(REQUESTS.boardBase);
    expect(out.some((t) => t.includes("술집이 열렸습니다"))).toBe(true);
    const first = s.board.map((r) => r.id);
    s.hour = s.boardDay * 24 + 20; // 같은 날 저녁: 그대로
    tickRequests(s, () => 0.3, true);
    expect(s.board.map((r) => r.id)).toEqual(first);
    s.hour = (s.boardDay + 1) * 24 + REQUESTS.refreshHour; // 다음 날 아침
    tickRequests(s, () => 0.3, true);
    expect(s.board.map((r) => r.id)).not.toEqual(first);
  });

  it("납품 의뢰를 받아 기한 안에 납품하면 보상·관계·평판이 오른다", () => {
    let s = withTavern();
    const r = posted(s);
    s = dispatch(s, { type: "request", request: r.id, action: "accept" }).state;
    expect(s.board).toEqual([]);
    expect(s.requests[0].deadline).toBe(s.hour + REQUESTS.deadlineHours);
    s.resources.water = 5;
    expect(dispatch(s, { type: "request", request: r.id, action: "deliver" }).error).toMatch(/식수 10 필요/);
    s.resources.water = 30;
    const before = s.factions[0].relation;
    s = dispatch(s, { type: "request", request: r.id, action: "deliver" }).state;
    expect(s.resources.water).toBe(20);
    expect(s.parts).toBe(3);
    expect(s.factions[0].relation).toBe(before + REQUESTS.relation);
    expect(s.fixerRep).toBe(REQUESTS.successRep);
  });

  it("동시에 받는 의뢰는 술집 단계만큼이고, 술집이 닫혀 있으면 받을 수 없다", () => {
    const s = withTavern();
    expect(contractSlots(s)).toBe(1);
    const a = posted(s),
      b = posted(s);
    const next = dispatch(s, { type: "request", request: a.id, action: "accept" }).state;
    expect(dispatch(next, { type: "request", request: b.id, action: "accept" }).error).toMatch(/동시에 받을 수 있는 의뢰는 1건/);
    next.buildings[5].rooms[0].level = 2;
    expect(contractSlots(next)).toBe(2);
    const closed = newGame();
    const c = posted(closed);
    expect(dispatch(closed, { type: "request", request: c.id, action: "accept" }).error).toMatch(/술집이 열려/);
  });

  it("파견 의뢰는 역할이 맞는 주민을 골라 보내고, 그동안 일에서 빠지며 돌아오면 성공한다", () => {
    let s = withTavern();
    const guard = s.people.find((p) => p.alive && p.role === "guard" && p.id !== s.leader)!;
    const other = s.people.find((p) => p.alive && p.role !== "guard")!;
    const r = posted(s, { kind: "dispatch", role: "guard", count: 1, hours: 8 });
    expect(dispatch(s, { type: "request", request: r.id, action: "accept", people: [other.id] }).error).toMatch(/아닙니다/);
    s = dispatch(s, { type: "request", request: r.id, action: "accept", people: [guard.id] }).state;
    expect(economy(s).assignments[guard.id]).toBeNull();
    expect(economy(s).jobs[guard.id]).toMatch(/파견 중/);
    expect(dispatch(s, { type: "request", request: r.id, action: "decline" }).error).toMatch(/돌아올 때까지/);
    s = advance(s, 8);
    expect(s.requests).toEqual([]);
    expect(s.parts).toBe(3);
    expect(economy(s).jobs[guard.id]).not.toMatch(/파견 중/);
  });

  it("납품 기한을 넘기거나 포기하면 관계·평판이 떨어지고, 기한 12시간 전에 알려 준다", () => {
    const s = withTavern();
    s.fixerRep = 5;
    const before = s.factions[0].relation;
    const r = posted(s);
    let t = dispatch(s, { type: "request", request: r.id, action: "accept" }).state;
    t.hour = t.requests[0].deadline! - REQUESTS.warnHours;
    expect(tickRequests(t, () => 0.9, true).some((x) => x.includes("남았습니다"))).toBe(true);
    t.hour = t.requests[0].deadline!;
    tickRequests(t, () => 0.9, true);
    expect(t.requests).toEqual([]);
    expect(t.factions[0].relation).toBe(before + REQUESTS.failRelation);
    expect(t.fixerRep).toBe(5 + REQUESTS.failRep);
    const u = withTavern();
    const q = posted(u);
    t = dispatch(u, { type: "request", request: q.id, action: "accept" }).state;
    t = dispatch(t, { type: "request", request: q.id, action: "decline" }).state;
    expect(t.factions[0].relation).toBe(before + REQUESTS.failRelation);
  });

  it("평판이 오르면 게시판 의뢰가 늘어난다", () => {
    const s = withTavern();
    s.fixerRep = 10;
    refreshBoard(s, () => 0.3);
    expect(s.board.length).toBe(REQUESTS.boardBase + 2);
  });

  it("게시판·진행 중 의뢰·평판은 저장에 남고, 이전 저장의 안 받은 세력 의뢰는 버린다", () => {
    const s = withTavern();
    posted(s);
    s.fixerRep = 4;
    s.boardDay = 0;
    const loaded = deserialize(serialize(s), Date.now(), { offline: false });
    expect(loaded.board).toEqual(s.board);
    expect(loaded.fixerRep).toBe(4);
    const old = JSON.parse(serialize(newGame()));
    delete old.board;
    delete old.boardDay;
    delete old.fixerRep;
    old.requests = [
      { id: 1, faction: "bridge", resource: "food", amount: 5, reward: { kind: "parts", amount: 1 }, posted: 0, expires: 9, accepted: false },
      { id: 2, faction: "bridge", resource: "food", amount: 5, reward: { kind: "parts", amount: 1 }, posted: 0, expires: 9, accepted: true, deadline: 30 },
    ];
    old.nextRequest = 3;
    const legacy = deserialize(JSON.stringify(old), Date.now(), { offline: false });
    expect(legacy.requests.map((r) => r.id)).toEqual([2]);
    expect(legacy.board).toEqual([]);
    expect(legacy.boardDay).toBe(-1);
  });
});
