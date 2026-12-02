// 주민 이름 + 직책 뱃지(지도자 등). 사람을 고르거나 보여 주는 화면은 이름을 이것으로 그린다.
import type { GameState, Person } from "./model";
import { titlesOf } from "./titles";
import "./titles.css";

export function TitleBadges({ game, person }: { game: GameState; person: Pick<Person, "id"> | string }) {
  const titles = titlesOf(game, person);
  if (!titles.length) return null;
  return (
    <>
      {titles.map((t) => (
        <span key={t.id} className="title-badge" data-title={t.id} data-tone={t.tone} title={t.description}>
          {t.name}
        </span>
      ))}
    </>
  );
}

export default function PersonName({
  game,
  person,
  className,
}: {
  game: GameState;
  person: Pick<Person, "id" | "name">;
  /** 이름 글자에 붙일 클래스(기존 crew-name 등 모양 유지) */
  className?: string;
}) {
  return (
    <span className="person-name">
      <span className={className}>{person.name}</span>
      <TitleBadges game={game} person={person} />
    </span>
  );
}
