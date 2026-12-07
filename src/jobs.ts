// 실제 시간 공사: 배정 인원·남은 시간 계산과 정산. 진행은 저장된 progress + 경과 시간으로 계산한다.
import { JOBS } from "./config";
import { repairFactor } from "./origins";
import { hasForeman } from "./construction";
import type { Building, GameState, JobCrew, Project, RoomBuild } from "./model";

/** n명이 붙으면 1명보다 몇 배 빠른가 */
export const crewFactor = (n: number) => (n <= 0 ? 0 : 1 + JOBS.extraWorker * (n - 1));
/** 1명 기준 시간. 최대 인원으로도 JOBS.minMs보다 짧아지지 않게 맞춘다. */
export const jobDuration = (ms: number, maxCrew: number) =>
  Math.round(Math.max(ms, JOBS.minMs * crewFactor(maxCrew)));

export type JobKind = "room" | "restore" | "convert" | "expand" | "merge";
export interface JobRef {
  building: Building;
  /** 칸 공사면 칸 번호 */
  room?: number;
  kind: JobKind;
  job: (Project | RoomBuild) & Partial<JobCrew>;
  progress: number;
  setProgress: (v: number) => void;
}
/** 진행 중인 모든 공사(건물 공사 + 칸 공사) */
export function listJobs(s: GameState): JobRef[] {
  const out: JobRef[] = [];
  for (const b of s.buildings) {
    if (b.owner !== "player") continue;
    // 쉘터 굴착은 운영 중에 진행한다
    if (b.project && (b.status === "restoring" || (b.id === 0 && b.project.kind === "expand")))
      out.push({
        building: b,
        kind: b.project.kind,
        job: b.project,
        progress: b.progress,
        setProgress: (v) => (b.progress = v),
      });
    b.rooms.forEach((r, i) => {
      const build = r.build;
      if (build)
        out.push({
          building: b,
          room: i,
          kind: "room",
          job: build,
          progress: build.progress,
          setProgress: (v) => (build.progress = v),
        });
    });
  }
  return out;
}
export function findJob(s: GameState, building: number, room?: number) {
  return listJobs(s).find(
    (j) => j.building.id === building && (j.room ?? null) === (room ?? null),
  );
}
/** 주민이 지금 배정된 공사 */
export const jobOf = (s: GameState, person: string) =>
  listJobs(s).find((j) => j.job.crew?.includes(person));
export const crewPeople = (s: GameState, job: { crew?: string[] }) =>
  (job.crew ?? [])
    .map((id) => s.people.find((p) => p.id === id && p.alive))
    .filter((p): p is GameState["people"][number] => !!p);
/** 공사가 지금 진행되는 속도(1/ms). 게임 배속을 따르고, 일시정지·종료 중에는 멈춘다. */
export function jobRate(s: GameState, job: JobRef["job"], crew = crewPeople(s, job)) {
  if (!s.clock.speed || s.ended || s.pendingSuccession || !job.durationMs) return 0;
  if (!crew.length) return 0;
  // 현장 책임자(필요한 시공 숙련을 갖춘 주민)가 빠지면 멈춘다
  if (!hasForeman(crew, (job as { foreman?: number }).foreman ?? 0)) return 0;
  const skill =
    crew.reduce((n, p) => n + repairFactor(p), 0) / crew.length;
  // 배속을 따른다(2배속이면 2배 빠르게). 부재 중에는 저장을 불러올 때 1배속으로 정산한다(save.ts).
  return (crewFactor(crew.length) * skill * s.clock.speed) / job.durationMs;
}
/** 화면에 보이는 공사 예상 시간의 배속(일시정지면 1배속 기준으로 보여 준다) */
export const jobSpeed = (s: GameState) => s.clock.speed || 1;
/** 지금 시각 기준 진행률(0~100) */
export function liveProgress(s: GameState, ref: JobRef, now: number) {
  const since = Math.max(0, now - (ref.job.tickedAt ?? now));
  return Math.min(100, ref.progress + jobRate(s, ref.job) * since * 100);
}
/** 남은 실제 시간(ms). 인원이 없으면 Infinity */
export function remainingMs(s: GameState, ref: JobRef, now: number) {
  const rate = jobRate(s, ref.job);
  if (!rate) return Infinity;
  return ((100 - liveProgress(s, ref, now)) / 100) / rate;
}
/** 진행을 now까지 정산하고 죽은 주민을 인원에서 뺀다(상태를 직접 바꾼다). */
export function settleJobs(s: GameState, now: number) {
  for (const ref of listJobs(s)) {
    ref.setProgress(liveProgress(s, ref, now));
    ref.job.tickedAt = now;
    ref.job.crew = (ref.job.crew ?? []).filter((id) =>
      s.people.some((p) => p.id === id && p.alive),
    );
  }
}
/** 부재 중 공사 정산: 배속과 상관없이 1배속(실제 시간)으로 now까지 진행한다. 흐른 시간이 없으면 건드리지 않는다. */
export function settleOffline(s: GameState, now: number) {
  const speed = s.clock.speed;
  if (speed <= 1) return;
  s.clock.speed = 1;
  for (const ref of listJobs(s))
    if (now > (ref.job.tickedAt ?? now)) {
      ref.setProgress(liveProgress(s, ref, now));
      ref.job.tickedAt = now;
    }
  s.clock.speed = speed;
}
/** 정산이 필요한가: 끝난 공사, 사라진 인원, 오래된 정산 */
export function needsSettle(s: GameState, now: number) {
  return listJobs(s).some(
    (ref) =>
      liveProgress(s, ref, now) >= 100 ||
      (ref.job.crew ?? []).some((id) => !s.people.some((p) => p.id === id && p.alive)) ||
      (jobRate(s, ref.job) > 0 && now - (ref.job.tickedAt ?? 0) >= JOBS.settleMs),
  );
}
/** 사람이 읽는 시간: 45초, 3분 20초, 2시간 5분, 1일 3시간 */
export function formatDuration(ms: number) {
  if (!Number.isFinite(ms)) return "멈춤";
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(sec / 86400),
    h = Math.floor((sec % 86400) / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = sec % 60;
  if (d) return `${d}일${h ? ` ${h}시간` : ""}`;
  if (h) return `${h}시간${m ? ` ${m}분` : ""}`;
  if (m) return `${m}분${s && m < 10 ? ` ${s}초` : ""}`;
  return `${s}초`;
}
