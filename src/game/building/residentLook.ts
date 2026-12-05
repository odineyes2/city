// 주민 외모: 아이디에서 정해지는 피부·머리색·머리 모양. 건물 안 인물과 초상화가 같은 값을 쓴다.
import type { Gender, ResidentLookChoice, Role } from "../../model";

export type HairStyle =
  // 여성
  | "long"
  | "ponytail"
  | "bob"
  // 남성
  | "short"
  | "crop"
  | "swept";
/** 사람마다 하나씩 붙는 소품(아이디로 정해진다). 건물 안 인물·초상화가 같은 값을 쓴다. */
export type Accessory = "scarf" | "backpack" | "bandana" | "goggles" | "headphones" | "flower" | "bandaid";
export const ACCESSORIES: Accessory[] = ["scarf", "backpack", "bandana", "goggles", "headphones", "flower", "bandaid"];
export interface ResidentLook {
  skin: number;
  hair: number;
  style: HairStyle;
  shirt: number;
  /** 개인 색: 작업복은 역할별로 같고, 소품(스카프·두건·배낭 등)이나 완장이 이 색이다 */
  accent: number;
  accessory: Accessory;
}
/** 칙칙한 화면에서 사람이 눈에 띄도록 밝은 개인 색 */
export const ACCENTS = [0xe0604f, 0xe8a23c, 0xf1d35a, 0x6cc6a4, 0x5aa9e6, 0xa883d8, 0xe882a9, 0x9fd25c];
export const SKINS = [0xc39f7d, 0xb48b6d, 0xd1b395, 0x95785d];
export const HAIRS = [0x393b30, 0x5a4434, 0x807f67, 0x2b2622, 0x6e5340, 0x9a5a3c, 0xb59a6a];
export const UNIFORM: Record<Role, number> = {
  farmer: 0x8f9d6f,
  engineer: 0xc3ad75,
  scavenger: 0x879d9b,
  guard: 0x798978,
};
export const seedOf = (id: string) =>
  [...id].reduce((n, c) => n + c.charCodeAt(0), 0);
/** 직접 고른 외모(choice)가 있으면 그것을, 없으면 아이디로 정해진 외모를 쓴다. */
export function residentLook(
  id: string,
  gender: Gender,
  role: Role,
  choice?: ResidentLookChoice | null,
): ResidentLook {
  const seed = seedOf(id),
    styles: HairStyle[] = gender === "female" ? ["long", "ponytail", "bob"] : ["short", "crop", "swept"],
    // 개인 색·소품은 직접 고른 외모와 상관없이 아이디로 정한다
    accent = ACCENTS[(seed * 5 + 3) % ACCENTS.length],
    accessory = ACCESSORIES[(seed * 11 + 1) % ACCESSORIES.length];
  if (choice)
    return {
      skin: SKINS[choice.skin] ?? SKINS[0],
      hair: HAIRS[choice.hair] ?? HAIRS[0],
      // 성별과 맞지 않는 머리 모양이면 그 성별의 첫 모양
      style: styles.includes(choice.style) ? choice.style : styles[0],
      shirt: UNIFORM[role],
      accent,
      accessory,
    };
  // 머리색·머리 모양은 아이디를 잘 섞은 값으로 고른다
  // (예전 (seed*7)%7·(seed*3)%3은 언제나 0이라 자동 외모가 모두 같은 머리색·머리 모양이었다)
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h >>>= 0;
  return {
    skin: SKINS[seed % 4],
    hair: HAIRS[h % HAIRS.length],
    style: styles[Math.floor(h / HAIRS.length) % styles.length],
    shirt: UNIFORM[role],
    accent,
    accessory,
  };
}
export const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
