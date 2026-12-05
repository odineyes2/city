// 주민 프로필 카드 본문: 위쪽 가득 초상화 + 이름·역할·성별·숙련·사기 + 작업장·생활실 + 건강 + 할 일.
// 건물 내부 정보 칸과 현황판 명단이 같은 카드를 쓴다(게임 상태에서 바로 그린다).
import PersonName from "../../PersonName";
import { constructionText } from "../../construction";
import type { Command, GameState } from "../../model";
import { economy } from "../../economy";
import { BACKGROUNDS, TRAITS } from "../../origins";
import {
  residentState,
  STATE_NAMES,
  type AnimationState,
} from "../presentation/GamePresentation";
import ResidentPortrait, { BACKDROP } from "./ResidentPortrait";
import AssignmentControls from "./AssignmentControls";
import RosterLine from "./RosterLine";
import { affinity, MASTERY_AREAS, MASTERY_NAMES, masteryLevel } from "../../residents";
import "./building.css";

const ROLE_TITLES = { farmer: "농부", engineer: "기술자", scavenger: "회수자", guard: "경비" } as const;

export default function ResidentProfile({
  game,
  act,
  person,
  liveState,
}: {
  game: GameState;
  act: (c: Command) => void;
  person: string;
  /** 건물 내부에서 실제로 걷는 중이면 그 상태(없으면 게임 상태로 판단) */
  liveState?: AnimationState;
}) {
  const p = game.people.find((x) => x.id === person && x.alive);
  if (!p) return null;
  const flow = economy(game),
    assignment = flow.assignments[p.id] ?? null,
    state = liveState ?? residentState(p, assignment),
    [top, bottom] = BACKDROP[p.role];
  return (
    <>
      {/* 카드 위쪽 가득: 역할 색 배경 위 초상화(방·건물 카드와 같은 구성) */}
      <div
        className="resident-hero"
        style={{
          background: `radial-gradient(circle at 50% 38%, #ffffff26, transparent 62%), linear-gradient(180deg, ${top}, ${bottom})`,
        }}
      >
        <ResidentPortrait
          key={p.id}
          id={p.id}
          name={p.name}
          gender={p.gender}
          role={p.role}
          look={p.look}
          morale={p.morale}
          injured={state === "injured" || p.injury > 0}
          bare
        />
        <div className="room-hero-heading">
          <span>
            RESIDENT / {p.id}
          </span>
          <small>{STATE_NAMES[state]}</small>
        </div>
      </div>
      <h2>
        <PersonName game={game} person={p} />
      </h2>
      <p className="resident-meta">
        {ROLE_TITLES[p.role]} · {p.gender === "female" ? "여성" : "남성"} · 숙련{" "}
        {p.skill.toFixed(1)} · {constructionText(p)} · 사기 {Math.round(p.morale)}
      </p>
      <RosterLine person={p} />
      {p.trait && (
        <p className={`resident-trait ${TRAITS[p.trait].good ? "good" : "bad"}`}>
          특성 <b>{TRAITS[p.trait].name}</b> · {TRAITS[p.trait].description}
        </p>
      )}
      {p.background && (
        <p className="resident-trait good">
          출신 <b>{BACKGROUNDS[p.background].name}</b> · {BACKGROUNDS[p.background].description}
        </p>
      )}
      {/* 분야별 작업 숙련: 단계(0~5)와 다음 단계까지 */}
      <div className="resident-mastery" aria-label="작업 숙련">
        {MASTERY_AREAS.map((area) => {
          const raw = p.mastery?.[area] ?? 0,
            level = masteryLevel(p, area),
            current = assignment && assignment.area === area;
          return (
            <div key={area} className={current ? "on" : ""} title={`${MASTERY_NAMES[area]} 숙련 ${level} · 이 분야 생산 +${level * 8}%`}>
              <span>{MASTERY_NAMES[area]}</span>
              <b>{level}</b>
              <i>
                <em style={{ width: `${level >= 5 ? 100 : Math.round((raw - level) * 100)}%` }} />
              </i>
            </div>
          );
        })}
      </div>
      {/* 궁합: 지금 같은 건물에서 일하는 동료 + 전체에서 잘 맞는/안 맞는 사람 */}
      {(() => {
        const chem = flow.chemistry[p.id],
          others = game.people.filter((q) => q.alive && q.id !== p.id),
          likes = others.filter((q) => affinity(p, q) > 0),
          dislikes = others.filter((q) => affinity(p, q) < 0),
          together = new Set([...(chem?.likes ?? []), ...(chem?.dislikes ?? [])]);
        if (!likes.length && !dislikes.length)
          return <p className="resident-chemistry">궁합 · 특별히 잘 맞거나 안 맞는 사람이 없습니다</p>;
        return (
          <p className="resident-chemistry">
            {likes.length > 0 && (
              <span className="good">
                잘 맞음{" "}
                {likes.map((q) => (
                  <b key={q.id} className={together.has(q.id) ? "with" : ""}>
                    {q.name}
                  </b>
                ))}
              </span>
            )}
            {dislikes.length > 0 && (
              <span className="bad">
                안 맞음{" "}
                {dislikes.map((q) => (
                  <b key={q.id} className={together.has(q.id) ? "with" : ""}>
                    {q.name}
                  </b>
                ))}
              </span>
            )}
            {chem && chem.score !== 0 && (
              <small>
                같은 건물 동료 궁합 · 생산 {chem.score > 0 ? "+" : ""}
                {chem.score * 5}% · 사기 {chem.score > 0 ? "회복" : "하락"}
              </small>
            )}
          </p>
        );
      })()}
      <AssignmentControls game={game} act={act} person={p.id} />
      <p>
        건강 {Math.round(p.health)} · 부상 {Math.round(p.injury)}
        {p.android ? ` · 방전 ${Math.round(p.hunger)}` : ` · 허기 ${Math.round(p.hunger)} · 갈증 ${Math.round(p.thirst)}`}
      </p>
      <p>{flow.jobs[p.id] ?? p.task}</p>
    </>
  );
}
