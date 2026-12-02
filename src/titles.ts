// 주민의 특별한 직책(지도자, 앞으로 책사·행동대장 등). 이름 옆 뱃지는 모두 여기서 정한다.
//
// 새 직책을 더하는 법:
//   1. TitleId에 아이디를 더한다(예: "strategist").
//   2. TITLES에 항목을 더한다: 이름·색(tone)·순서와, 지금 그 직책을 가진 주민 아이디를 돌려주는 holders.
//      직책을 상태로 저장해야 하면 GameState에 칸을 만들고(저장 이관·검증은 save.ts) holders가 그것을 읽는다.
//   3. 화면은 고칠 필요 없다. 이름을 그리는 곳은 PersonName(뱃지)·nameWithTitles(글자만 되는 곳)를 쓴다.
import type { GameState, Person } from "./model";

export type TitleId = "leader";
/** 뱃지 색: gold(최고 직책), accent(일반 직책), muted(보조 표시) */
export type TitleTone = "gold" | "accent" | "muted";
export interface TitleInfo {
  id: TitleId;
  /** 뱃지 글자 */
  name: string;
  /** 직책 설명(뱃지 툴팁) */
  description: string;
  tone: TitleTone;
  /** 여러 직책이면 작은 수가 앞 */
  order: number;
  /** 지금 이 직책을 가진 주민 아이디들 */
  holders: (s: GameState) => string[];
}

export const TITLES: Record<TitleId, TitleInfo> = {
  leader: {
    id: "leader",
    name: "지도자",
    description: "공동체를 이끄는 사람. 사망하면 계승을 결정해야 합니다.",
    tone: "gold",
    order: 0,
    holders: (s) => [s.leader],
  },
};

/** 이 주민의 직책들(순서대로). 떠나거나 죽은 사람도 기록 화면을 위해 그대로 돌려준다 */
export function titlesOf(s: GameState, person: Pick<Person, "id"> | string): TitleInfo[] {
  const id = typeof person === "string" ? person : person.id;
  return Object.values(TITLES)
    .filter((t) => t.holders(s).includes(id))
    .sort((a, b) => a.order - b.order);
}

/** 뱃지를 못 그리는 곳(select의 option, aria-label 등)에 쓰는 글자: "단비 · 지도자" */
export function nameWithTitles(s: GameState, p: Pick<Person, "id" | "name">) {
  const titles = titlesOf(s, p);
  return titles.length ? `${p.name} · ${titles.map((t) => t.name).join(" · ")}` : p.name;
}
