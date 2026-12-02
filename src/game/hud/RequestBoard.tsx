// 세력 의뢰 게시판: 지도 위(모든 세력)와 외교 탭 세력 카드(그 세력만)에서 같은 카드를 쓴다.
// 새 의뢰는 받기·거절, 받은 의뢰는 납품·포기. 자원이 모자라면 납품 버튼에 얼마나 모자란지 보인다.
import { ScrollText } from "lucide-react";
import type { Command, FactionRequest, GameState } from "../../model";
import { RESOURCE_NAMES } from "../../data";
import { REQUESTS, requestText } from "../../requests";

function RequestCard({
  game,
  act,
  request: r,
  showFaction,
}: {
  game: GameState;
  act: (c: Command) => void;
  request: FactionRequest;
  showFaction: boolean;
}) {
  const t = requestText(game, r),
    have = Math.floor(game.resources[r.resource]),
    enough = have >= r.amount,
    locked = game.ended || game.pendingSuccession,
    color = game.factions.find((f) => f.id === r.faction)?.color;
  return (
    <article className={`request-card ${r.accepted ? "accepted" : "offer"}`} style={{ borderLeftColor: color }}>
      <div className="request-head">
        {showFaction && <b>{t.faction}</b>}
        <span className={t.left <= 6 ? "urgent" : ""}>
          {r.accepted ? `기한 ${t.left}시간` : `답하기 ${t.left}시간`}
        </span>
      </div>
      <p>
        <strong>{t.want}</strong> 납품
        <small>
          {" "}
          · 보유 {have}/{r.amount}
        </small>
      </p>
      <p className="request-reward">보상 {t.reward}</p>
      <div className="request-actions">
        {r.accepted ? (
          <>
            <button
              className="primary-button"
              disabled={locked || !enough}
              title={enough ? "지금 납품" : `${RESOURCE_NAMES[r.resource]} ${r.amount - have} 더 필요`}
              onClick={() => act({ type: "request", request: r.id, action: "deliver" })}
            >
              {enough ? "납품" : `${r.amount - have} 부족`}
            </button>
            <button
              className="secondary-button"
              disabled={locked}
              title={`포기하면 관계 ${REQUESTS.failRelation}`}
              onClick={() => act({ type: "request", request: r.id, action: "decline" })}
            >
              포기
            </button>
          </>
        ) : (
          <>
            <button
              className="primary-button"
              disabled={locked}
              title={`받아들이면 ${REQUESTS.deadlineHours}시간 안에 납품해야 합니다. 못 하면 관계 ${REQUESTS.failRelation}`}
              onClick={() => act({ type: "request", request: r.id, action: "accept" })}
            >
              받기
            </button>
            <button
              className="secondary-button"
              disabled={locked}
              title="거절해도 관계는 그대로입니다"
              onClick={() => act({ type: "request", request: r.id, action: "decline" })}
            >
              거절
            </button>
          </>
        )}
      </div>
    </article>
  );
}

/** 지도 위 접히는 게시판(의뢰가 있을 때만) */
export default function RequestBoard({ game, act }: { game: GameState; act: (c: Command) => void }) {
  if (!game.requests.length) return null;
  const offers = game.requests.filter((r) => !r.accepted).length;
  return (
    <details className="world-requests" open={offers > 0}>
      <summary>
        <ScrollText size={14} aria-hidden /> 세력 의뢰 {game.requests.length}건
        {offers ? ` · 새 의뢰 ${offers}` : ""}
      </summary>
      {game.requests.map((r) => (
        <RequestCard key={r.id} game={game} act={act} request={r} showFaction />
      ))}
    </details>
  );
}

/** 외교 탭 세력 카드 안: 그 세력의 의뢰 */
export function FactionRequest({
  game,
  act,
  faction,
}: {
  game: GameState;
  act: (c: Command) => void;
  faction: string;
}) {
  const r = game.requests.find((x) => x.faction === faction);
  if (!r)
    return (
      <p className="request-none">
        지금 의뢰 없음 · 가끔 자원 납품을 부탁합니다(관계 {REQUESTS.minRelation} 아래면 부탁하지 않음)
      </p>
    );
  return <RequestCard game={game} act={act} request={r} showFaction={false} />;
}
