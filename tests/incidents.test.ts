// 운영 중 사건: 고장·침수가 생기고 번지며, 대응을 고르면 비용을 내고 해결한다.
import { describe, expect, it } from "vitest";
import { advance, capacity, deserialize, dispatch, economy, newGame, serialize } from "../src/engine";
import { INCIDENTS, incidentFactor, roomDown, tickIncidents } from "../src/incidents";
import { fillRooms } from "../src/buildings";
import type { GameState } from "../src/model";
import { operate } from "./rooms-helpers";

const always = () => 0; // 확률을 언제나 통과
const never = () => 0.99;
const noShort = () => false;

function breakdownAt(s: GameState, building: number, room: number) {
  s.incidents.push({ id: s.nextIncident++, kind: "breakdown", building, room, since: s.hour });
  return s.incidents.at(-1)!;
}

describe("운영 중 사건", () => {
  it("고장 난 칸은 생산·전력·유지 자재를 쓰지 않는다", () => {
    const s = operate(newGame(), 5, ["pump", "workshop"]);
    const before = economy(s).facilities[5].rooms.find((r) => r.room === 0)!;
    expect(before.output.water).toBeGreaterThan(0);
    breakdownAt(s, 5, 0);
    const after = economy(s).facilities[5].rooms.find((r) => r.room === 0)!;
    expect(after.output.water).toBe(0);
    expect(after.powerDemand).toBe(0);
    expect(after.materialUsed).toBe(0);
    expect(after.reason).toBe("고장 · 생산 중단");
    expect(roomDown(s, 5, 0)).toBe(true);
  });

  it("수리는 자재를 내고 바로 고치고, 임시 수리는 하루 동안 70%로 버틴다", () => {
    const s = operate(newGame(), 5, ["pump", "workshop"]);
    s.resources.materials = 30;
    const i = breakdownAt(s, 5, 0);
    const patched = dispatch(s, { type: "incident", incident: i.id, choice: "patch" }).state;
    expect(patched.resources.materials).toBe(30 - INCIDENTS.patchMaterials);
    expect(incidentFactor(patched, 5, 0)).toBe(INCIDENTS.patchEfficiency);
    expect(patched.incidents[0].until).toBe(s.hour + INCIDENTS.patchHours);
    // 임시 수리가 끝날 때 다시 고장날 수도, 버틸 수도 있다
    const later = structuredClone(patched);
    later.hour = later.incidents[0].until!;
    // 첫 난수(다시 고장날지)만 통과시키고 새 고장은 막는다
    let first = true;
    tickIncidents(later, () => (first ? ((first = false), 0) : 0.99), noShort);
    expect(later.incidents.map((x) => x.kind)).toEqual(["breakdown"]);
    const ok = structuredClone(patched);
    ok.hour = ok.incidents[0].until!;
    tickIncidents(ok, never, noShort);
    expect(ok.incidents).toEqual([]);
    // 수리
    const fixed = dispatch(s, { type: "incident", incident: i.id, choice: "repair" });
    expect(fixed.error).toBeUndefined();
    expect(fixed.state.incidents).toEqual([]);
    expect(fixed.state.resources.materials).toBeLessThan(30);
  });

  it("자재가 모자라면 대응을 거절하고, 이미 끝난 사건이나 맞지 않는 대응도 거절한다", () => {
    const s = operate(newGame(), 5, ["pump", "workshop"]);
    s.resources.materials = 0;
    const i = breakdownAt(s, 5, 0);
    expect(dispatch(s, { type: "incident", incident: i.id, choice: "repair" }).error).toMatch(/자재/);
    expect(dispatch(s, { type: "incident", incident: i.id, choice: "drain" }).error).toMatch(/쓸 수 없는/);
    expect(dispatch(s, { type: "incident", incident: 999, choice: "repair" }).error).toMatch(/이미 해결/);
  });

  it("생산 시설은 확률로 고장나고, 유지 자재가 모자란 칸은 더 잘 고장난다. 접속 중에만 생긴다", () => {
    const s = operate(newGame(), 5, ["pump", "housing"]);
    // 주거 칸은 고장나지 않는다
    const out = tickIncidents(s, always, noShort);
    expect(s.incidents.filter((i) => i.building === 5).map((i) => i.room)).toEqual([0]);
    expect(out.some((t) => t.includes("고장"))).toBe(true);
    // 유지 자재 부족: 기본 확률로는 안 걸리는 값도 세 배면 걸린다
    const t = operate(newGame(), 5, ["pump", "housing"]);
    const roll = () => INCIDENTS.breakdown * 2;
    tickIncidents(t, roll, () => false);
    expect(t.incidents).toEqual([]);
    tickIncidents(t, roll, () => true);
    expect(t.incidents.map((i) => i.room)).toEqual([0]);
    // 부재 중(offline) 시간 진행에는 사건이 생기지 않는다
    const away = advance(operate(newGame(), 5, ["pump", "workshop"]), 48, true);
    expect(away.incidents).toEqual([]);
  });

  it("쉘터 지하 칸은 침수되고, 그대로 두면 번지며, 봉쇄하면 멈추고 배수하면 다시 쓴다", () => {
    const s = newGame();
    const shelter = s.buildings[0];
    shelter.level = 3;
    fillRooms(shelter);
    shelter.rooms.forEach((r) => (r.facility = "housing"));
    const cap = capacity(s);
    s.incidents.push({ id: s.nextIncident++, kind: "flood", building: 0, room: 2, since: s.hour });
    expect(roomDown(s, 0, 2)).toBe(true);
    s.hour += INCIDENTS.floodSpread;
    tickIncidents(s, never, noShort);
    // 아래층(4번 칸 = 인덱스 4)으로 먼저 번진다
    expect(s.incidents.map((i) => i.room).sort()).toEqual([2, 4]);
    // 봉쇄: 비용 없이 번지지 않음
    const sealed = dispatch(s, { type: "incident", incident: s.incidents[0].id, choice: "seal" }).state;
    expect(sealed.incidents[0].kind).toBe("sealed");
    sealed.hour += INCIDENTS.floodSpread * 3;
    sealed.incidents[1].kind = "sealed";
    tickIncidents(sealed, never, noShort);
    expect(sealed.incidents).toHaveLength(2);
    // 배수: 전력·자재를 내고 다시 쓴다
    sealed.resources.power = 50;
    sealed.resources.materials = 50;
    const drained = dispatch(sealed, { type: "incident", incident: sealed.incidents[0].id, choice: "drain" });
    expect(drained.error).toBeUndefined();
    expect(drained.state.resources.power).toBe(50 - INCIDENTS.drainPower);
    expect(drained.state.incidents).toHaveLength(1);
    expect(capacity(drained.state)).toBe(cap);
  });

  it("동시에 열린 사건은 상한까지만 생기고, 저장·불러오기에 남는다", () => {
    const s = operate(newGame(), 5, ["pump", "workshop"]);
    operate(s, 1, ["farm", "farm"]); // 고장날 수 있는 칸 4개
    tickIncidents(s, always, noShort);
    expect(s.incidents.length).toBe(INCIDENTS.max);
    const loaded = deserialize(serialize(s), Date.now(), { offline: false });
    expect(loaded.incidents).toEqual(s.incidents);
    // 사건 이전 저장은 사건 없이 불러온다
    const old = JSON.parse(serialize(newGame()));
    delete old.incidents;
    delete old.nextIncident;
    const legacy = deserialize(JSON.stringify(old), Date.now(), { offline: false });
    expect(legacy.incidents).toEqual([]);
    expect(legacy.nextIncident).toBe(1);
  });
});
