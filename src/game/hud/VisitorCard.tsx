// 방문자 결정 카드: 초상화·역할·숙련·사연과 합류시키기/돌려보내기. 닫기(×)는 결정을 미루는 것이다
// (그 사람은 계속 기다리며 지도 위를 걷고, 오른쪽 위 "합류 대기"에서 다시 열 수 있다).
// 답하지 않은 채 머무를 시간이 지나면 자연히 돌려보낸 것으로 처리된다.
import { constructionLevel } from "../../construction";
import type { Command, GameState } from "../../model";
import { ROLE_NAMES } from "../../data";
import { BACKGROUNDS, TRAITS } from "../../origins";
import { LIFE } from "../../config";
import { capacity, living } from "../../engine";
import ResidentPortrait from "../building/ResidentPortrait";
import { ActionButton } from "../../Management";
import RosterLine from "../building/RosterLine";

export default function VisitorCard({
  game,
  act,
  visitor,
  onClose,
}: {
  game: GameState;
  act: (c: Command) => void;
  /** 열어 둔 방문자 아이디 */
  visitor: string | null;
  onClose: () => void;
}) {
  const v = game.visitors.find((x) => x.id === visitor);
  if (!v || game.ended) return null;
  const left = Math.max(0, v.leaves - game.hour),
    full = living(game).length >= capacity(game),
    waiting = game.visitors.length;
  return (
    <section className="visitor-card" role="dialog" aria-label={`방문자 ${v.name}`}>
      <button className="visitor-close" aria-label="닫기(나중에 결정)" title="닫기 · 나중에 결정" onClick={onClose}>
        ×
      </button>
      <ResidentPortrait id={v.id} name={v.name} gender={v.gender} role={v.role} look={v.look ?? null} morale={60} injured={false} size={78} />
      <div className="visitor-body">
        <span className="visitor-eyebrow">
          VISITOR · {left}시간 뒤 돌려보냄{waiting > 1 ? ` · 대기 ${waiting}명` : ""}
        </span>
        <h3>
          {v.name}
          <small>
            {ROLE_NAMES[v.role]} · {v.gender === "female" ? "여성" : "남성"} · 숙련 {v.skill.toFixed(1)} · 시공 {constructionLevel(v)}
          </small>
        </h3>
        <RosterLine person={v} />
        <p>{v.story}</p>
        {v.trait && (
          <p className={`resident-trait ${TRAITS[v.trait].good ? "good" : "bad"}`}>
            특성 <b>{TRAITS[v.trait].name}</b> · {TRAITS[v.trait].description}
          </p>
        )}
        {v.background && (
          <p className="resident-trait good">
            출신 <b>{BACKGROUNDS[v.background].name}</b> · {BACKGROUNDS[v.background].description}
          </p>
        )}
        <div className="visitor-actions">
          <ActionButton game={game} act={act} command={{ type: "visitor", visitor: v.id, accept: true }} compact>
            합류시키기
          </ActionButton>
          <button className="secondary-button" onClick={() => act({ type: "visitor", visitor: v.id, accept: false })}>
            돌려보내기
          </button>
        </div>
        <small className="visitor-note">
          {full
            ? `수용 인원 ${living(game).length}/${capacity(game)}명 · 다른 블록을 확보하거나 주거 칸을 지으세요.`
            : `${v.from !== undefined ? "원래 이 도시에 살던 사람이라 준비 보급 없음" : v.android ? "안드로이드라 준비 보급 없음" : `합류 준비에 식량·식수 각 ${LIFE.migrationCost}`} · 수용 ${living(game).length}/${capacity(game)}명`}
          {" · 답하지 않으면 시간이 지나 자연히 돌려보냅니다."}
        </small>
      </div>
    </section>
  );
}
