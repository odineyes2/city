// 칸 인원 블록: 이 칸에 누가 사는지(주거 칸) / 누가 일하는지(생산 칸·방위 초소)와 바로 바꾸기.
// 이미 있는 생활실·작업장 지정(home·workplace 명령)을 칸 쪽에서 쓰는 화면이다(저장 형식은 그대로).
import PersonName from "../../PersonName";
import { useState, type ReactNode } from "react";
import type { Building, Command, GameState, Person } from "../../model";
import { FACILITIES, ROLE_NAMES } from "../../data";
import { ROLE_MISMATCH } from "../../config";
import { homeCapacity } from "../../buildings";
import { economy, facilityArea } from "../../economy";
import { listJobs } from "../../jobs";
import { roomWorkBlocker } from "../../engine";
import { homeComfort } from "../../adjacency";
import { incidentAt, INCIDENT_NAMES } from "../../incidents";
import { awayIds, guardSeats } from "../../progression";
import { affinity, MASTERY_NAMES, masteryLevel, type MasteryArea } from "../../residents";
import ResidentPortrait from "./ResidentPortrait";
import ResidentDuty from "../ResidentDuty";
import CandidateOrder, { orderCandidates, useCandidateOrder } from "../CandidateOrder";
import { residentDutyReader } from "../../residentDuty";

type Act = (c: Command) => void;

/** 원 안의 작은 프로필 이미지 */
function Face({ p }: { p: Person }) {
  return (
    <span className="people-face">
      <ResidentPortrait
        id={p.id}
        name={p.name}
        gender={p.gender}
        role={p.role}
        look={p.look}
        morale={p.morale}
        injured={p.injury > 0}
        size={40}
        bare
      />
    </span>
  );
}

function Row({ game, p, note, action }: { game: GameState; p: Person; note: ReactNode; action?: ReactNode }) {
  return (
    <div className="people-row">
      <Face p={p} />
      <div className="people-who">
        <b>
          <PersonName game={game} person={p} />
        </b>
        <small>{note}</small>
      </div>
      {action}
    </div>
  );
}

export default function RoomPeople({
  game,
  act,
  building: b,
  index,
}: {
  game: GameState;
  act: Act;
  building: Building;
  index: number;
}) {
  const sort = useCandidateOrder();
  const [picking, setPicking] = useState(false),
    room = b.rooms[index];
  if (!room?.facility || room.build) return null;
  const locked = game.ended || game.pendingSuccession,
    here = (r: { building: number; room: number } | null) => r?.building === b.id && r.room === index,
    alive = game.people.filter((p) => p.alive),
    away = awayIds(game),
    busy = new Set(listJobs(game).flatMap((j) => j.job.crew ?? []));

  // ── 주거 칸: 거주 인원 ──
  if (room.facility === "housing") {
    const residents = alive.filter((p) => here(p.home)),
      cap = homeCapacity(b, index),
      comfort = homeComfort(b, index),
      comfortText =
        comfort > 1 ? `휴식 +${Math.round((comfort - 1) * 100)}%` : comfort < 1 ? `휴식 ${Math.round((comfort - 1) * 100)}%` : "",
      down = incidentAt(game, b.id, index);
    const candidates = alive
      .filter((p) => !here(p.home))
      // 쉘터 공동 생활실(생활실 없음)인 주민을 먼저
      .sort((a, c) => Number(!!a.home) - Number(!!c.home) || c.morale - a.morale);
    return (
      <div className="room-action room-people">
        <div className="room-action-head">
          <b>거주 인원</b>
          <span>
            {residents.length} / {cap}명
          </span>
        </div>
        {residents.map((p) => (
          <Row
            key={p.id}
            game={game}
            p={p}
            note={
              <>
                {ROLE_NAMES[p.role]} · 사기 {Math.round(p.morale)}
                {comfortText && <span className={comfort > 1 ? "good" : "bad"}> · {comfortText}</span>}
              </>
            }
            action={
              <button
                className="people-mini"
                disabled={locked}
                onClick={() => act({ type: "home", person: p.id, target: null })}
              >
                내보내기
              </button>
            }
          />
        ))}
        {Array.from({ length: Math.max(0, cap - residents.length) }, (_, i) => (
          <div key={`empty${i}`} className="people-row empty">
            <span className="people-slot" />
            <div className="people-who">
              <small>빈 자리</small>
            </div>
            {i === 0 && (
              <button className="people-pick" disabled={locked || !!down} onClick={() => setPicking((v) => !v)}>
                {picking ? "닫기" : "입주시키기"}
              </button>
            )}
          </div>
        ))}
        {picking && residents.length < cap && (
          <div className="people-picker">
            <div className="people-picker-title">입주할 주민 · 쉘터 공동 생활실부터</div>
            {candidates.map((p) => (
              <Row
                key={p.id}
                game={game}
                p={p}
                note={
                  <>
                    {ROLE_NAMES[p.role]} · 사기 {Math.round(p.morale)} ·{" "}
                    {p.home ? `${game.buildings[p.home.building]?.name} ${p.home.room + 1}번 칸에서 옮김` : "공동 생활실"}
                  </>
                }
                action={
                  <button
                    className="people-pick"
                    disabled={locked}
                    onClick={() => {
                      act({ type: "home", person: p.id, target: { building: b.id, room: index } });
                      setPicking(false);
                    }}
                  >
                    입주
                  </button>
                }
              />
            ))}
          </div>
        )}
        <div className="room-action-chips">
          <span>개인 생활실 · 사기 회복 +</span>
          {down && <span className="bad">{INCIDENT_NAMES[down.kind]} · 휴식 보너스 없음</span>}
        </div>
      </div>
    );
  }

  // ── 생산 칸·방위 초소: 근무 인원 ──
  const f = FACILITIES[room.facility],
    area = facilityArea(room.facility) as MasteryArea,
    guard = room.facility === "barracks",
    seats = guard ? guardSeats(room) : 1,
    flow = economy(game),
    dutyFor = residentDutyReader(game, flow),
    rf = Object.values(flow.facilities)
      .flatMap((x) => x.rooms)
      .find((r) => r.building === b.id && r.room === index),
    workers = rf ? [rf.worker, ...rf.extra].filter((id): id is string => !!id) : [],
    staff = workers.map((id) => alive.find((p) => p.id === id)).filter((p): p is Person => !!p),
    designated = alive.filter((p) => here(p.workplace)),
    stopped = roomWorkBlocker(game, b) ?? (incidentAt(game, b.id, index) ? `${INCIDENT_NAMES[incidentAt(game, b.id, index)!.kind]} 중` : null),
    label = guard ? "근무 경비" : "근무 인원";
  const mates = (p: Person) => {
    const others = staff.filter((q) => q.id !== p.id);
    const likes = others.filter((q) => affinity(p, q) > 0).length,
      dislikes = others.filter((q) => affinity(p, q) < 0).length;
    return likes ? <span className="good"> · 잘 맞는 동료 {likes}</span> : dislikes ? <span className="bad"> · 안 맞는 동료 {dislikes}</span> : null;
  };
  const why = (p: Person) =>
    away.has(p.id)
      ? "탐사 중"
      : busy.has(p.id)
        ? "공사 중"
        : p.health < 1 || p.injury >= 100
          ? "회복 중"
          : "";
  const candidates = alive
    .filter((p) => !workers.includes(p.id))
    .sort(
      (a, c) =>
        Number(!!why(a)) - Number(!!why(c)) ||
        Number(c.role === f.role) - Number(a.role === f.role) ||
        masteryLevel(c, area) - masteryLevel(a, area) ||
        c.skill - a.skill,
    );
  /** p를 이 칸에 세운다. 자리가 차 있으면 먼저 지정된 사람의 지정을 푼다 */
  const assign = (p: Person) => {
    const others = designated.filter((q) => q.id !== p.id);
    for (const q of others.slice(0, Math.max(0, others.length - (seats - 1))))
      act({ type: "workplace", person: q.id, target: null });
    act({ type: "workplace", person: p.id, target: { building: b.id, room: index } });
    setPicking(false);
  };
  return (
    <div className="room-action room-people">
      <div className="room-action-head">
        <b>{label}</b>
        <span>
          {staff.length} / {seats}명 · {designated.length ? "지정" : "자동 배정"}
        </span>
      </div>
      {staff.map((p) => (
        <Row
          key={p.id}
          game={game}
          p={p}
          note={
            <>
              {ROLE_NAMES[p.role]} · {MASTERY_NAMES[area]} 숙련 {masteryLevel(p, area)}
              {p.role !== f.role && <span className="bad"> · 역할 다름 ×{ROLE_MISMATCH}</span>}
              {mates(p)}
            </>
          }
          action={
            <button className="people-mini" disabled={locked || !!stopped} onClick={() => setPicking((v) => !v)}>
              교대
            </button>
          }
        />
      ))}
      {Array.from({ length: Math.max(0, seats - staff.length) }, (_, i) => (
        <div key={`empty${i}`} className="people-row empty">
          <span className="people-slot" />
          <div className="people-who">
            <small>빈 자리</small>
          </div>
          {i === 0 && (
            <button className="people-pick" disabled={locked || !!stopped} onClick={() => setPicking((v) => !v)}>
              {picking ? "닫기" : "세우기"}
            </button>
          )}
        </div>
      ))}
      {picking && (
        <div className="people-picker">
          <div className="people-picker-title">근무 후보</div>
          <CandidateOrder control={sort} basis={`${MASTERY_NAMES[area]} 숙련이 높은 순`} />
          {orderCandidates(candidates, sort.order, {
            dutyFor,
            eligible: (p) => !why(p) && dutyFor(p).kind !== "recovering",
            specialty: (a, c) => masteryLevel(c, area) - masteryLevel(a, area) ||
              (c.mastery?.[area] ?? 0) - (a.mastery?.[area] ?? 0),
          }).map((p) => {
            const reason = why(p);
            return (
              <div key={p.id} className={reason ? "off" : ""}>
                <Row
                  game={game}
                  p={p}
                  note={
                    <>
                      {ROLE_NAMES[p.role]} · {MASTERY_NAMES[area]} 숙련 {masteryLevel(p, area)}
                      {reason ? ` · ${reason}` : p.role !== f.role ? <span className="bad"> · 역할 다름 ×{ROLE_MISMATCH}</span> : ""}
                      <span className="people-now">지금: <ResidentDuty duty={dutyFor(p)} /></span>
                    </>
                  }
                  action={
                    !reason && (
                      <button className="people-pick" disabled={locked} onClick={() => assign(p)}>
                        세우기
                      </button>
                    )
                  }
                />
              </div>
            );
          })}
          <div className="people-picker-actions">
            {designated.length > 0 && (
              <button
                className="people-mini"
                disabled={locked}
                onClick={() => {
                  for (const q of designated) act({ type: "workplace", person: q.id, target: null });
                  setPicking(false);
                }}
              >
                자동 배정으로
              </button>
            )}
            <button className="people-mini" onClick={() => setPicking(false)}>
              닫기
            </button>
          </div>
        </div>
      )}
      {stopped ? (
        <div className="room-action-chips negative">
          <span>{stopped} · 칸이 멈춰 근무하지 않습니다</span>
        </div>
      ) : (
        <div className="room-action-chips">
          {guard ? <span>경비 자리는 칸 단계만큼(최대 3명)</span> : <span>지정하면 그 주민이 먼저 들어갑니다</span>}
        </div>
      )}
    </div>
  );
}
