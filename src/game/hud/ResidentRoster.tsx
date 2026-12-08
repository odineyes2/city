// 현황판 "인원"을 누르면 펼쳐지는 무리 명단: 초상화·이름·역할·지금 하는 일·사기. 누르면 그 주민의 프로필 카드.
import PersonName from "../../PersonName";
import { useMemo } from "react";
import type { GameState } from "../../model";
import { economy } from "../../economy";
import { living } from "../../engine";
import ResidentPortrait from "../building/ResidentPortrait";
import { residentDutyReader, residentMasteryBadges } from "../../residentDuty";
import ResidentDuty from "../ResidentDuty";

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
  const dutyFor = useMemo(() => residentDutyReader(game, economy(game)), [game]),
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
          const duty = dutyFor(p), badges = residentMasteryBadges(p);
          return (
            <li key={p.id}>
              <button
                onClick={() => onPick(p.id)}
                aria-label={`${p.name} 프로필 보기`}
                aria-describedby={`roster-duty-${p.id}${badges.length ? ` roster-mastery-${p.id}` : ""}`}
              >
                <ResidentPortrait
                  id={p.id}
                  name={p.name}
                  gender={p.gender}
                  role={p.role}
                  look={p.look}
                  morale={p.morale}
                  injured={duty.kind === "recovering" || p.injury > 0}
                  size={34}
                />
                <span className="roster-main">
                  <b>
                    <PersonName game={game} person={p} />
                  </b>
                  <small><ResidentDuty duty={duty} id={`roster-duty-${p.id}`} /></small>
                  {badges.length > 0 && (
                    <span className="roster-mastery" id={`roster-mastery-${p.id}`} aria-label="특기 숙련">
                      {badges.map(({ key, name, level }) => (
                        <span className="roster-mastery-badge" key={key} title={`${name} 숙련 ${level}`}>
                          {name} · {level}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <span className="roster-side">
                  <small>{ROLE_TITLES[p.role]}</small>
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
