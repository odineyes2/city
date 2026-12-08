// 전투 화면 그림(PC 대열 전투, 2026-12-08 어두운 전투 톤): 건물 종류별 넓은 배경(낮·밤)과
// 인물마다 5.5등신 3/4 각도 전신의 동작 프레임(대기·공격·피격, 힐러는 회복).
// 인물 그림은 모두 오른쪽을 보고 그렸다 — 상대 편은 화면에서 좌우로 뒤집는다.
// 파일: public/battle/v3/bg/<type>-<day|night>.webp, public/battle/v3/<key>/<action>/000.webp …
// 목록·맞는 순간 프레임은 battleSprites.json(~/Projects/output/battle-v3/build.py가 만듦). 목록에 없으면 초상화로 대신한다.
// 만든 법: 상반신 초상화 → Qwen 지시형 편집(3/4 각도·고유 자세) → BiRefNet 배경 지우기 → WAN 2.2 영상(시작=끝) → 16장.
import sprites from "./battleSprites.json";

export type BodyAction = "idle" | "attack" | "hit" | "heal";
export interface SpriteAnim {
  frames: number;
  /** 공격이 맞는 순간 프레임(효과·숫자를 여기에 맞춘다) */
  impact: number;
}
const SPRITES = sprites as Record<string, Partial<Record<BodyAction, SpriteAnim>>>;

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

/** 밤 배경을 쓰는 시간대(새벽·밤). 석양은 낮 그림 */
export const isNightPhase = (phase: string) => phase === "밤" || phase === "새벽";

export interface Backdrop {
  url: string;
  night: boolean;
  /** 인물 윤곽에 비치는 장소 빛 두 가지(앞쪽·뒤쪽) */
  rim: [string, string];
}
const RIM: Record<"day" | "night", [string, string]> = {
  day: ["rgba(230,225,210,.55)", "rgba(255,170,90,.35)"],
  night: ["rgba(63,208,224,.7)", "rgba(226,71,126,.5)"],
};
export function battleBackground(type: string | undefined, night: boolean): Backdrop | null {
  if (!type || !BACKGROUNDS.has(type)) return null;
  const tod = night ? "night" : "day";
  return { url: `/battle/v3/bg/${type}-${tod}.webp`, night, rim: RIM[tod] };
}

type Who = { side: "ally" | "enemy"; personId?: string; gang?: string; memberId?: string };
/** 그림 이름: 명부 사람은 아이디, 갱단원은 "<갱단>_<조직원>" */
export const spriteKey = (u: Who) => (u.side === "ally" && u.personId ? u.personId : u.gang && u.memberId ? `${u.gang}_${u.memberId}` : u.personId ?? null);

export interface Sprite {
  key: string;
  anims: Partial<Record<BodyAction, SpriteAnim>>;
  url: (action: BodyAction, i: number) => string;
}
export function spriteOf(u: Who): Sprite | null {
  const key = spriteKey(u);
  const anims = key ? SPRITES[key] : undefined;
  if (!key || !anims?.idle) return null;
  return { key, anims, url: (action, i) => `/battle/v3/${key}/${action}/${String(i).padStart(3, "0")}.webp` };
}
