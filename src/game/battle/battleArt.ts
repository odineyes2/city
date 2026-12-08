// 전투 화면 그림: 건물 종류별 배경(낮·밤)과 인물 전신(우리 편은 뒷모습, 상대는 앞모습).
// 그림은 public/battle/ 아래에 있고, 실제로 있는 파일만 이 목록에 적는다(없는 그림을 불러 깨지지 않게).
// 목록에 없으면 예전처럼 그림 없는 배경과 상반신 초상화로 보인다. 그림을 더하면 여기 이름을 더한다.
// 만든 법: 배경은 nightshift Wai(짧은 태그 프롬프트, 832×1472), 전신은 상반신 초상화를 Qwen 지시형 편집으로
// 전신 앞·뒤로 다시 그린 뒤 BiRefNet으로 배경을 지움(2026-12-08 시험).

/** 배경이 있는 건물 종류(src/buildings.ts BUILDING_TYPES 키) */
const BACKGROUNDS = new Set(["workshop"]);
/** 전신 그림: 명부 사람 "<id>-back", 갱단원 "<갱단>_<조직원>-front" */
const BODIES = new Set([
  "r005-back",
  "r021-back",
  "r060-back",
  "r090-back",
  "r101-back",
  "rust-crows_knife-front",
  "rust-crows_rifle-front",
  "rust-crows_shield-front",
]);

/** 밤 배경을 쓰는 시간대(새벽·밤). 석양은 노을빛 낮 그림이 더 어울린다 */
export const isNightPhase = (phase: string) => phase === "밤" || phase === "새벽";

export function battleBackground(type: string | undefined, night: boolean): string | null {
  if (!type || !BACKGROUNDS.has(type)) return null;
  return `/battle/bg/${type}-${night ? "night" : "day"}.webp`;
}

export function bodySprite(u: { side: "ally" | "enemy"; personId?: string; gang?: string; memberId?: string }): string | null {
  const key =
    u.side === "ally" && u.personId
      ? `${u.personId}-back`
      : u.gang && u.memberId
        ? `${u.gang}_${u.memberId}-front`
        : null;
  return key && BODIES.has(key) ? `/battle/body/${key}.webp` : null;
}
