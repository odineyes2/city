// 성장 순환: 폐허 탐사 → 부품·설계도 → 칸 시설 업그레이드.
import { describe, expect, it } from "vitest";
import { advance, capacity, deserialize, dispatch, economy, newGame, serialize } from "../src/engine";
import { EXPEDITION, LEVELS, expeditionPreview, returnExpeditions, upgradeQuote } from "../src/progression";
import { SITE_RECOVERY_HOURS, siteById, siteVisits } from "../src/sites";
import type { GameState } from "../src/model";
import { finishWork, operate, run } from "./rooms-helpers";

const healthy = (s: GameState, n: number) =>
  s.people.filter((p) => p.alive && p.id !== s.leader && p.health >= 40 && p.injury < 50).slice(0, n).map((p) => p.id);

describe("도시 밖 탐사", () => {
  it("탐사대는 보급을 내고 떠나며, 다녀오는 동안 일하지 않고, 돌아오면 부품·첫 설계도를 얻는다", () => {
    let s = newGame();
    const ids = healthy(s, 2);
    s.resources.food = 50;
    s.resources.water = 50;
    s = run(s, { type: "expedition", site: "reservoir", people: ids });
    expect(s.resources.food).toBe(50 - EXPEDITION.food * 2);
    expect(s.expeditions).toHaveLength(1);
    const flow = economy(s);
    for (const id of ids) {
      expect(flow.assignments[id]).toBeNull();
      expect(flow.jobs[id]).toMatch(/탐사 중 · 댐 뒤 저수지/);
    }
    // 같은 곳에 또 보낼 수 없다
    expect(dispatch(s, { type: "expedition", site: "reservoir", people: healthy(s, 4).slice(2) }).error).toMatch(/이미 탐사대/);
    const hours = s.expeditions[0].returns - s.hour;
    expect(hours).toBe(siteById("reservoir")!.hours);
    s = advance(s, hours);
    expect(s.expeditions).toEqual([]);
    expect(s.parts).toBeGreaterThan(0);
    // 첫 탐사는 설계도를 반드시 하나 찾고, 저수지에서는 정수 설계도가 나온다
    expect(s.blueprints).toEqual(["pump"]);
    expect(siteVisits(s, "reservoir")).toBe(1);
    expect(s.reports?.[0]).toMatchObject({ kind: "expedition", site: "reservoir" });
  });

  it("같은 곳을 다시 뒤지면 덜 나오지만 며칠 지나면 다시 차오르고, 위험한 곳은 다칠 수 있다", () => {
    const s = newGame();
    s.blueprints = ["farm"];
    const site = siteById("landfill")!,
      first = expeditionPreview(s, site, 3);
    s.siteVisits = { landfill: { n: 2, at: s.hour } };
    const again = expeditionPreview(s, site, 3);
    expect(again.parts).toBeLessThan(first.parts);
    expect(again.materials).toBeLessThan(first.materials);
    expect(again.blueprint).toBeLessThan(first.blueprint);
    s.hour += SITE_RECOVERY_HOURS * 2;
    expect(siteVisits(s, "landfill")).toBe(0);
    expect(expeditionPreview(s, site, 3).parts).toBe(first.parts);
    // 다침: 난수가 언제나 통과하면 모두 다친다
    const ids = healthy(s, 2);
    s.expeditions.push({ id: s.nextExpedition++, site: "military", people: ids, departed: 0, returns: 0 });
    const before = ids.map((id) => s.people.find((p) => p.id === id)!.injury);
    returnExpeditions(s, () => 0);
    ids.forEach((id, i) => expect(s.people.find((p) => p.id === id)!.injury).toBe(before[i] + EXPEDITION.injury));
  });

  it("탐사지마다 잘 나오는 설계도가 있고, 다 모았으면 다른 설계도가 낮은 확률로 나온다", () => {
    const s = newGame();
    s.blueprints = ["farm"];
    const dam = siteById("dam")!;
    expect(expeditionPreview(s, dam, 1).blueprintPool).toEqual(["generator"]);
    const favored = expeditionPreview(s, dam, 1).blueprint;
    s.blueprints = ["farm", "generator"];
    const p = expeditionPreview(s, dam, 1);
    expect(p.blueprintPool).not.toContain("generator");
    expect(p.blueprint).toBeLessThan(favored);
  });

  it("다친 주민·지도자는 보낼 수 없고, 없는 탐사지도 안 된다", () => {
    const s = operate(newGame(), 1, ["farm", "farm"]);
    const hurt = s.people.find((p) => p.id !== s.leader)!;
    hurt.health = 20;
    expect(dispatch(s, { type: "expedition", site: "dam", people: [hurt.id] }).error).toMatch(/성치 않아/);
    expect(dispatch(s, { type: "expedition", site: "dam", people: [s.leader] }).error).toMatch(/지도자/);
    expect(dispatch(s, { type: "expedition", site: "moon", people: healthy(s, 1) }).error).toMatch(/탐사지/);
    expect(dispatch(s, { type: "expedition", site: "dam", people: [] }).error).toMatch(/1명 이상/);
  });

  it("이전 저장의 도시 폐허 탐사대도 돌아오면 보상을 받는다", () => {
    let s = newGame();
    const b = s.buildings.find((x) => x.id !== 0 && x.owner === null)!;
    b.status = "discovered";
    const ids = healthy(s, 1);
    s.expeditions.push({ id: s.nextExpedition++, building: b.id, people: ids, departed: s.hour, returns: s.hour + 1 });
    s = deserialize(serialize(s));
    s = advance(s, 1);
    expect(s.expeditions).toEqual([]);
    expect(s.parts).toBeGreaterThan(0);
  });
});

describe("시설 업그레이드", () => {
  it("설계도·부품이 있어야 하고, 칸 공사로 단계가 오르면 생산이 는다", () => {
    let s = operate(newGame(), 5, ["pump", "housing"]);
    s.resources.materials = 200;
    expect(dispatch(s, { type: "upgrade", building: 5, room: 0 }).error).toMatch(/설계도/);
    s.blueprints = ["pump"];
    expect(dispatch(s, { type: "upgrade", building: 5, room: 0 }).error).toMatch(/부품/);
    s.parts = 20;
    const base = economy(s).facilities[5].rooms.find((r) => r.room === 0)!.output.water;
    const q = upgradeQuote(s.buildings[5], 0)!;
    s = run(s, { type: "upgrade", building: 5, room: 0 });
    expect(s.parts).toBe(20 - q.parts);
    expect(s.buildings[5].rooms[0].build?.level).toBe(2);
    // 공사 중에는 그 칸이 멈춘다
    expect(economy(s).facilities[5].rooms.some((r) => r.room === 0)).toBe(false);
    s = finishWork(s);
    expect(s.buildings[5].rooms[0]).toMatchObject({ facility: "pump", level: 2, build: null });
    const up = economy(s).facilities[5].rooms.find((r) => r.room === 0)!.output.water;
    expect(up).toBeCloseTo(base * LEVELS.output[1], 5);
  });

  it("주거 칸은 단계마다 수용 +1, 재개발하면 1단계로 돌아가며, 최고 단계 위로는 못 올린다", () => {
    let s = operate(newGame(), 5, ["housing", "housing"]);
    s.resources.materials = 500;
    s.parts = 50;
    s.blueprints = ["housing"];
    const cap = capacity(s);
    s = finishWork(run(s, { type: "upgrade", building: 5, room: 0 }));
    expect(capacity(s)).toBe(cap + LEVELS.housing);
    s = finishWork(run(s, { type: "upgrade", building: 5, room: 0 }));
    expect(s.buildings[5].rooms[0].level).toBe(3);
    expect(dispatch(s, { type: "upgrade", building: 5, room: 0 }).error).toMatch(/최고 단계/);
    s = finishWork(run(s, { type: "room", building: 5, room: 0, facility: "workshop" }));
    expect(s.buildings[5].rooms[0].level).toBeUndefined();
  });

  it("방위 초소는 단계만큼 경비가 서고(1·2·3명), 선 경비 모두의 몫이 경비 효율이 된다", () => {
    const s = operate(newGame(), 5, ["barracks", "housing"]);
    s.priorities.guard = 2;
    const one = economy(s).facilities[5].rooms.find((r) => r.room === 0)!;
    expect([one.worker, ...one.extra].filter(Boolean)).toHaveLength(1);
    s.buildings[5].rooms[0].level = 3;
    const three = economy(s).facilities[5].rooms.find((r) => r.room === 0)!;
    expect([three.worker, ...three.extra].filter(Boolean)).toHaveLength(3);
    expect(three.efficiency).toBeGreaterThan(one.efficiency * 2);
  });

  it("단계·부품·설계도·탐사대가 저장에 남고, 이전 저장은 비어 있는 채로 불러온다", () => {
    const s = operate(newGame(), 5, ["pump", "housing"]);
    s.parts = 7;
    s.blueprints = ["pump", "farm"];
    s.buildings[5].rooms[0].level = 2;
    s.expeditions.push({ id: s.nextExpedition++, building: 3, people: [s.people[1].id], departed: 0, returns: 9 });
    const loaded = deserialize(serialize(s), Date.now(), { offline: false });
    expect(loaded.parts).toBe(7);
    expect(loaded.blueprints).toEqual(["pump", "farm"]);
    expect(loaded.buildings[5].rooms[0].level).toBe(2);
    expect(loaded.expeditions).toHaveLength(1);
    const old = JSON.parse(serialize(newGame()));
    for (const k of ["parts", "blueprints", "expeditions", "nextExpedition", "scavenged"]) delete old[k];
    const legacy = deserialize(JSON.stringify(old), Date.now(), { offline: false });
    expect(legacy.parts).toBe(0);
    expect(legacy.blueprints).toEqual([]);
    expect(legacy.scavenged).toHaveLength(20);
  });
});
