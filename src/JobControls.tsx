// 공사 인원 배정: 시작할 때 인원을 고르고, 진행 중에는 남은 시간을 보며 인원을 바꾼다.
// 공사는 실제 시간으로 진행한다. 인원이 많을수록 빨라지고, 공사마다 배정 한도가 있다.
import PersonName from "./PersonName";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Command, GameState, Person } from "./model";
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
import { workerEfficiency } from "./economy";
import { ROLE_NAMES } from "./data";
import {
  crewFactor,
  crewPeople,
  findJob,
  formatDuration,
  jobOf,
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
  restore: "건물 복구",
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
    foremanOk = hasForeman(
      living(game).filter((p) => selected.includes(p.id)),
      need,
    );
  return (
    <div className="crew-picker">
      {need > 0 && (
        <div className={`crew-foreman ${foremanOk ? "" : "negative"}`}>
          현장 책임자: 시공 숙련 {need} 이상 1명 {foremanOk ? "✓" : "필요"}
        </div>
      )}
      <div className="crew-picker-head">
        <span>
          작업 인원 <b>{n}</b>/{limit}명
        </span>
        <strong>{n ? `약 ${formatDuration(ms / crewFactor(n))}` : "인원 없음"}</strong>
      </div>
      <div className="crew-scale" aria-label="인원별 예상 시간">
        {Array.from({ length: limit }, (_, i) => i + 1).map((k) => (
          <span key={k} className={k === n ? "on" : ""}>
            {k}명 {formatDuration(ms / crewFactor(k))}
          </span>
        ))}
      </div>
      {rule && <div className="crew-rule">참여 조건: {rule.label}</div>}
      <ul>
        {living(game)
          // 조건에 맞는 주민을 위로
          .sort((a, b) => (rule ? Number(rule.test(b)) - Number(rule.test(a)) : 0))
          .map((p) => {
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
            barred = !!rule && !rule.test(p);
          return (
            <li key={p.id}>
              <label className={`${checked ? "on" : ""} ${barred ? "barred" : ""}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={(!checked && n >= limit) || (barred && !checked)}
                  onChange={() =>
                    onChange(
                      checked ? selected.filter((id) => id !== p.id) : [...selected, p.id],
                    )
                  }
                />
                <PersonName game={game} person={p} className="crew-name" />
                <small>
                  {ROLE_NAMES[p.role]}
                  {" · "}
                  <span className={need > 0 && constructionLevel(p) >= need ? "crew-foreman-ok" : ""}>
                    시공 {constructionLevel(p)}
                    {need > 0 && constructionLevel(p) >= need ? " 책임자" : ""}
                  </span>
                  {" · "}
                  {barred
                    ? rule!.label
                    : elsewhere
                    ? `다른 공사 중(${other.building.name}) → 옮김`
                    : hurt
                      ? "부상 · 회복 중"
                      : p.task}
                </small>
              </label>
            </li>
          );
        })}
      </ul>
      <small className="action-help">
        공사 인원은 생산에서 빠집니다. 한 명 늘 때마다 속도 +70%.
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
