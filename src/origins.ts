// 시작 선택: 맵 목록, 지도자 출신 배경, 주민 특성(작은 장단점), 무작위 부하 뽑기.
import type { BackgroundId, Gender, Person, ResidentLookChoice, Role, TraitId } from "./model";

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
  guard: { name: "전직 경비대", description: "탐사대 전투력 ×1.15" },
  engineer: { name: "기술자 집안", description: "복구·칸 공사 속도 ×1.2 · 지도자 시공 숙련 +1(첫 굴착 가능)" },
  farmer: { name: "농가 출신", description: "식량 생산 ×1.1" },
  merchant: { name: "떠돌이 상인", description: "선물 보급 관계 +4 추가" },
};

export const TRAITS: Record<TraitId, { name: string; description: string; good: boolean }> = {
  diligent: { name: "부지런함", description: "생산 +15% · 작업 숙련 경험 ×1.25", good: true },
  handy: { name: "손재주", description: "복구·칸 공사 +25% · 시공 숙련 경험 ×1.25", good: true },
  tough: { name: "튼튼함", description: "부상 회복 ×1.5", good: true },
  cheerful: { name: "낙천적", description: "사기 회복 +0.1/h · 누구와도 안 맞는 궁합이 없음", good: true },
  sharpshooter: { name: "명사수", description: "전투 기여 ×1.3", good: true },
  glutton: { name: "대식가", description: "식량 소비 ×1.4", good: false },
  timid: { name: "겁쟁이", description: "전투 기여 ×0.6", good: false },
};

type WithTrait = Pick<Person, "trait">;
/** 생산 배수(특성·배경) */
export const outputFactor = (p: WithTrait, food: boolean, background: BackgroundId | null) =>
  (p.trait === "diligent" ? 1.15 : 1) * (food && background === "farmer" ? 1.1 : 1);
/** 복구·칸 공사 배수 */
export const repairFactor = (p: WithTrait, background: BackgroundId | null) =>
  (p.trait === "handy" ? 1.25 : 1) * (background === "engineer" ? 1.2 : 1);
/** 식량 소비 배수 */
export const foodFactor = (p: WithTrait) => (p.trait === "glutton" ? 1.4 : 1);
/** 시간당 추가 사기 회복 */
export const moraleBonus = (p: WithTrait) => (p.trait === "cheerful" ? 0.1 : 0);
/** 부상 회복 배수 */
export const injuryFactor = (p: WithTrait) => (p.trait === "tough" ? 1.5 : 1);
/** 전투 기여 배수 */
export const combatFactor = (p: WithTrait, background: BackgroundId | null) =>
  (p.trait === "sharpshooter" ? 1.3 : p.trait === "timid" ? 0.6 : 1) * (background === "guard" ? 1.15 : 1);
/** 선물 보급의 추가 관계 */
export const giftBonus = (background: BackgroundId | null) => (background === "merchant" ? 4 : 0);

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

export interface FollowerDraft {
  name: string;
  gender: Gender;
  role: Role;
  trait: TraitId;
  skill: number;
  look: ResidentLookChoice;
}
/** 무작위 부하 한 명(뽑을 때마다 특성·성별·이름·역할·외모가 달라진다). 이미 쓴 이름은 피한다. */
export function rollFollower(used: string[], random: () => number = Math.random): FollowerDraft {
  const pool = FOLLOWER_NAMES.filter(([n]) => !used.includes(n)),
    [name, gender] = pool[Math.floor(random() * pool.length)] ?? ["떠돌이", "female"],
    styles = HAIR_STYLES[gender];
  return {
    name,
    gender,
    role: ROLES[Math.floor(random() * ROLES.length)],
    trait: TRAIT_IDS[Math.floor(random() * TRAIT_IDS.length)],
    skill: Math.round((0.9 + random() * 0.5) * 10) / 10,
    look: {
      skin: Math.floor(random() * 4),
      hair: Math.floor(random() * 5),
      style: styles[Math.floor(random() * styles.length)],
    },
  };
}
