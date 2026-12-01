// 시공 숙련: 증축(쉘터는 굴착)으로 새 층을 열 때 공사 인원 중 한 명(현장 책임자)이 갖춰야 하는 기술.
// 첫 층 해금(2단계)은 숙련 없이 되고, 그 위로는 단계마다 요구치가 오른다. 5단계 위로는 마천루·메가빌딩 구간에서만 오른다.
import { CONSTRUCTION, GROWTH } from "./config";
import type { Person, Project } from "./model";

type Builder = Pick<Person, "construction">;

/** 지금 시공 숙련 단계(정수) */
export const constructionLevel = (p: Builder) =>
  Math.min(CONSTRUCTION.maxLevel, Math.floor(p.construction ?? 0));

/** next단계로 증축(굴착)하려면 필요한 현장 책임자의 시공 숙련 */
export function expandRequirement(next: number) {
  if (next <= 2) return 0;
  if (next < GROWTH.skyscraperLevel) return next - 2;
  if (next < GROWTH.megaLevel) return 4;
  return CONSTRUCTION.maxLevel;
}

/** 쉘터 암반 굴착은 시공 숙련이 있는(1 이상) 주민만 참여할 수 있다 */
export const DIG_MIN_LEVEL = 1;
export const canDig = (p: Builder) => constructionLevel(p) >= DIG_MIN_LEVEL;

/** 인원 중 숙련 need 이상인 사람이 있는가(need 0이면 언제나 참) */
export const hasForeman = (crew: Builder[], need: number) =>
  need <= 0 || crew.some((p) => constructionLevel(p) >= need);

/** 공사 하나를 마쳤을 때 이 주민이 얻는 경험 */
export function constructionGain(
  p: Pick<Person, "construction" | "role" | "trait">,
  kind: Project["kind"] | "room",
  level = 1,
) {
  const base =
    CONSTRUCTION.gain[kind] +
    (kind === "expand" ? CONSTRUCTION.expandGainPerLevel * level : 0);
  return (
    (base *
      (p.role === "engineer" ? CONSTRUCTION.engineerBonus : 1) *
      (p.trait === "handy" ? CONSTRUCTION.handyBonus : 1)) /
    (1 + CONSTRUCTION.slow * constructionLevel(p))
  );
}

/** 경험을 더하고, 숙련이 올랐으면 새 단계를 돌려준다 */
export function addConstruction(
  p: Pick<Person, "construction" | "role" | "trait">,
  kind: Project["kind"] | "room",
  level = 1,
): number | null {
  const before = constructionLevel(p);
  if (before >= CONSTRUCTION.maxLevel) return null;
  p.construction = Math.min(
    CONSTRUCTION.maxLevel,
    Math.round(((p.construction ?? 0) + constructionGain(p, kind, level)) * 1000) / 1000,
  );
  const after = constructionLevel(p);
  return after > before ? after : null;
}

/** 시작할 때 시공 숙련: 기술자 역할 0.5, 기술자 출신 지도자 +1 */
export const startingConstruction = (role: Person["role"], engineerBackground = false) =>
  (role === "engineer" ? 0.5 : 0) + (engineerBackground ? 1 : 0);

/** 화면 표시: "시공 2 · 다음 40%" (상한이면 "시공 5 · 최고") */
export function constructionText(p: Builder) {
  const level = constructionLevel(p);
  if (level >= CONSTRUCTION.maxLevel) return `시공 ${level} · 최고`;
  return `시공 ${level} · 다음 ${Math.floor(((p.construction ?? 0) - level) * 100)}%`;
}
