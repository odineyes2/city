// 증류 노트·화학 창고·합성 알코올: 도서관·연구소·의원 탐사 → 노트 → 화학 창고가 알코올 → 술집 게시판이 는다.
import { describe, expect, it } from "vitest";
import { advance, deserialize, economy, newGame, serialize } from "../src/engine";
import { DISTILL_NOTE, expeditionPreview, returnExpeditions, upgradeBlocker } from "../src/progression";
import { ALCOHOL, REQUESTS, refreshBoard } from "../src/requests";
import type { GameState } from "../src/model";
import { operate } from "./rooms-helpers";

const site = (s: GameState, type: string) => {
  const b = s.buildings.find((x) => x.type === type)!;
  b.status = "discovered";
  b.owner = null;
  return b;
};

describe("증류 노트", () => {
  it("도서관·연구소·의원의 첫 탐사에서 반드시 나오고, 다른 곳에서는 나오지 않는다", () => {
    const s = newGame();
    const library = site(s, "library"),
      store = site(s, "store");
    expect(expeditionPreview(s, library, 1).note).toBe(1);
    expect(expeditionPreview(s, store, 1).note).toBe(0);
    const who = s.people.find((p) => p.alive && p.id !== s.leader)!.id;
    s.expeditions.push({ id: s.nextExpedition++, building: library.id, people: [who], departed: 0, returns: 0 });
    const out = returnExpeditions(s, () => 0.5);
    expect(s.items).toContain(DISTILL_NOTE);
    expect(out[0]).toContain("증류 노트");
    // 이미 있으면 더 나오지 않는다
    expect(expeditionPreview(s, site(s, "lab"), 1).note).toBe(0);
  });

  it("화학 창고·술집 업그레이드는 설계도 대신 증류 노트가 있어야 한다", () => {
    const s = operate(newGame(), 5, ["chemlab", "tavern"]);
    expect(upgradeBlocker(s, s.buildings[5], 0)).toMatch(/증류 노트/);
    s.items = [DISTILL_NOTE];
    expect(upgradeBlocker(s, s.buildings[5], 0)).toBeNull();
  });

  it("이전 저장에서 술집 설계도를 얻었으면 증류 노트로 바꿔 불러온다", () => {
    const old = JSON.parse(serialize(newGame()));
    old.blueprints = ["tavern", "farm"];
    delete old.items;
    delete old.alcohol;
    const loaded = deserialize(JSON.stringify(old), Date.now(), { offline: false });
    expect(loaded.blueprints).toEqual(["farm"]);
    expect(loaded.items).toEqual([DISTILL_NOTE]);
    expect(loaded.alcohol).toBe(0);
  });
});

describe("화학 창고와 합성 알코올", () => {
  it("기술 주민이 일하면 알코올을 만들고, 시간이 흐르면 쌓이되 상한이 있다", () => {
    let s = operate(newGame(), 5, ["chemlab", "housing"]);
    const flow = economy(s);
    const room = flow.facilities[5].rooms.find((r) => r.room === 0)!;
    expect(room.worker).not.toBeNull();
    expect(flow.alcohol).toBeGreaterThan(0);
    s = advance(s, 4);
    expect(s.alcohol).toBeGreaterThan(0);
    s.alcohol = ALCOHOL.max;
    s = advance(s, 2);
    expect(s.alcohol).toBe(ALCOHOL.max);
  });

  it("술집 게시판: 알코올이 넉넉하면 의뢰가 더 걸리고 그만큼 쓰며, 없으면 손님이 적어 하나 준다", () => {
    const s = operate(newGame(), 5, ["tavern", "chemlab"]);
    s.alcohol = 0;
    refreshBoard(s, () => 0.3);
    expect(s.board.length).toBe(REQUESTS.boardBase - 1);
    s.alcohol = 20;
    refreshBoard(s, () => 0.3);
    expect(s.board.length).toBe(REQUESTS.boardBase + 2);
    expect(s.alcohol).toBe(20 - 2 * ALCOHOL.perPosting);
    s.alcohol = 5;
    refreshBoard(s, () => 0.3);
    expect(s.board.length).toBe(REQUESTS.boardBase);
    expect(s.alcohol).toBe(5);
  });

  it("알코올과 물건은 저장에 남는다", () => {
    const s = newGame();
    s.alcohol = 12.5;
    s.items = [DISTILL_NOTE];
    const loaded = deserialize(serialize(s), Date.now(), { offline: false });
    expect(loaded.alcohol).toBe(12.5);
    expect(loaded.items).toEqual([DISTILL_NOTE]);
  });
});
