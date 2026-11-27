// 주민 외모: 아이디에서 정해지는 피부·머리색·머리 모양. 건물 안 인물과 초상화가 같은 값을 쓴다.
import type { Gender, Role } from "../../model";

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
const HAIRS = [0x393b30, 0x5a4434, 0x807f67, 0x2b2622, 0x6e5340];
export const UNIFORM: Record<Role, number> = {
  farmer: 0x8f9d6f,
  engineer: 0xc3ad75,
  scavenger: 0x879d9b,
  guard: 0x798978,
};
export const seedOf = (id: string) =>
  [...id].reduce((n, c) => n + c.charCodeAt(0), 0);
export function residentLook(id: string, gender: Gender, role: Role): ResidentLook {
  const seed = seedOf(id),
    styles: HairStyle[] = gender === "female" ? ["long", "ponytail", "bob"] : ["short", "crop", "swept"];
  return {
    skin: SKINS[seed % 4],
    hair: HAIRS[(seed * 7) % HAIRS.length],
    style: styles[(seed * 3) % styles.length],
    shirt: UNIFORM[role],
  };
}
export const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
