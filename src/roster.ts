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
  /** 따로 둔 풀: gang = 현역 갱단원(이벤트로만 합류) */
  pool?: "gang";
  /** 갱단 풀: 소속 갱단 id(src/gangs.ts) */
  affiliation?: string;
  /** 전직 갱단원(출신 gang): 어느 조직이었는지 */
  formerGang?: string;
}
export const JOBS = data.jobs as Record<string, Job>;
/** 명부 전체(갱단 풀 포함). 초상화·아이디 찾기용 */
export const ALL_ROSTER = data.people as RosterEntry[];
/**
 * 게임에 나올 수 있는 사람(시작 인원·방문자·원래 주민·지도자 고르기). 갱단 풀은 뺀다 —
 * 현역 갱단원이라 처음엔 우리 무리에 들어올 수 없고, 나중에 설계할 이벤트로만 '전직 갱단원'이 되어 합류한다.
 */
export const ROSTER = ALL_ROSTER.filter((e) => !e.pool);
/** 갱단 풀(소속 갱단 affiliation) */
export const GANG_POOL = ALL_ROSTER.filter((e) => e.pool === "gang");
export const PORTRAIT_NEGATIVE = data.negative;
export const rosterById = (id: string) => ALL_ROSTER.find((e) => e.id === id);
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
