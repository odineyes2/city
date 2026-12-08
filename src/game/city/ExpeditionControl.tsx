// 탐사: 도시 밖 탐사지(외곽 구조물·먼 원정지)에 탐사대를 보낸다. 외곽 카드와 탐사 창에서 연다.
// 누르면 큰 창에서 주민 1~3명을 고르고(예상 보상·위험을 보며) 출발시킨다. 다녀오는 동안 그 주민은 일하지 않는다.
import PersonName from "../../PersonName";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { Command, GameState } from "../../model";
import { actionInfo, living } from "../../engine";
import { workerEfficiency } from "../../economy";
import { listJobs } from "../../jobs";
import { FACILITIES, ROLE_NAMES } from "../../data";
import { SITE_RECOVERY_HOURS, siteStock, type ExpeditionSite } from "../../sites";
import { awayIds, EXPEDITION, expeditionPreview } from "../../progression";
import "../building/facility-picker.css";
import ResidentDuty from "../ResidentDuty";
import CandidateOrder, { orderCandidates, useCandidateOrder } from "../CandidateOrder";
import { residentDutyReader } from "../../residentDuty";

type Act = (c: Command) => void;

export default function ExpeditionControl({
  game,
  act,
  site,
}: {
  game: GameState;
  act: Act;
  site: ExpeditionSite;
}) {
  const [open, setOpen] = useState(false),
    out = game.expeditions.find((e) => e.site === site.id);
  if (out)
    return (
      <p className="expedition-status">
        탐사대가 가 있습니다 · {Math.max(0, out.returns - game.hour)}시간 뒤 귀환 (
        {out.people.map((id) => game.people.find((p) => p.id === id)?.name).join(", ")})
      </p>
    );
  const p = expeditionPreview(game, site, 1);
  return (
    <div className="expedition-control">
      <button
        className="secondary-button"
        disabled={game.ended || game.pendingSuccession}
        onClick={() => setOpen(true)}
      >
        탐사대 보내기 · {site.specialty}
      </button>
      <small className="action-help">
        {p.note >= 1 && <b className="expedition-note">증류 노트가 있을 만한 곳 · </b>}
        {siteStock(p.visits)} · {site.hours}시간 · 부품 {game.parts} · 설계도 {game.blueprints.length}/6
      </small>
      {open && <ExpeditionDialog game={game} act={act} site={site} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function ExpeditionDialog({
  game,
  act,
  site,
  onClose,
  initial,
}: {
  game: GameState;
  act: Act;
  site: ExpeditionSite;
  onClose: () => void;
  /** 처음 골라 둘 대원(귀환 보고서의 '다시 보내기') */
  initial?: string[];
}) {
  const sort = useCandidateOrder();
  const dutyFor = residentDutyReader(game),
    away = awayIds(game),
    busy = new Set(listJobs(game).flatMap((j) => j.job.crew ?? [])),
    why = (id: string) => {
      const p = game.people.find((x) => x.id === id)!;
      if (away.has(id)) return "탐사 중";
      if (busy.has(id)) return "공사 중";
      if (id === game.leader && !game.expeditionLeader) return "지도자(원정 안 함)";
      if (p.health < 40 || p.injury >= 50 || workerEfficiency(p) === 0) return "몸이 성치 않음";
      return "";
    },
    candidates = living(game).sort(
      (a, c) =>
        Number(!!why(a.id)) - Number(!!why(c.id)) ||
        Number(c.role === "scavenger") - Number(a.role === "scavenger") ||
        c.skill - a.skill,
    ),
    [picked, setPicked] = useState<string[]>(() => {
      const again = (initial ?? []).filter((id) => candidates.some((p) => p.id === id) && !why(id));
      return again.length ? again : candidates.filter((p) => !why(p.id)).slice(0, 2).map((p) => p.id);
    }),
    anchor = useRef<HTMLSpanElement>(null),
    [host, setHost] = useState<HTMLElement | null>(null),
    close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    setHost(anchor.current?.closest<HTMLElement>(".overlay-host") ?? document.body);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  const command: Command = { type: "expedition", site: site.id, people: picked },
    info = actionInfo(game, command),
    preview = expeditionPreview(game, site, Math.max(1, picked.length)),
    pct = (n: number) => `${Math.round(n * 100)}%`;
  const body = (
    <div className="modal-overlay fp-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="fp fp-narrow" role="dialog" aria-modal="true" aria-labelledby="expedition-title">
        <header className="fp-head">
          <div>
            <span className="fp-kicker">
              {site.name} · {site.range === "near" ? "가까운 외곽" : "먼 원정지"} · {siteStock(preview.visits)}
            </span>
            <h2 id="expedition-title">탐사대 보내기</h2>
          </div>
          <button className="fp-close" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="fp-crew single">
          <dl className="expedition-preview">
            <div>
              <dt>다녀오는 시간</dt>
              <dd>{preview.hours}시간(게임 시간)</dd>
            </div>
            <div>
              <dt>희귀 부품</dt>
              <dd>약 {preview.parts}개</dd>
            </div>
            {preview.materials > 0 && (
              <div>
                <dt>자재</dt>
                <dd>약 {preview.materials}</dd>
              </div>
            )}
            {preview.food > 0 && (
              <div>
                <dt>식량</dt>
                <dd>약 {preview.food}</dd>
              </div>
            )}
            <div>
              <dt>설계도</dt>
              <dd>
                {preview.blueprint >= 1 ? "반드시 하나" : preview.blueprint ? `${pct(preview.blueprint)} 확률` : "모두 찾음"}
                {preview.blueprint > 0 && (
                  <small> · {preview.blueprintPool.map((f) => FACILITIES[f].name).join("·")}</small>
                )}
              </dd>
            </div>
            {preview.relation > 0 && (
              <div className="good">
                <dt>세력 관계</dt>
                <dd>가장 사이가 나쁜 세력 +{preview.relation}</dd>
              </div>
            )}
            {preview.note > 0 && (
              <div className="good">
                <dt>증류 노트</dt>
                <dd>{preview.note >= 1 ? "반드시 찾음" : `${pct(preview.note)} 확률`}</dd>
              </div>
            )}
            <div>
              <dt>한 명이 다칠 확률</dt>
              <dd className={preview.injury >= 0.25 ? "bad" : ""}>{pct(preview.injury)}</dd>
            </div>
          </dl>
          <p className="fp-detail">
            인원이 많을수록 부품과 설계도가 늘어납니다(최대 {EXPEDITION.maxPeople}명). 다녀오는 동안 그 주민은 일하지
            않습니다. {site.summary}.{" "}
            {preview.visits ? `최근에 뒤진 곳이라 덜 나옵니다(${SITE_RECOVERY_HOURS / 24}일마다 다시 차오름).` : ""}
          </p>
          <div className="crew-picker">
            <div className="crew-picker-head">
              <span>
                탐사대 <b>{picked.length}</b>/{EXPEDITION.maxPeople}명
              </span>
            </div>
            <CandidateOrder control={sort} basis="회수자 우선 · 기본 숙련 순" />
            <ul>
              {orderCandidates(candidates, sort.order, {
                dutyFor,
                eligible: (p) => !why(p.id),
                specialty: (a, b) => Number(b.role === "scavenger") - Number(a.role === "scavenger") ||
                  b.skill - a.skill,
              }).map((p) => {
                const reason = why(p.id),
                  on = picked.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className={`${on ? "on" : ""} ${reason ? "barred" : ""}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={!!reason || (!on && picked.length >= EXPEDITION.maxPeople)}
                        onChange={() =>
                          setPicked(on ? picked.filter((id) => id !== p.id) : [...picked, p.id])
                        }
                      />
                      <PersonName game={game} person={p} className="crew-name" />
                      <small>
                        {ROLE_NAMES[p.role]} · 숙련 {p.skill.toFixed(1)} · 건강 {Math.round(p.health)}
                        {" · "}<ResidentDuty duty={dutyFor(p)} />
                        {reason ? ` · 선택 불가: ${reason}` : ""}
                      </small>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <footer className="fp-foot">
          <p className={info.allowed ? "" : "negative"}>{info.allowed ? `출발 보급 ${info.cost}` : info.reason}</p>
          <div className="fp-actions">
            <button className="secondary-button" onClick={onClose}>
              취소
            </button>
            <button
              className="primary-button"
              disabled={!info.allowed}
              onClick={() => {
                act(command);
                onClose();
              }}
            >
              출발
            </button>
          </div>
        </footer>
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
