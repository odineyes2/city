// 칸 방식 테스트 도우미: 상태를 직접 꾸미는 operate, 실제 명령으로 칸을 짓는 develop.
import { expect } from "vitest";
import { advance, dispatch } from "../src/engine";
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
  b.progress = 0;
  b.rooms = Array.from({ length: roomSlots(b) }, (_, i) => ({
    facility: facilities[i] ?? null,
    build: null,
  }));
  syncFacility(b);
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
  for (let i = 0; i < 80 && s.buildings[id].rooms.some((r) => r.build); i++)
    s = advance(s);
  expect(s.buildings[id].rooms.some((r) => r.build)).toBe(false);
  return s;
}
