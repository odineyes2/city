// 공사 인원 배정: 시작할 때 인원을 고르고, 진행 중에는 남은 시간을 보며 인원을 바꾼다.
// 공사는 실제 시간으로 진행한다. 인원이 많을수록 빨라지고, 공사마다 배정 한도가 있다.
import PersonName from "./PersonName";
import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Command, GameState, Person, Resource } from "./model";
import {
  actionInfo,
  jobCrewLimit,
  jobEligibility,
  jobForemanNeed,
  jobQuote,
  living,
} from "./engine";
export type CrewRule = NonNullable<ReturnType<typeof jobEligibility>>;
import { constructionLevel, hasForeman } from "./construction";
import { economy, workerEfficiency } from "./economy";
import { RESOURCE_NAMES, ROLE_NAMES } from "./data";
import { cutoutOf, jobName } from "./roster";
import ResidentPortrait from "./game/building/ResidentPortrait";
import ResidentDuty from "./game/ResidentDuty";
import CandidateOrder, { orderCandidates, useCandidateOrder } from "./game/CandidateOrder";
import { residentDutyReader } from "./residentDuty";
import "./crew.css";
import {
  crewFactor,
  crewPeople,
  findJob,
  formatDuration,
  jobOf,
  jobSpeed,
  listJobs,
  liveProgress,
  remainingMs,
} from "./jobs";
type Act = (command: Command) => void;

/** 남은 시간 표시를 위해 주기적으로 다시 그린다 */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

const JOB_NAMES = {
  room: "칸 공사",
  restore: "건물 수리",
  convert: "시설 전환",
  expand: "증축",
  merge: "연결동 공사",
};

/** 놀고 있는(다른 공사에 없는) 건강한 주민을 기술자부터 고른다. 책임자가 필요하면 한 명은 갖춘 사람으로. */
export function suggestCrew(
  game: GameState,
  limit: number,
  need = 0,
  eligible: (p: Person) => boolean = () => true,
) {
  const busy = new Set(listJobs(game).flatMap((j) => j.job.crew ?? []));
  const free = living(game)
    .filter((p) => !busy.has(p.id) && workerEfficiency(p) > 0 && eligible(p))
    .sort(
      (a, b) =>
        Number(!!a.assignment) - Number(!!b.assignment) ||
        Number(b.role === "engineer") - Number(a.role === "engineer") ||
        b.skill - a.skill,
    );
  const picked = free.slice(0, Math.min(2, limit));
  if (need > 0 && !hasForeman(picked, need)) {
    const foreman = free.find((p) => constructionLevel(p) >= need);
    if (foreman) picked.splice(picked.length ? picked.length - 1 : 0, 1, foreman);
  }
  return picked.map((p) => p.id);
}

/** 고른 사람 카드: 배경 지운 상반신(없으면 초상), 시공 숙련, 빠지면 생기는 손실 */
function CrewCard({ p, loss, onRemove }: { p: Person; loss: string | null; onRemove: () => void }) {
  const [failed, setFailed] = useState(false);
  const cut = cutoutOf(p.id);
  return (
    <div className="crew-card">
      {cut && !failed ? (
        <img src={cut} alt="" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <span className="crew-card-svg">
          <ResidentPortrait id={p.id} name={p.name} gender={p.gender} role={p.role} morale={p.morale} injured={p.injury > 0} look={p.look} size={96} bare />
        </span>
      )}
      <span className={`crew-card-lv ${constructionLevel(p) > 0 ? "hi" : ""}`}>시공 {constructionLevel(p)}</span>
      <button className="crew-card-x" aria-label={`${p.name} 빼기`} onClick={onRemove}>
        ✕
      </button>
      <div className="crew-card-cap">
        <b>{p.name}</b>
        {loss && <small>{loss}</small>}
      </div>
    </div>
  );
}

/**
 * 공사 인원 고르기(합친 안): 위에는 고른 사람이 큰 카드로 서고(최대 한도만큼, 빈 자리는 점선),
 * 오른쪽에 완료 시간과 인원별 비교. 아래는 후보 전원의 정보 목록(초상화·직업·체력·시공 숙련·빠지면 생기는 손실·스위치).
 * 좁은 곳(칸 정보 창의 인원 조정)에서는 컨테이너 너비에 맞춰 작게 접힌다(crew.css).
 */
export function CrewPicker({
  game,
  selected,
  onChange,
  limit,
  ms,
  self,
  need = 0,
  rule,
}: {
  game: GameState;
  selected: string[];
  onChange: (ids: string[]) => void;
  limit: number;
  /** 1명 기준 시간 */
  ms: number;
  /** 현장 책임자에게 필요한 시공 숙련(0이면 조건 없음) */
  need?: number;
  /** 지금 고치는 공사(그 공사 인원은 '다른 공사'로 표시하지 않는다) */
  self?: { building: number; room?: number };
  /** 참여 조건(굴착은 시공 숙련자만). 조건에 안 맞는 주민은 고를 수 없다 */
  rule?: CrewRule | null;
}) {
  const n = selected.length,
    people = living(game),
    foremanOk = hasForeman(
      people.filter((p) => selected.includes(p.id)),
      need,
    );
  // 사람마다 지금 생산하는 칸의 시간당 산출: 공사에 빠지면 그만큼 줄어든다
  const flow = useMemo(() => economy(game), [game]);
  const dutyFor = residentDutyReader(game, flow);
  const sort = useCandidateOrder();
  const sorted = orderCandidates(
    [...people].sort((a, b) => (rule ? Number(rule.test(b)) - Number(rule.test(a)) : 0)),
    sort.order,
    {
      dutyFor,
      eligible: (p) => (!rule || rule.test(p)) && workerEfficiency(p) > 0 && dutyFor(p).kind !== "away",
      specialty: (a, b) => constructionLevel(b) - constructionLevel(a) ||
        b.construction - a.construction || Number(b.role === "engineer") - Number(a.role === "engineer"),
    },
  );
  const losses = useMemo(() => {
    const out = new Map<string, string>();
    for (const f of Object.values(flow.facilities))
      for (const r of f.rooms) {
        if (!r.worker) continue;
        const best = (Object.keys(r.output) as Resource[])
          .filter((k) => r.output[k] > 0.05)
          .sort((a, b) => r.output[b] - r.output[a])[0];
        if (best) out.set(r.worker, `${RESOURCE_NAMES[best]} -${r.output[best].toFixed(1)}/h`);
      }
    return out;
  }, [flow]);
  const recommended = useMemo(
    () => new Set(suggestCrew(game, limit, need, rule?.test)),
    // 추천은 창을 열 때 정한다(게임이 흐를 때마다 바뀌면 헷갈린다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [limit, need],
  );
  // 예상 시간은 지금 배속 기준(공사는 배속을 따른다)
  const speed = jobSpeed(game),
    dur = (k: number) => formatDuration(ms / speed / crewFactor(k));
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const chosen = selected.map((id) => people.find((p) => p.id === id)).filter((p): p is Person => !!p);
  const totalLoss = chosen.map((p) => losses.get(p.id)).filter(Boolean);
  return (
    <div className="crew-picker">
      {need > 0 && (
        <div className={`crew-foreman ${foremanOk ? "" : "negative"}`}>
          현장 책임자: 시공 숙련 {need} 이상 1명 {foremanOk ? "✓" : "필요"}
        </div>
      )}
      <div className="crew-team" style={{ "--slots": limit } as CSSProperties}>
        <div className="crew-cards">
          {Array.from({ length: limit }, (_, i) =>
            chosen[i] ? (
              <CrewCard key={chosen[i].id} p={chosen[i]} loss={losses.get(chosen[i].id) ?? null} onRemove={() => toggle(chosen[i].id)} />
            ) : (
              <div key={`empty${i}`} className="crew-card empty" aria-hidden>
                + 아래에서 추가
              </div>
            ),
          )}
        </div>
        <div className="crew-time" aria-label="인원별 예상 시간">
          <span>완료까지</span>
          <b>{n ? dur(n) : "인원 없음"}</b>
          <span>
            {n}/{limit}명{speed > 1 ? ` · ${speed}배속` : ""}
          </span>
          <div className="crew-scale">
            {Array.from({ length: limit }, (_, i) => i + 1).map((k) => (
              <span key={k} className={k === n ? "on" : ""} title={dur(k)}>
                {k}명 {dur(k)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {rule && <div className="crew-rule">참여 조건: {rule.label}</div>}
      <div className="crew-list-label">후보 · 스위치로 넣고 빼기</div>
      <CandidateOrder control={sort} basis="시공 숙련이 높은 순" />
      <ul className="crew-list">
        {sorted.map((p) => {
            const checked = selected.includes(p.id),
              other = jobOf(game, p.id),
              elsewhere =
                other &&
                !(
                  self &&
                  other.building.id === self.building &&
                  (other.room ?? null) === (self.room ?? null)
                ),
              hurt = workerEfficiency(p) === 0,
              barred = !!rule && !rule.test(p),
              level = constructionLevel(p),
              loss = losses.get(p.id);
            return (
              <li key={p.id}>
                <label className={`crew-row ${checked ? "on" : ""} ${barred ? "barred" : ""}`}>
                  <ResidentPortrait id={p.id} name={p.name} gender={p.gender} role={p.role} morale={p.morale} injured={p.injury > 0} look={p.look} size={40} />
                  <span className="crew-who">
                    <span className="crew-who-name">
                      <PersonName game={game} person={p} className="crew-name" />
                      {recommended.has(p.id) && !barred && <em className="crew-rec">추천</em>}
                    </span>
                    <small>
                      {jobName(p.job) ?? ROLE_NAMES[p.role]} · 체력 {Math.round(p.health)}
                    </small>
                  </span>
                  <span className={`crew-skill ${need > 0 && level >= need ? "foreman" : ""}`}>
                    시공 숙련 Lv{level}
                    {need > 0 && level >= need ? " · 책임자" : ""}
                    <i>
                      <i style={{ width: `${Math.min(100, 15 + level * 28)}%` }} />
                    </i>
                  </span>
                  <span className="crew-loss">
                    {loss ? <b>빠지면 {loss}</b> : null}
                    <small>
                      {barred
                        ? rule!.label
                        : elsewhere
                          ? `다른 공사 중(${other.building.name}) → 옮김`
                          : hurt
                            ? "부상 · 회복 중"
                            : null}
                    </small>
                    <small>현재: <ResidentDuty duty={dutyFor(p)} /></small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="crew-switch"
                    checked={checked}
                    disabled={(!checked && n >= limit) || (barred && !checked)}
                    onChange={() => toggle(p.id)}
                  />
                </label>
              </li>
            );
          })}
      </ul>
      <small className="action-help">
        공사 인원은 생산에서 빠집니다{totalLoss.length ? ` (${totalLoss.join(" · ")})` : ""}. 한 명 늘 때마다 속도 +70%.
      </small>
    </div>
  );
}

/** 공사 시작 버튼: 누르면 인원을 고르고 착수한다 */
export function JobButton({
  game,
  act,
  command,
  children,
  primary = false,
  compact = false,
}: {
  game: GameState;
  act: Act;
  command: Command;
  children: ReactNode;
  primary?: boolean;
  compact?: boolean;
}) {
  const quote = jobQuote(game, command),
    need = jobForemanNeed(game, command),
    rule = jobEligibility(game, command),
    [crew, setCrew] = useState<string[] | null>(null);
  if (!quote) return null;
  const preview = actionInfo(game, command);
  if (crew === null)
    return (
      <div className={`action-control ${compact ? "compact" : ""}`}>
        <button
          className={primary ? "primary-button" : "secondary-button"}
          title={preview.reason || preview.cost}
          disabled={!preview.allowed && !preview.reason.includes("인원")}
          onClick={() => setCrew(suggestCrew(game, quote.crew, need, rule?.test))}
        >
          {children}
        </button>
        {(!compact || !preview.allowed) && (
          <small className={preview.allowed ? "action-help" : "action-help negative"}>
            {preview.allowed ? preview.cost : preview.reason}
          </small>
        )}
      </div>
    );
  const full = { ...command, crew } as Command,
    info = actionInfo(game, full);
  return (
    <div className="job-start">
      <div className="job-start-title">{children}</div>
      <CrewPicker
        game={game}
        selected={crew}
        onChange={setCrew}
        limit={quote.crew}
        ms={quote.ms}
        need={need}
        rule={rule}
      />
      <div className="job-start-actions">
        <button
          className="primary-button"
          disabled={!info.allowed}
          title={info.reason || info.cost}
          onClick={() => {
            act(full);
            setCrew(null);
          }}
        >
          착수
        </button>
        <button className="secondary-button" onClick={() => setCrew(null)}>
          취소
        </button>
      </div>
      <small className={info.allowed ? "action-help" : "action-help negative"}>
        {info.allowed ? info.cost : info.reason}
      </small>
    </div>
  );
}

/** 진행 중인 공사: 진행률·남은 시간·인원(바꾸기) */
export function JobProgress({
  game,
  act,
  building,
  room,
  compact = false,
}: {
  game: GameState;
  act: Act;
  building: number;
  room?: number;
  compact?: boolean;
}) {
  const now = useNow(1000),
    [edit, setEdit] = useState<string[] | null>(null);
  const ref = findJob(game, building, room);
  if (!ref) return null;
  const progress = liveProgress(game, ref, now),
    left = remainingMs(game, ref, now),
    crew = crewPeople(game, ref.job),
    limit = jobCrewLimit(game, ref),
    need = (ref.job as { foreman?: number }).foreman ?? 0,
    noForeman = crew.length > 0 && !hasForeman(crew, need),
    paused = !game.clock.speed,
    name =
      ref.building.id === 0 && ref.kind === "expand" ? "굴착" : JOB_NAMES[ref.kind],
    locked = game.ended || game.pendingSuccession;
  return (
    <div className={`job-progress ${compact ? "compact" : ""}`}>
      <div className="job-progress-head">
        <span>{name}</span>
        <b>{Math.floor(progress)}%</b>
        <strong className={crew.length && !paused && !noForeman ? "" : "warning"}>
          {!crew.length
            ? "인원 없음 · 멈춤"
            : noForeman
              ? `시공 ${need} 책임자 없음 · 멈춤`
              : paused
              ? "일시정지"
              : `남은 시간 ${formatDuration(left)}`}
        </strong>
      </div>
      <div className="job-bar" aria-hidden>
        <i style={{ width: `${progress}%` }} />
      </div>
      {edit === null ? (
        <div className="job-crew">
          <span>
            {crew.length
              ? crew.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && " · "}
                    <PersonName game={game} person={p} />
                  </span>
                ))
              : "배정된 주민 없음"}{" "}
            <small>
              ({crew.length}/{limit}명)
            </small>
          </span>
          {!locked && (
            <button
              className="link-button"
              onClick={() => setEdit(crew.map((p) => p.id))}
            >
              인원 조정
            </button>
          )}
        </div>
      ) : (
        <>
          <CrewPicker
            game={game}
            selected={edit}
            onChange={setEdit}
            limit={limit}
            ms={ref.job.durationMs ?? 0}
            self={{ building, room }}
            need={need}
            rule={
              ref.kind === "expand"
                ? jobEligibility(game, { type: "expand", building: ref.building.id })
                : null
            }
          />
          <div className="job-start-actions">
            <button
              className="primary-button"
              onClick={() => {
                act({ type: "crew", building, room, people: edit });
                setEdit(null);
              }}
            >
              인원 적용
            </button>
            <button className="secondary-button" onClick={() => setEdit(null)}>
              취소
            </button>
          </div>
        </>
      )}
    </div>
  );
}
