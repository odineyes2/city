// 찾아온 방문자 카드: 초상화·역할·숙련·사연과 합류시키기/돌려보내기. 답하지 않으면 남은 시간이 지나 떠난다.
import type { Command, GameState } from "../../model";
import { ROLE_NAMES } from "../../data";
import { LIFE } from "../../config";
import { capacity, living } from "../../engine";
import ResidentPortrait from "../building/ResidentPortrait";
import { ActionButton } from "../../Management";

export default function VisitorCard({ game, act }: { game: GameState; act: (c: Command) => void }) {
  const v = game.visitor;
  if (!v || game.ended) return null;
  const left = Math.max(0, v.leaves - game.hour),
    full = living(game).length >= capacity(game);
  return (
    <section className="visitor-card" role="dialog" aria-label={`방문자 ${v.name}`}>
      <ResidentPortrait id={v.id} name={v.name} gender={v.gender} role={v.role} morale={60} injured={false} size={78} />
      <div className="visitor-body">
        <span className="visitor-eyebrow">VISITOR · {left}시간 뒤 떠남</span>
        <h3>
          {v.name}
          <small>
            {ROLE_NAMES[v.role]} · {v.gender === "female" ? "여성" : "남성"} · 숙련 {v.skill.toFixed(1)}
          </small>
        </h3>
        <p>{v.story}</p>
        <div className="visitor-actions">
          <ActionButton game={game} act={act} command={{ type: "visitor", accept: true }} compact>
            합류시키기
          </ActionButton>
          <button className="secondary-button" onClick={() => act({ type: "visitor", accept: false })}>
            돌려보내기
          </button>
        </div>
        <small className="visitor-note">
          {full
            ? `수용 인원 ${living(game).length}/${capacity(game)}명 · 주거 칸을 지어야 받을 수 있습니다.`
            : `합류 준비에 식량·식수 각 ${LIFE.migrationCost} · 수용 ${living(game).length}/${capacity(game)}명`}
        </small>
      </div>
    </section>
  );
}
