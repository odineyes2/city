// 그리드 보기에서 블록 하나를 어떻게 표시할지(색·테두리·글). 3D 덧그림과 범례가 함께 쓴다.
import type { CityBuildingPresentation } from "../presentation/GamePresentation";

export const GRID_COLORS = {
  ours: "#4f8a5c",
  neutral: "#6b6f62",
  unknown: "#262d29",
  next: "#e0c471",
  selected: "#f4e7b0",
  built: "#a9cf8f",
  building: "#d6b765",
  empty: "#a9b48f",
};

/** 맞닿아서 지금 할 수 있는 다음 개척 행동 */
export function nextStep(b: CityBuildingPresentation) {
  if (b.owned || !b.reachable) return "";
  if (b.status === "unknown") return "탐색 가능";
  if (b.status === "discovered") return "확보 가능";
  return "";
}

export function tileStyle(b: CityBuildingPresentation, selected: boolean) {
  const step = nextStep(b);
  return {
    fill: !b.known
      ? GRID_COLORS.unknown
      : b.owned
        ? GRID_COLORS.ours
        : b.owner === "무주지"
          ? GRID_COLORS.neutral
          : b.accent,
    opacity: !b.known ? 0.55 : b.owned ? 0.55 : 0.42,
    border: selected
      ? GRID_COLORS.selected
      : step
        ? GRID_COLORS.next
        : b.owned
          ? GRID_COLORS.ours
          : "#9aa38a",
    dashed: !selected && !!step,
    width: selected ? 4 : step ? 3 : 1.5,
  };
}

/** 이름표 세 줄: 번호·이름 / 소유·층·칸 / 다음 행동·방어 */
export function tileLines(
  b: CityBuildingPresentation,
  annexName?: string,
): [string, string, string] {
  const title = `${String(b.id + 1).padStart(2, "0")} ${b.name}`;
  if (!b.known) return [title, "소유 미확인", nextStep(b)];
  if (b.owned) {
    const second =
      b.id === 0
        ? "본부 · 쉘터"
        : annexName
          ? `${annexName} 별관 · ${b.level}층`
          : b.status === "secured"
            ? "확보 · 수리 전"
            : b.status === "restoring" && b.roomsTotal === 0
              ? `수리 ${Math.round(b.progress)}%`
              : `${b.level}층 · 칸 ${b.roomsBuilt}/${b.roomsTotal}${b.roomsBuilding ? ` · 공사 ${b.roomsBuilding}` : ""}`;
    return [title, second, b.complexSize > 1 ? `${b.complexSize}동 단지` : ""];
  }
  return [
    title,
    `${b.owner} · ${b.statusName}`,
    [b.danger !== null ? `방어 ${b.danger}` : "", nextStep(b)]
      .filter(Boolean)
      .join(" · "),
  ];
}

/** 건물 위 문제 표시의 종류(경고 문장에서 판정). 없으면 null */
export type ProblemKind = "power" | "staff" | "material" | "crew";
export function problemKind(b: CityBuildingPresentation): ProblemKind | null {
  if (!b.owned || !b.warning) return null;
  const w = b.warning;
  if (w.startsWith("전력")) return "power";
  if (w.startsWith("유지")) return "material";
  if (w.startsWith("공사 인원") || w.startsWith("복구 인력")) return "crew";
  if (w.startsWith("인력")) return "staff";
  return null;
}
export const PROBLEM_STYLE: Record<ProblemKind, { label: string; color: string }> = {
  power: { label: "전력", color: "#f2c14e" },
  staff: { label: "인력", color: "#f08a4b" },
  material: { label: "자재", color: "#e0644f" },
  crew: { label: "대기", color: "#8fc1e0" },
};
