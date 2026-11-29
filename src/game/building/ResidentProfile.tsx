// 주민 프로필 카드 본문: 위쪽 가득 초상화 + 이름·역할·성별·숙련·사기 + 작업장·생활실 + 건강 + 할 일.
// 건물 내부 정보 칸과 현황판 명단이 같은 카드를 쓴다(게임 상태에서 바로 그린다).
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
            {game.leader === p.id ? " · 지도자" : ""}
          </span>
          <small>{STATE_NAMES[state]}</small>
        </div>
      </div>
      <h2>{p.name}</h2>
      <p className="resident-meta">
        {ROLE_TITLES[p.role]} · {p.gender === "female" ? "여성" : "남성"} · 숙련{" "}
        {p.skill.toFixed(1)} · {constructionText(p)} · 사기 {Math.round(p.morale)}
      </p>
      {p.trait && (
        <p className={`resident-trait ${TRAITS[p.trait].good ? "good" : "bad"}`}>
          특성 <b>{TRAITS[p.trait].name}</b> · {TRAITS[p.trait].description}
        </p>
      )}
      {game.leader === p.id && game.background && (
        <p className="resident-trait good">
          출신 <b>{BACKGROUNDS[game.background].name}</b> · {BACKGROUNDS[game.background].description}
        </p>
      )}
      <AssignmentControls game={game} act={act} person={p.id} />
      <p>
        건강 {Math.round(p.health)} · 부상 {Math.round(p.injury)}
        {` · 허기 ${Math.round(p.hunger)} · 갈증 ${Math.round(p.thirst)}`}
      </p>
      <p>{flow.jobs[p.id] ?? p.task}</p>
    </>
  );
}
