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
export interface ResidentLook {
  skin: number;
  hair: number;
  style: HairStyle;
  shirt: number;
}
export const SKINS = [0xc39f7d, 0xb48b6d, 0xd1b395, 0x95785d];
export const HAIRS = [0x393b30, 0x5a4434, 0x807f67, 0x2b2622, 0x6e5340];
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
    styles: HairStyle[] = gender === "female" ? ["long", "ponytail", "bob"] : ["short", "crop", "swept"];
  if (choice)
    return {
      skin: SKINS[choice.skin] ?? SKINS[0],
      hair: HAIRS[choice.hair] ?? HAIRS[0],
      // 성별과 맞지 않는 머리 모양이면 그 성별의 첫 모양
      style: styles.includes(choice.style) ? choice.style : styles[0],
      shirt: UNIFORM[role],
    };
  return {
    skin: SKINS[seed % 4],
    hair: HAIRS[(seed * 7) % HAIRS.length],
    style: styles[(seed * 3) % styles.length],
    shirt: UNIFORM[role],
  };
}
export const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
