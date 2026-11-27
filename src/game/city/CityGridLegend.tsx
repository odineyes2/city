// 그리드 보기 범례: 소유 색, 다음 개척지, 칸 개발 표시.
import type { CityBuildingPresentation } from "../presentation/GamePresentation";
import { GRID_COLORS } from "./gridInfo";

export default function CityGridLegend({
  buildings,
}: {
  buildings: CityBuildingPresentation[];
}) {
  const factions = [
    ...new Map(
      buildings
        .filter((b) => b.known && !b.owned && b.owner !== "무주지")
        .map((b) => [b.owner, b.accent]),
    ),
  ];
  return (
    <ul className="city-grid-legend" aria-label="그리드 범례" data-testid="city-grid">
      <li>
        <i style={{ background: GRID_COLORS.ours }} />
        우리 영토
      </li>
      {factions.map(([name, color]) => (
        <li key={name}>
          <i style={{ background: color, opacity: 0.7 }} />
          {name}
        </li>
      ))}
      <li>
        <i style={{ background: GRID_COLORS.neutral }} />
        무주지
      </li>
      <li>
        <i style={{ background: GRID_COLORS.unknown, border: "1px solid #59654f" }} />
        미탐사
      </li>
      <li>
        <i className="next" />
        다음 개척지
      </li>
      <li>
        <i className="room built" />칸 지음
        <i className="room building" />공사
        <i className="room empty" />빈 칸
      </li>
    </ul>
  );
}
