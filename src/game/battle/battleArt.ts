// 전투 화면 그림: 건물 종류별 배경(낮·밤)과 인물 전신(우리 편은 뒷모습, 상대는 앞모습), 공격·피격 동작 프레임.
import animData from "./battleAnims.json";
// 그림은 public/battle/ 아래에 있고, 실제로 있는 파일만 이 목록에 적는다(없는 그림을 불러 깨지지 않게).
// 목록에 없으면 예전처럼 그림 없는 배경과 상반신 초상화로 보인다. 그림을 더하면 여기 이름을 더한다.
// 만든 법: 배경은 nightshift Wai(짧은 태그 프롬프트, 832×1472), 전신은 상반신 초상화를 Qwen 지시형 편집으로
// 전신 앞·뒤로 다시 그린 뒤 BiRefNet으로 배경을 지움(2026-12-08). 쉘터를 뺀 15종 낮·밤, 명부 102명 뒷모습,
// 녹슨 까마귀단 8명·갱단 풀 2명 앞모습. 작업 파일·스크립트: ~/Projects/output/battle-full/

/** 배경이 있는 건물 종류(src/buildings.ts BUILDING_TYPES 키) */
const BACKGROUNDS = new Set([
  "checkpoint",
  "clinic",
  "lab",
  "library",
  "machine",
  "market",
  "parking",
  "residential",
  "rooftop",
  "store",
  "substation",
  "tower",
  "warehouse",
  "waterworks",
  "workshop",
]);
/** 전신 그림: 명부 사람 "<id>-back", 갱단원 "<갱단>_<조직원>-front" */
const BODIES = new Set([
  "r001-back",
  "r002-back",
  "r003-back",
  "r004-back",
  "r005-back",
  "r006-back",
  "r007-back",
  "r008-back",
  "r009-back",
  "r010-back",
  "r011-back",
  "r012-back",
  "r013-back",
  "r014-back",
  "r014-front",
  "r015-back",
  "r016-back",
  "r017-back",
  "r018-back",
  "r019-back",
  "r020-back",
  "r021-back",
  "r022-back",
  "r023-back",
  "r024-back",
  "r025-back",
  "r026-back",
  "r027-back",
  "r028-back",
  "r029-back",
  "r030-back",
  "r031-back",
  "r032-back",
  "r033-back",
  "r034-back",
  "r035-back",
  "r036-back",
  "r037-back",
  "r038-back",
  "r039-back",
  "r040-back",
  "r041-back",
  "r042-back",
  "r043-back",
  "r044-back",
  "r045-back",
  "r046-back",
  "r047-back",
  "r048-back",
  "r049-back",
  "r050-back",
  "r051-back",
  "r052-back",
  "r053-back",
  "r054-back",
  "r055-back",
  "r056-back",
  "r056-front",
  "r057-back",
  "r058-back",
  "r059-back",
  "r060-back",
  "r061-back",
  "r062-back",
  "r063-back",
  "r064-back",
  "r065-back",
  "r066-back",
  "r067-back",
  "r068-back",
  "r069-back",
  "r070-back",
  "r071-back",
  "r072-back",
  "r073-back",
  "r074-back",
  "r075-back",
  "r076-back",
  "r077-back",
  "r078-back",
  "r079-back",
  "r080-back",
  "r081-back",
  "r082-back",
  "r083-back",
  "r084-back",
  "r085-back",
  "r086-back",
  "r087-back",
  "r088-back",
  "r089-back",
  "r090-back",
  "r091-back",
  "r092-back",
  "r093-back",
  "r094-back",
  "r095-back",
  "r096-back",
  "r097-back",
  "r098-back",
  "r099-back",
  "r100-back",
  "r101-back",
  "r102-back",
  "rust-crows_boss-front",
  "rust-crows_cheol-front",
  "rust-crows_knife-front",
  "rust-crows_lookout-front",
  "rust-crows_molotov-front",
  "rust-crows_nadia-front",
  "rust-crows_rifle-front",
  "rust-crows_shield-front",
]);

/**
 * 동작 프레임(공격·피격·회복): WAN 2.2 영상(서 있는 그림 → 동작 → 서 있는 그림, 2초)에서 뽑은 16장.
 * public/battle/anim/<key>/<attack|hit|heal>/000.webp…, 목록·상자는 battleAnims.json(~/Projects/output/battle-anim/anim.py가 만듦).
 * 상자(left·top·width·height)는 서 있는 그림의 자리를 1로 본 비율이라 프레임을 같은 자리·배율로 겹쳐 그린다.
 */
/** attack: 공격 · hit: 피격 · heal: 힐러가 아군에게 손을 뻗는 회복 동작 */
export type BodyAction = "attack" | "hit" | "heal";
export interface BodyAnim {
  frames: number;
  left: number;
  top: number;
  width: number;
  height: number;
  url: (i: number) => string;
}
const ANIMS = animData as Record<string, Partial<Record<BodyAction, Omit<BodyAnim, "url">>>>;
export function bodyAnim(
  u: { side: "ally" | "enemy"; personId?: string; gang?: string; memberId?: string },
  action: BodyAction,
): BodyAnim | null {
  const key = spriteKey(u);
  const meta = key ? ANIMS[key]?.[action] : undefined;
  if (!key || !meta || !BODIES.has(key)) return null;
  return { ...meta, url: (i) => `/battle/anim/${key}/${action}/${String(i).padStart(3, "0")}.webp` };
}

/** 밤 배경을 쓰는 시간대(새벽·밤). 석양은 노을빛 낮 그림이 더 어울린다 */
export const isNightPhase = (phase: string) => phase === "밤" || phase === "새벽";

export function battleBackground(type: string | undefined, night: boolean): string | null {
  if (!type || !BACKGROUNDS.has(type)) return null;
  return `/battle/bg/${type}-${night ? "night" : "day"}.webp`;
}

const spriteKey = (u: { side: "ally" | "enemy"; personId?: string; gang?: string; memberId?: string }) =>
  u.side === "ally" && u.personId ? `${u.personId}-back` : u.gang && u.memberId ? `${u.gang}_${u.memberId}-front` : null;

export function bodySprite(u: { side: "ally" | "enemy"; personId?: string; gang?: string; memberId?: string }): string | null {
  const key = spriteKey(u);
  return key && BODIES.has(key) ? `/battle/body/${key}.webp` : null;
}
