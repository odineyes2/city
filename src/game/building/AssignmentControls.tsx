// 주민 정보 칸의 작업장·생활실 지정. 작업장은 생산 칸(역할이 다르면 생산 ×0.6), 생활실은 주거 칸(정원까지).
import type { Command, GameState, RoomRef } from "../../model";
import { FACILITIES } from "../../data";
import { complexMain, homeCapacity } from "../../buildings";
import { economy } from "../../economy";
import { affinity, MASTERY_NAMES, masteryLevel, type MasteryArea } from "../../residents";
import { ROLE_MISMATCH } from "../../config";
import ResidentDuty from "../ResidentDuty";
import { residentDutyReader } from "../../residentDuty";

const key = (r: RoomRef | null) => (r ? `${r.building}:${r.room}` : "");
const parse = (v: string): RoomRef | null => {
  if (!v) return null;
  const [building, room] = v.split(":").map(Number);
  return { building, room };
};

export default function AssignmentControls({
  game,
  act,
  person,
}: {
  game: GameState;
  act: (c: Command) => void;
  person: string;
}) {
  const p = game.people.find((x) => x.id === person && x.alive);
  if (!p) return null;
  const flow = economy(game);
  const rooms = game.buildings
    .filter((b) => b.owner === "player" && b.status === "operating")
    .flatMap((b) =>
      b.rooms.map((r, i) => ({ b, r, ref: { building: b.id, room: i } as RoomRef })),
    )
    .filter(({ r }) => r.facility && !r.build);
  const holder = (ref: RoomRef, field: "workplace" | "home") =>
    game.people.filter(
      (x) => x.alive && x[field]?.building === ref.building && x[field]?.room === ref.room,
    );
  const work = rooms.filter(({ r }) => r.facility !== "housing"),
    homes = rooms.filter(({ r }) => r.facility === "housing"),
    locked = game.ended || game.pendingSuccession;
  return (
    <div className="assignment-controls">
      <label>
        <span>작업장</span>
        <select
          value={key(p.workplace)}
          disabled={locked}
          onChange={(e) => act({ type: "workplace", person: p.id, target: parse(e.target.value) })}
        >
          <option value="">자동 배정 (역할·우선순위)</option>
          {work.map(({ b, r, ref }) => {
            const f = FACILITIES[r.facility!],
              other = holder(ref, "workplace").find((x) => x.id !== p.id),
              level = masteryLevel(p, f.resource ?? "guard"),
              // 그 건물(단지)에서 지금 일하는 동료와의 궁합
              main = complexMain(game, b).id,
              mates = game.people.filter((q) => {
                const a = flow.assignments[q.id];
                return q.alive && q.id !== p.id && a && complexMain(game, game.buildings[a.building ?? 0]).id === main;
              }),
              likes = mates.filter((q) => affinity(p, q) > 0).length,
              dislikes = mates.filter((q) => affinity(p, q) < 0).length;
            return (
              <option key={key(ref)} value={key(ref)}>
                {b.name} {ref.room + 1}번 칸 · {f.name}
                {level ? ` · ${MASTERY_NAMES[(f.resource ?? "guard") as MasteryArea]} 숙련 ${level}` : ""}
                {likes ? ` · 잘 맞는 동료 ${likes}` : ""}
                {dislikes ? ` · 안 맞는 동료 ${dislikes}` : ""}
                {f.role !== p.role ? ` · 역할 다름 ×${ROLE_MISMATCH}` : ""}
                {other ? ` · ${other.name} 지정 중` : ""}
              </option>
            );
          })}
        </select>
      </label>
      <small className="assignment-duty">현재: <ResidentDuty duty={residentDutyReader(game, flow)(p)} /></small>
      <label>
        <span>생활실</span>
        <select
          value={key(p.home)}
          disabled={locked}
          onChange={(e) => act({ type: "home", person: p.id, target: parse(e.target.value) })}
        >
          <option value="">쉘터 공동 생활실</option>
          {homes.map(({ b, ref }) => {
            const living = holder(ref, "home"),
              cap = homeCapacity(b, ref.room),
              mine = living.some((x) => x.id === p.id);
            return (
              <option key={key(ref)} value={key(ref)} disabled={!mine && living.length >= cap}>
                {b.name} {ref.room + 1}번 칸 · {living.length}/{cap}명
              </option>
            );
          })}
        </select>
      </label>
      {!homes.length && (
        <small>주거 칸을 지으면 개인 생활실을 정할 수 있습니다(사기 회복 +).</small>
      )}
    </div>
  );
}
