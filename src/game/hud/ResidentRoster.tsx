// 현황판 "인원"을 누르면 펼쳐지는 무리 명단: 초상화·이름·역할·지금 하는 일·사기. 누르면 그 주민의 프로필 카드.
import PersonName from "../../PersonName";
import { useMemo } from "react";
import type { GameState } from "../../model";
import { economy } from "../../economy";
import { living } from "../../engine";
import ResidentPortrait from "../building/ResidentPortrait";
import { residentState, STATE_NAMES } from "../presentation/GamePresentation";

const ROLE_TITLES = { farmer: "농부", engineer: "기술자", scavenger: "회수자", guard: "경비" } as const;

export default function ResidentRoster({
  game,
  onPick,
  onClose,
}: {
  game: GameState;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const flow = useMemo(() => economy(game), [game]),
    people = living(game);
  return (
    <div className="resident-roster" role="dialog" aria-label="무리 명단">
      <div className="roster-head">
        <b>무리 명단 · {people.length}명</b>
        <button aria-label="명단 닫기" onClick={onClose}>
          ×
        </button>
      </div>
      <ul>
        {people.map((p) => {
          const state = residentState(p, flow.assignments[p.id] ?? null);
          return (
            <li key={p.id}>
              <button onClick={() => onPick(p.id)} aria-label={`${p.name} 프로필 보기`}>
                <ResidentPortrait
                  id={p.id}
                  name={p.name}
                  gender={p.gender}
                  role={p.role}
                  look={p.look}
                  morale={p.morale}
                  injured={state === "injured" || p.injury > 0}
                  size={34}
                />
                <span className="roster-main">
                  <b>
                    <PersonName game={game} person={p} />
                  </b>
                  <small>{flow.jobs[p.id] ?? p.task}</small>
                </span>
                <span className="roster-side">
                  <small>{ROLE_TITLES[p.role]}</small>
                  <small data-state={state}>{STATE_NAMES[state]}</small>
                  <small data-low={p.morale < 45}>사기 {Math.round(p.morale)}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
