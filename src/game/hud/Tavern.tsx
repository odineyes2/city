// 술집: 상단 버튼(술잔)이나 술집 칸·시장 건물에서 연다. 픽서가 매일 아침 게시판에 의뢰를 건다.
// 게시판에서 의뢰를 골라 받고(파견이면 보낼 주민을 고른다), 진행 중인 의뢰를 납품·포기한다.
import PersonName from "../../PersonName";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Beer, X } from "lucide-react";
import type { Command, FactionRequest, GameState } from "../../model";
import { RESOURCE_NAMES, ROLE_NAMES } from "../../data";
import { formatClock } from "../../daytime";
import { listJobs } from "../../jobs";
import { awayIds } from "../../progression";
import {
  ALCOHOL,
  alcoholPostings,
  contractSlots,
  dispatchBlocker,
  FIXER,
  nextRefresh,
  REQUESTS,
  requestText,
  tavernLevel,
  tavernOpen,
} from "../../requests";
import ResidentPortrait from "../building/ResidentPortrait";
import "../building/facility-picker.css";

type Act = (c: Command) => void;
/** 술집 칸·시장 건물의 '술집 들어가기'가 보내는 신호 */
export const OPEN_TAVERN = "ashen:open-tavern";
export const openTavern = () => window.dispatchEvent(new Event(OPEN_TAVERN));

const seenKey = (campaign: string) => `ashen-tavern:${campaign}`;
const readSeen = (campaign: string) => {
  try {
    return Number(localStorage.getItem(seenKey(campaign)) ?? -1);
  } catch {
    return -1;
  }
};

/** 상단 술잔 버튼(술집이 열렸을 때만). 게시판이 새로 바뀌었으면 점이 붙는다 */
export default function TavernButton({ game, act }: { game: GameState; act: Act }) {
  const [open, setOpen] = useState(false),
    [seen, setSeen] = useState(() => readSeen(game.campaignId));
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_TAVERN, show);
    return () => window.removeEventListener(OPEN_TAVERN, show);
  }, []);
  useEffect(() => setSeen(readSeen(game.campaignId)), [game.campaignId]);
  if (!tavernOpen(game)) return null;
  const fresh = game.boardDay > seen && game.board.length > 0;
  return (
    <>
      <button
        className="hud-bell-button hud-tavern-button"
        aria-label={fresh ? "술집 · 새 의뢰" : "술집"}
        title={`술집 · 게시판 의뢰 ${game.board.length}건 · 진행 중 ${game.requests.length}/${contractSlots(game)}`}
        onClick={() => {
          setOpen(true);
          setSeen(game.boardDay);
          try {
            localStorage.setItem(seenKey(game.campaignId), String(game.boardDay));
          } catch {
            // 무시
          }
        }}
      >
        <Beer size={16} />
        {fresh && <i className="hud-bell-badge">{game.board.length}</i>}
      </button>
      {open && <TavernDialog game={game} act={act} onClose={() => setOpen(false)} />}
    </>
  );
}

function TavernDialog({ game, act, onClose }: { game: GameState; act: Act; onClose: () => void }) {
  const anchor = useRef<HTMLSpanElement>(null),
    [host, setHost] = useState<HTMLElement | null>(null),
    [sending, setSending] = useState<number | null>(null),
    [picked, setPicked] = useState<string[]>([]),
    close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    // 지도·건물 화면 어디서 열어도 화면 전체를 덮는다
    setHost(document.querySelector<HTMLElement>(".overlay-host") ?? document.body);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  if (!tavernOpen(game)) return null;
  const slots = contractSlots(game),
    full = game.requests.length >= slots,
    locked = game.ended || game.pendingSuccession,
    rep = game.fixerRep,
    busy = new Set(listJobs(game).flatMap((j) => j.job.crew ?? [])),
    away = awayIds(game),
    greeting =
      rep < 3
        ? "처음 보는 얼굴이군. 일감은 있어. 골라 봐."
        : rep < 8
          ? "자네 일솜씨 소문 들었어. 오늘 건 이쪽이야."
          : "자네 몫으로 좋은 걸 빼 뒀지. 늘 하던 대로 부탁해.";
  const card = (r: FactionRequest, active: boolean) => {
    const t = requestText(game, r),
      color = game.factions.find((f) => f.id === r.faction)?.color,
      dispatch = r.kind === "dispatch",
      have = Math.floor(game.resources[r.resource]),
      enough = have >= r.amount,
      candidates = dispatch
        ? game.people
            .filter((p) => p.alive && p.role === r.role)
            .map((p) => ({ p, why: dispatchBlocker(game, p, busy, away) }))
            .sort((a, b) => Number(!!a.why) - Number(!!b.why) || b.p.skill - a.p.skill)
        : [];
    return (
      <article key={r.id} className={`contract ${active ? "active" : ""}`} style={{ borderLeftColor: color }}>
        <div className="contract-head">
          <b>{t.faction}</b>
          <span className={`contract-kind ${dispatch ? "dispatch" : ""}`}>{t.kind}</span>
          <span className={t.left <= REQUESTS.warnHours ? "urgent" : ""}>
            {!active
              ? `게시 ${t.left}시간 남음`
              : dispatch
                ? `${t.left}시간 뒤 귀환`
                : `기한 ${t.left}시간`}
          </span>
        </div>
        <p className="contract-want">
          {t.want}
          {!dispatch && (
            <small className={enough ? "" : "short"}>
              {" "}
              · 보유 {have}/{r.amount}
            </small>
          )}
        </p>
        <p className="contract-reward">보상 {t.reward}</p>
        {active && dispatch && (
          <p className="contract-people">
            파견: {r.people?.map((id) => game.people.find((p) => p.id === id)?.name).join(", ")}
          </p>
        )}
        <div className="contract-actions">
          {!active && !dispatch && (
            <button
              className="primary-button"
              disabled={locked || full}
              title={full ? `진행 중인 의뢰가 ${slots}건입니다` : `받으면 ${REQUESTS.deadlineHours}시간 안에 납품`}
              onClick={() => act({ type: "request", request: r.id, action: "accept" })}
            >
              받기
            </button>
          )}
          {!active && dispatch && sending !== r.id && (
            <button
              className="primary-button"
              disabled={locked || full}
              title={full ? `진행 중인 의뢰가 ${slots}건입니다` : "보낼 주민 고르기"}
              onClick={() => {
                setSending(r.id);
                setPicked(candidates.filter((c) => !c.why).slice(0, r.count).map((c) => c.p.id));
              }}
            >
              받기 · 보낼 주민 고르기
            </button>
          )}
          {active && !dispatch && (
            <>
              <button
                className="primary-button"
                disabled={locked || !enough}
                onClick={() => act({ type: "request", request: r.id, action: "deliver" })}
              >
                {enough ? "납품" : `${RESOURCE_NAMES[r.resource]} ${r.amount - have} 부족`}
              </button>
              <button
                className="secondary-button"
                disabled={locked}
                title={`포기하면 관계 ${REQUESTS.failRelation} · 평판 ${REQUESTS.failRep}`}
                onClick={() => act({ type: "request", request: r.id, action: "decline" })}
              >
                포기
              </button>
            </>
          )}
        </div>
        {!active && dispatch && sending === r.id && (
          <div className="people-picker">
            <div className="people-picker-title">
              {ROLE_NAMES[r.role!]} {r.count}명 · {r.hours}시간 동안 일에서 빠집니다
            </div>
            {candidates.length === 0 && <p className="contract-none">{ROLE_NAMES[r.role!]} 역할 주민이 없습니다.</p>}
            {candidates.map(({ p, why }) => {
              const on = picked.includes(p.id);
              return (
                <label key={p.id} className={`contract-pick ${why ? "off" : ""} ${on ? "on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!!why || (!on && picked.length >= (r.count ?? 1))}
                    onChange={() => setPicked(on ? picked.filter((id) => id !== p.id) : [...picked, p.id])}
                  />
                  <PersonName game={game} person={p} />
                  <small>
                    숙련 {p.skill.toFixed(1)} · 건강 {Math.round(p.health)}
                    {why ? ` · ${why}` : ` · ${p.task}`}
                  </small>
                </label>
              );
            })}
            <div className="people-picker-actions">
              <button className="people-mini" onClick={() => setSending(null)}>
                취소
              </button>
              <button
                className="people-pick"
                disabled={locked || picked.length !== r.count}
                onClick={() => {
                  act({ type: "request", request: r.id, action: "accept", people: picked });
                  setSending(null);
                }}
              >
                보내기
              </button>
            </div>
          </div>
        )}
      </article>
    );
  };
  const body = (
    <div className="modal-overlay fp-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="fp tavern" role="dialog" aria-modal="true" aria-labelledby="tavern-title">
        <header className="fp-head tavern-head">
          <span className="tavern-fixer">
            <ResidentPortrait
              id={FIXER.id}
              name={FIXER.name}
              gender={FIXER.gender}
              role={FIXER.role}
              morale={70}
              injured={false}
              size={64}
            />
          </span>
          <div>
            <span className="fp-kicker">술집 · {tavernLevel(game)}단계</span>
            <h2 id="tavern-title">픽서 {FIXER.name}</h2>
            <p className="tavern-greeting">“{greeting}”</p>
          </div>
          <button className="fp-close" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="tavern-stats">
          <span>
            평판 <b>{rep}</b>
          </span>
          <span>
            진행 중 <b>{game.requests.length}</b>/{slots}건
          </span>
          <span>다음 게시판 {formatClock(nextRefresh(game))}</span>
          <span
            title={`화학 창고가 만들고, 게시판을 갈 때 ${ALCOHOL.perPosting}씩 써서 의뢰를 더 겁니다(최대 +${ALCOHOL.maxExtra}). 하나도 없으면 손님이 적어 의뢰가 하나 줄어듭니다.`}
          >
            합성 알코올 <b>{Math.floor(game.alcohol ?? 0)}</b>
            {" · "}
            {alcoholPostings(game) > 0
              ? `다음 게시판 +${alcoholPostings(game)}건`
              : alcoholPostings(game) < 0
                ? "다 떨어짐 · 다음 게시판 -1건"
                : `다음 게시판 그대로(${ALCOHOL.perPosting} 모이면 +1)`}
          </span>
        </div>
        <div className="tavern-body">
          <section>
            <h3>게시판 · {game.board.length}건</h3>
            {game.board.length ? (
              game.board.map((r) => card(r, false))
            ) : (
              <p className="contract-none">오늘 걸린 의뢰를 모두 가져갔습니다. 내일 아침 6시에 새로 걸립니다.</p>
            )}
          </section>
          <section>
            <h3>진행 중 · {game.requests.length}/{slots}건</h3>
            {game.requests.length ? (
              game.requests.map((r) => card(r, true))
            ) : (
              <p className="contract-none">받은 의뢰가 없습니다. 게시판에서 골라 받으세요.</p>
            )}
            <p className="tavern-note">
              납품은 받은 뒤 {REQUESTS.deadlineHours}시간 안에 · 파견은 주민이 돌아오면 끝 · 성공하면 의뢰주 관계 +
              {REQUESTS.relation}·평판 +{REQUESTS.successRep} · 기한 초과·포기는 관계 {REQUESTS.failRelation}·평판{" "}
              {REQUESTS.failRep} · 평판이 오르면 의뢰 수와 보상이 는다 · 동시에 받는 수는 술집 단계만큼
            </p>
          </section>
        </div>
      </section>
    </div>
  );
  return (
    <>
      <span ref={anchor} hidden />
      {host && createPortal(body, host)}
    </>
  );
}

/** 외교 탭 세력 카드: 그 세력이 의뢰주인 진행 중 의뢰 */
export function FactionContracts({ game, faction }: { game: GameState; faction: string }) {
  const mine = game.requests.filter((r) => r.faction === faction);
  return (
    <p className="request-none">
      {mine.length
        ? mine.map((r) => requestText(game, r)).map((t) => `${t.kind} 진행 중: ${t.want}(${t.left}시간)`).join(" · ")
        : tavernOpen(game)
          ? "이 세력의 의뢰는 술집 게시판에서 받을 수 있습니다."
          : "의뢰는 술집 픽서를 통해 받습니다(증류 노트로 화학 창고·술집 칸을 짓거나 시장 건물을 확보하면 열림)."}
      {mine.length > 0 && (
        <button className="link-button" onClick={openTavern}>
          {" "}
          술집 열기
        </button>
      )}
    </p>
  );
}
