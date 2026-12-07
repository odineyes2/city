// 시작 선택: 맵 목록, 지도자 출신 배경, 주민 특성(작은 장단점), 무작위 부하 뽑기.
import type { BackgroundId, Gender, Person, ResidentLookChoice, Role, RosterInfo, TraitId } from "./model";
import { pickRoster } from "./roster";
import { startingConstruction } from "./construction";

export const MAPS = {
  "basic-1": {
    name: "기본맵 1",
    subtitle: "잔해의 도시 · 새벽 지구",
    description:
      "지하 환승역 쉘터에서 시작하는 5×4 블록의 폐허 도심. 세 세력(교각 연맹·흰탑 자치령·철의 조합)이 주변 블록을 차지하고 있다.",
  },
} as const;
export type MapId = keyof typeof MAPS;
export const DEFAULT_MAP: MapId = "basic-1";

export const BACKGROUNDS: Record<BackgroundId, { name: string; description: string }> = {
  guard: { name: "전직 경비대", description: "본인 전투 기여 ×1.15" },
  engineer: { name: "기술자 집안", description: "본인 복구·칸 공사 속도 ×1.2 · 시공 숙련 +1(바로 굴착 가능)" },
  farmer: { name: "농가 출신", description: "본인 식량 생산 ×1.1" },
  merchant: { name: "떠돌이 상인", description: "지도자일 때 선물 보급 관계 +4" },
  gang: { name: "전직 갱단원", description: "갱단 건물 협상 보정 +2 · 합류할 때 사기 -10" },
};
/** 합류할 때 깎이는 사기(전직 갱단원: 다른 주민이 아직 경계한다) */
export const GANG_JOIN_MORALE = 10;

export const TRAITS: Record<TraitId, { name: string; description: string; good: boolean }> = {
  diligent: { name: "부지런함", description: "생산 +15% · 작업 숙련 경험 ×1.25", good: true },
  handy: { name: "손재주", description: "복구·칸 공사 +25% · 시공 숙련 경험 ×1.25", good: true },
  tough: { name: "튼튼함", description: "부상 회복 ×1.5", good: true },
  cheerful: { name: "낙천적", description: "사기 회복 +0.1/h · 누구와도 안 맞는 궁합이 없음", good: true },
  sharpshooter: { name: "명사수", description: "전투 기여 ×1.3", good: true },
  glutton: { name: "대식가", description: "식량 소비 ×1.4", good: false },
  timid: { name: "겁쟁이", description: "전투 기여 ×0.6", good: false },
};

// 특성·출신 배경 효과는 모두 그 사람 단위다(지도자도 같은 규칙). 떠돌이 상인만 '지도자일 때' 효과.
type WithTrait = Pick<Person, "trait"> & { background?: BackgroundId | null };
/** 생산 배수(본인 특성·배경) */
export const outputFactor = (p: WithTrait, food: boolean) =>
  (p.trait === "diligent" ? 1.15 : 1) * (food && p.background === "farmer" ? 1.1 : 1);
/** 복구·칸 공사 배수(본인 특성·배경) */
export const repairFactor = (p: WithTrait) =>
  (p.trait === "handy" ? 1.25 : 1) * (p.background === "engineer" ? 1.2 : 1);
/** 식량 소비 배수 */
export const foodFactor = (p: WithTrait) => (p.trait === "glutton" ? 1.4 : 1);
/** 시간당 추가 사기 회복 */
export const moraleBonus = (p: WithTrait) => (p.trait === "cheerful" ? 0.1 : 0);
/** 부상 회복 배수 */
export const injuryFactor = (p: WithTrait) => (p.trait === "tough" ? 1.5 : 1);
/** 전투 기여 배수(본인 특성·배경) */
export const combatFactor = (p: WithTrait) =>
  (p.trait === "sharpshooter" ? 1.3 : p.trait === "timid" ? 0.6 : 1) * (p.background === "guard" ? 1.15 : 1);
/** 선물 보급의 추가 관계: 지금 지도자가 떠돌이 상인 출신이면 */
export const giftBonus = (leader: WithTrait | undefined) => (leader?.background === "merchant" ? 4 : 0);

/**
 * 인물의 공통 틀. 지도자·부하·방문자·기본 주민 모두 이 항목으로 만든다.
 * (외모·이름은 사람마다 고르거나 뽑고, 시공 숙련은 역할·배경에서 정해진다)
 */
export interface PersonDraft extends RosterInfo {
  name: string;
  gender: Gender;
  role: Role;
  trait: TraitId | null;
  background: BackgroundId | null;
  skill: number;
  look: ResidentLookChoice | null;
}
/** 무작위로 뽑는 사람이 출신 배경을 가질 확률 */
export const BACKGROUND_CHANCE = 0.3;
/** 무작위로 굴릴 수 있는 출신(전직 갱단원은 명부에서 정한 사람만) */
export const BACKGROUND_IDS = (Object.keys(BACKGROUNDS) as BackgroundId[]).filter((b) => b !== "gang");
/** 무작위 숙련(0.9~1.4) */
export const rollSkill = (random: () => number = Math.random) => Math.round((0.9 + random() * 0.5) * 10) / 10;
/** 역할·특성·배경·숙련을 뽑는다(부하·방문자·지도자 숙련 모두 같은 규칙) */
export function rollTraits(random: () => number = Math.random) {
  return {
    role: ROLES[Math.floor(random() * ROLES.length)],
    trait: TRAIT_IDS[Math.floor(random() * TRAIT_IDS.length)],
    skill: rollSkill(random),
    background: random() < BACKGROUND_CHANCE ? BACKGROUND_IDS[Math.floor(random() * BACKGROUND_IDS.length)] : null,
  };
}
/** 초안으로 주민 한 명을 만든다(모든 인물이 이 함수를 거친다) */
export function personFrom(draft: PersonDraft, id: string, extra: Partial<Person> = {}): Person {
  return {
    id,
    name: draft.name,
    gender: draft.gender,
    role: draft.role,
    trait: draft.trait,
    background: draft.background,
    look: draft.look ? { ...draft.look } : null,
    skill: draft.skill,
    ...(draft.job ? { job: draft.job } : {}),
    ...(draft.nation ? { nation: draft.nation } : {}),
    ...(draft.android ? { android: true } : {}),
    construction: startingConstruction(draft.role, draft.background === "engineer"),
    morale: 78,
    health: 100,
    hunger: 0,
    thirst: 0,
    injury: 0,
    alive: true,
    task: "대기",
    assignment: null,
    workplace: null,
    home: null,
    ...extra,
    ...(draft.background === "gang" ? { morale: Math.max(0, (extra.morale ?? 78) - GANG_JOIN_MORALE) } : {}),
  };
}

/** 부하 이름 후보(이름·성별) */
export const FOLLOWER_NAMES: [string, Gender][] = [
  ["윤서", "female"], ["도윤", "male"], ["하린", "female"], ["서진", "male"], ["지호", "male"],
  ["수아", "female"], ["이준", "male"], ["나래", "female"], ["민재", "male"], ["해솔", "female"],
  ["가온", "female"], ["하람", "male"], ["새봄", "female"], ["태오", "male"], ["다온", "female"],
  ["로운", "male"], ["은솔", "female"], ["시우", "male"], ["보람", "female"], ["건우", "male"],
  ["여름", "female"], ["한결", "male"], ["다솜", "female"], ["우진", "male"], ["소이", "female"],
  ["강산", "male"], ["아라", "female"], ["누리", "male"], ["예린", "female"], ["준호", "male"],
];
/** 지도자 이름 후보(부하·방문자 이름과 겹치지 않게 따로 둔다) */
export const LEADER_NAMES: Record<Gender, string[]> = {
  female: ["서하", "유나", "채원", "지안", "다인", "하은", "세아", "이나", "연우", "슬기", "단비", "초아", "마루", "온유", "라희"],
  male: ["현우", "지훈", "도겸", "승민", "태윤", "진혁", "무진", "선우", "정원", "범석", "한빛", "이안", "규현", "동하", "석진"],
};
/** 무작위 지도자 이름: 고른 성별에 맞추고, 지금 이름과 쓰고 있는 이름은 피한다 */
export function randomLeaderName(gender: Gender, avoid: string[] = [], random: () => number = Math.random) {
  const all = LEADER_NAMES[gender],
    pool = all.filter((n) => !avoid.includes(n));
  const list = pool.length ? pool : all;
  return list[Math.floor(random() * list.length)];
}
const ROLES: Role[] = ["farmer", "engineer", "scavenger", "guard"];
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
export const HAIR_STYLES = { female: ["long", "ponytail", "bob"], male: ["short", "crop", "swept"] } as const;

export type FollowerDraft = PersonDraft & { trait: TraitId; look: ResidentLookChoice; rosterId?: string };
/** 무작위 부하 한 명: 명부에서 아직 안 뽑은 사람(이름으로 피한다). 명부가 바닥나면 예전처럼 이름 목록에서 만든다. */
export function rollFollower(used: string[], random: () => number = Math.random): FollowerDraft {
  const e = pickRoster({ ids: [], names: used }, random);
  if (e)
    return {
      name: e.name,
      gender: e.gender,
      role: e.role,
      trait: e.trait,
      background: e.background,
      skill: e.skill,
      look: { ...e.look },
      job: e.job,
      nation: e.nation,
      ...(e.android ? { android: true } : {}),
      rosterId: e.id,
    };
  const pool = FOLLOWER_NAMES.filter(([n]) => !used.includes(n)),
    [name, gender] = pool[Math.floor(random() * pool.length)] ?? ["떠돌이", "female"],
    styles = HAIR_STYLES[gender],
    rolled = rollTraits(random);
  return {
    name,
    gender,
    ...rolled,
    look: {
      skin: Math.floor(random() * 4),
      hair: Math.floor(random() * 7),
      style: styles[Math.floor(random() * styles.length)],
    },
  };
}
