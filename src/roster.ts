// 등장인물 명부(원본 scripts/roster.py → src/data/roster.json, 검토용 docs/ROSTER.md).
// 시작 부하·방문자·되찾은 구역의 원래 주민은 모두 여기서, 이번 판에 아직 나오지 않은 사람을 뽑는다.
// 명부 사람의 주민 아이디는 명부 번호(r001…)라서 소품·개인 색이 초상화 프롬프트와 같다.
import data from "./data/roster.json";
import type { BackgroundId, Gender, ResidentLookChoice, Role, TraitId } from "./model";

export interface Job {
  name: string;
  role: Role;
  description: string;
}
export interface RosterEntry {
  id: string;
  name: string;
  gender: Gender;
  nation: string;
  /** 나이(안드로이드는 가동 연수) */
  age: number;
  android: boolean;
  job: string;
  role: Role;
  trait: TraitId;
  background: BackgroundId | null;
  skill: number;
  look: ResidentLookChoice;
  story: string;
  /** 초상화 프롬프트(명단 확정 전에는 그림 대신 이것만 둔다) */
  prompt: string;
}
export const JOBS = data.jobs as Record<string, Job>;
export const ROSTER = data.people as RosterEntry[];
export const PORTRAIT_NEGATIVE = data.negative;
export const rosterById = (id: string) => ROSTER.find((e) => e.id === id);
/** 명부 사람의 초상화 그림(public/portraits/<번호>.webp). 명부 밖 사람은 null(그림 대신 SVG 초상) */
export const portraitOf = (id: string) => (rosterById(id) ? `/portraits/${id}.webp` : null);
/** 배경을 지운 초상화(public/portraits-cut, 대화·전투 무대처럼 사람만 떠야 하는 곳). 명부 밖이면 null */
export const cutoutOf = (id: string) => (rosterById(id) ? `/portraits-cut/${id}.webp` : null);
/** 직업 이름(없으면 null) */
export const jobName = (job: string | undefined) => (job && JOBS[job]?.name) || null;

/** 아직 나오지 않은 명부 사람 하나. 다 나왔으면 null(그때는 예전처럼 이름 목록에서 만든다) */
export function pickRoster(
  used: { ids: Iterable<string>; names?: Iterable<string> },
  random: () => number,
  filter: (e: RosterEntry) => boolean = () => true,
): RosterEntry | null {
  const ids = new Set(used.ids),
    names = new Set(used.names ?? []);
  const pool = ROSTER.filter((e) => !ids.has(e.id) && !names.has(e.name) && filter(e));
  return pool.length ? pool[Math.floor(random() * pool.length)] : null;
}
