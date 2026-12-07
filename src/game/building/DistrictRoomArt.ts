import { Assets, type Texture } from "pixi.js";
import type { RoomKind } from "./BuildingLayout";

// 그림이 없는 방(술집·화학실·빈 칸·잠긴 칸 등)은 기존 도형으로 그린다.
const urls: Partial<Record<RoomKind, string>> = {
  entry: new URL("./art/district-entry.webp", import.meta.url).href,
  security: new URL("./art/district-security.webp", import.meta.url).href,
  stores: new URL("./art/district-stores.webp", import.meta.url).href,
  housing: new URL("./art/district-housing.webp", import.meta.url).href,
  infirmary: new URL("./art/district-infirmary.webp", import.meta.url).href,
  hydro: new URL("./art/refuge-hydro.webp", import.meta.url).href,
  workshop: new URL("./art/district-workshop.webp", import.meta.url).href,
  pump: new URL("./art/district-pump.webp", import.meta.url).href,
  generator: new URL("./art/district-generator.webp", import.meta.url).href,
  repair: new URL("./art/district-repair.webp", import.meta.url).href,
};
export type RoomTextures = Partial<Record<RoomKind, Texture>>;
/** 칸 그림 주소(그림이 없는 칸 종류면 null). 시설 고르기·칸 정보 창처럼 정지 그림이 필요한 곳에서 쓴다 */
export const roomArtUrl = (kind: RoomKind) => urls[kind] ?? null;

// Vite fingerprints the files; Pixi caches successful decodes between interior visits.
export async function loadDistrictRooms(kinds: RoomKind[]): Promise<RoomTextures> {
  const results = await Promise.allSettled(
    [...new Set(kinds)].filter((kind) => urls[kind]).map(async (kind) => [kind, await Assets.load<Texture>(urls[kind]!)] as const),
  );
  return Object.fromEntries(results.flatMap((r) => r.status === "fulfilled" ? [r.value] : []));
}
