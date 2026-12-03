// 탐사 창(나가 있는 탐사대·술집 파견, 탐사지 목록): 현황 창과 귀환 보고서.
// 현황은 상단 현황판의 나침반 칩으로 열고, 보고서는 돌아오면 확인할 때까지 한 장씩 뜬다.
import { useState } from "react";
import MessageDialog from "../../MessageDialog";
import ResidentPortrait from "../building/ResidentPortrait";
import { ExpeditionDialog } from "../city/ExpeditionControl";
import { formatClock } from "../../daytime";
import { expeditionPreview } from "../../progression";
import { SITES, expeditionPlace, siteById, siteStock, type ExpeditionSite } from "../../sites";
import { requestText } from "../../requests";
import type { Command, GameState, OutingReport } from "../../model";

type Act = (c: Command) => void;

/** 지금 밖에 나가 있는 팀 수(탐사 + 파견) */
export const outingCount = (s: GameState) =>
  s.expeditions.length + (s.requests ?? []).filter((r) => r.kind === "dispatch" && r.accepted && r.people?.length).length;

function Faces({ game, ids }: { game: GameState; ids: string[] }) {
  return (
    <span className="outing-faces">
      {ids.map((id) => {
        const p = game.people.find((x) => x.id === id);
        if (!p) return null;
        return (
          <span key={id} className="outing-face" title={p.name}>
            <ResidentPortrait
              id={p.id}
              name={p.name}
              gender={p.gender}
              role={p.role}
              morale={p.morale}
              injured={p.injury > 0}
              look={p.look}
              size={34}
            />
            <small>{p.name}</small>
          </span>
        );
      })}
    </span>
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const left = (h: number) => (h <= 0 ? "곧 귀환" : `귀환까지 약 ${h}시간`);

/** 탐사 현황 창 */
export function OutingsDialog({ game, act, onClose }: { game: GameState; act: Act; onClose: () => void }) {
  const [sending, setSending] = useState<ExpeditionSite | null>(null);
  if (sending)
    return <ExpeditionDialog game={game} act={act} site={sending} onClose={() => setSending(null)} />;
  const dispatches = (game.requests ?? []).filter((r) => r.kind === "dispatch" && r.accepted && r.people?.length);
  return (
    <MessageDialog
      icon="flag"
      wide
      title="탐사"
      message={`나가 있는 팀: 탐사 ${game.expeditions.length} · 파견 ${dispatches.length}`}
      onDismiss={onClose}
      confirm={{ label: "닫기", onClick: onClose }}
    >
      {game.expeditions.length > 0 && (
        <section className="ac-dialog-section">
          <h3>나가 있는 탐사대</h3>
          <ul className="outing-list">
            {game.expeditions.map((e) => {
              const site = siteById(e.site),
                total = Math.max(1, e.returns - e.departed),
                done = Math.min(1, Math.max(0, (game.hour - e.departed) / total)),
                p = site ? expeditionPreview(game, site, e.people.length) : null;
              return (
                <li key={e.id}>
                  <div className="outing-head">
                    <b>{expeditionPlace(game, e)}</b>
                    <span>
                      {left(e.returns - game.hour)} · {formatClock(e.returns)}
                    </span>
                  </div>
                  <progress max={1} value={done} />
                  <Faces game={game} ids={e.people} />
                  {p && (
                    <small className="ac-sum-note">
                      예상: 부품 약 {p.parts}개
                      {p.materials ? ` · 자재 약 ${p.materials}` : ""}
                      {p.food ? ` · 식량 약 ${p.food}` : ""}
                      {p.blueprint > 0 ? ` · 설계도 ${pct(p.blueprint)}` : ""}
                      {p.note > 0 ? ` · 증류 노트 ${pct(p.note)}` : ""} · 부상 위험 {pct(p.injury)}
                    </small>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {dispatches.length > 0 && (
        <section className="ac-dialog-section">
          <h3>술집 파견 의뢰</h3>
          <ul className="outing-list">
            {dispatches.map((r) => {
              const t = requestText(game, r),
                total = Math.max(1, r.hours ?? 1),
                done = Math.min(1, Math.max(0, 1 - ((r.returns ?? game.hour) - game.hour) / total));
              return (
                <li key={r.id}>
                  <div className="outing-head">
                    <b>{t.faction}</b>
                    <span>
                      {left((r.returns ?? game.hour) - game.hour)} · {formatClock(r.returns ?? game.hour)}
                    </span>
                  </div>
                  <progress max={1} value={done} />
                  <Faces game={game} ids={r.people ?? []} />
                  <small className="ac-sum-note">
                    {t.want} · 보상 {t.reward}
                  </small>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {(["near", "far"] as const).map((range) => (
        <section key={range} className="ac-dialog-section">
          <h3>{range === "near" ? "가까운 외곽" : "먼 원정지"}</h3>
          <ul className="ac-dialog-dead outing-sites">
            {SITES.filter((x) => x.range === range).map((site) => {
              const p = expeditionPreview(game, site, 1),
                out = game.expeditions.some((e) => e.site === site.id);
              return (
                <li key={site.id}>
                  <span>
                    {site.name}
                    <small className="ac-sum-note">
                      {site.specialty} · {site.hours}시간 · 위험 {pct(p.injury)} · {siteStock(p.visits)}
                    </small>
                  </span>
                  <span>
                    <button
                      className="secondary-button outing-send"
                      disabled={out || game.ended || !!game.pendingSuccession}
                      onClick={() => setSending(site)}
                    >
                      {out ? "탐사 중" : "보내기"}
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </MessageDialog>
  );
}

/** 귀환 보고서: 확인할 때까지 한 장씩. 탐사는 같은 곳·같은 대원으로 다시 보낼 수 있다. */
export function ReportDialog({ game, act, report: r }: { game: GameState; act: Act; report: OutingReport }) {
  const [again, setAgain] = useState(false),
    site = siteById(r.site),
    canAgain = r.kind === "expedition" && !!site && !game.expeditions.some((e) => e.site === site.id),
    close = () => act({ type: "report", report: r.id });
  if (again && site)
    return (
      <ExpeditionDialog
        game={game}
        act={(c) => {
          act(c);
          close();
        }}
        site={site}
        initial={r.people}
        onClose={() => setAgain(false)}
      />
    );
  const more = (game.reports?.length ?? 1) - 1;
  return (
    <MessageDialog
      icon="flag"
      wide
      title={r.kind === "expedition" ? `${r.place} 탐사대 귀환` : `${r.place} 파견 귀환`}
      message={`${formatClock(r.hour)} 귀환${more > 0 ? ` · 보고서 ${more}장 더` : ""}`}
      detail={r.note}
      cancel={canAgain ? { label: "다시 보내기", onClick: () => setAgain(true) } : undefined}
      confirm={{ label: "확인", onClick: close }}
    >
      <section className="ac-dialog-section">
        <h3>대원</h3>
        <Faces game={game} ids={r.people} />
      </section>
      <section className="ac-dialog-section">
        <h3>얻은 것</h3>
        {r.found.length ? (
          <ul className="ac-dialog-dead outing-found">
            {r.found.map((f, i) => (
              <li key={i}>
                <span>{f}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ac-dialog-note">빈손으로 돌아왔습니다.</p>
        )}
      </section>
      {r.hurt.length > 0 && (
        <section className="ac-dialog-section">
          <h3>다친 사람</h3>
          <p className="ac-dialog-note">{r.hurt.join(", ")} · 부상으로 한동안 일을 덜 합니다.</p>
        </section>
      )}
    </MessageDialog>
  );
}
