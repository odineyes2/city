// 칸 방식 테스트 도우미: 상태를 직접 꾸미는 operate, 실제 명령으로 칸을 짓는 develop.
import { expect } from "vitest";
import { dispatch, tickWork } from "../src/engine";
import { roomSlots, syncFacility } from "../src/buildings";
import type { Command, Facility, GameState } from "../src/model";

export function run(s: GameState, command: Command) {
  const result = dispatch(s, command);
  expect(result.error).toBeUndefined();
  return result.state;
}
/** 건물을 복구를 마친 우리 건물로 꾸미고 칸에 시설을 채운다(남는 칸은 빈 칸). */
export function operate(
  s: GameState,
  id: number,
  facilities: (Facility | null)[] = ["farm", "farm"],
) {
  const b = s.buildings[id];
  b.owner = "player";
  b.status = "operating";
  b.structure = 100;
  b.project = null;
  // 수리를 마치고 원래 주민도 다 합류한(또는 없던) 건물로 본다
  b.locals = { count: 0, trust: 0 };
  delete b.condition;
  b.progress = 0;
  b.rooms = Array.from({ length: roomSlots(b) }, (_, i) => ({
    facility: facilities[i] ?? null,
    build: null,
  }));
  syncFacility(b);
  return s;
}
/** 수경 농장의 선행 조건: 쉘터 마지막 칸에 완공된 정수 시설을 둔다(농장 공사 자체를 보는 테스트용). */
export function withPump(s: GameState) {
  const shelter = s.buildings[0];
  shelter.rooms[shelter.rooms.length - 1] = { facility: "pump", build: null };
  return s;
}
/** 실제 칸 개발 명령으로 빈 칸(또는 지정한 칸)을 짓고 완공될 때까지 시간을 보낸다. */
export function develop(
  s: GameState,
  id: number,
  facility: Facility,
  indexes = s.buildings[id].rooms
    .map((r, i) => (r.facility || r.build ? -1 : i))
    .filter((i) => i >= 0),
) {
  for (const room of indexes) s = run(s, { type: "room", building: id, room, facility });
  s = finishWork(s);
  expect(s.buildings[id].rooms.some((r) => r.build)).toBe(false);
  return s;
}

/** 공사는 실제 시간으로 진행한다: 시간을 충분히 흘려 진행 중인 공사를 모두 끝낸다(배속은 그대로 둔다). */
export function finishWork(s: GameState, ms = 1e11) {
  const speed = s.clock.speed;
  const running = structuredClone(s);
  running.clock.speed = speed || 1;
  const done = tickWork(running, Date.now() + ms);
  done.clock.speed = speed;
  return done;
}
