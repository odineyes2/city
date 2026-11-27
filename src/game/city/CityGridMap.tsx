// 그리드(전략 지도) 보기: 3D 효과 없이 블록 격자, 소유, 개발(층·칸), 다음에 개척할 곳만 위에서 내려다본다.
import type { CityBuildingPresentation } from "../presentation/GamePresentation";

const TILE_W = 180,
  TILE_H = 150,
  ROAD = 34,
  PAD = 30,
  COLS = 5,
  ROWS = 4,
  WIDTH = PAD * 2 + COLS * TILE_W + (COLS - 1) * ROAD,
  HEIGHT = PAD * 2 + ROWS * TILE_H + (ROWS - 1) * ROAD;
const origin = ([x, y]: [number, number]) => [
  PAD + x * (TILE_W + ROAD),
  PAD + y * (TILE_H + ROAD),
];
const OURS = "#3e6b48";

/** 지금 할 수 있는 다음 개척 행동(인접한 블록만) */
function nextStep(b: CityBuildingPresentation) {
  if (b.owned || !b.reachable) return "";
  if (b.status === "unknown") return "탐색 가능";
  if (b.status === "discovered") return "확보 가능";
  return "";
}

export default function CityGridMap({
  buildings,
  selected,
  onSelect,
}: {
  buildings: CityBuildingPresentation[];
  selected: number;
  onSelect: (id: number) => void;
}) {
  const byId = new Map(buildings.map((b) => [b.id, b]));
  return (
    <div className="city-grid" data-testid="city-grid">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="도시 블록 격자"
      >
        <defs>
          <pattern
            id="grid-unknown"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="10" height="10" fill="#1d2420" />
            <rect width="3" height="10" fill="#263029" />
          </pattern>
        </defs>
        {/* 도로 격자 */}
        <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="#151c18" rx={8} />
        {/* 병합 단지 연결동: 도로 위로 같은 색 띠 */}
        {buildings.flatMap((b) =>
          b.links.map((l) => {
            const [x, y] = origin(b.grid),
              dx = Math.sign(l.dx),
              dz = Math.sign(l.dz),
              horizontal = dx !== 0;
            const bx = horizontal
                ? x + (dx > 0 ? TILE_W : -ROAD)
                : x + TILE_W * 0.3,
              by = horizontal
                ? y + TILE_H * 0.3
                : y + (dz > 0 ? TILE_H : -ROAD);
            return (
              <rect
                key={`${b.id}:${l.dx}:${l.dz}`}
                x={bx}
                y={by}
                width={horizontal ? ROAD : TILE_W * 0.4}
                height={horizontal ? TILE_H * 0.4 : ROAD}
                fill={l.pending ? "none" : OURS}
                stroke={l.pending ? "#c9b067" : OURS}
                strokeDasharray={l.pending ? "6 4" : undefined}
                strokeWidth={2}
              />
            );
          }),
        )}
        {buildings.map((b) => {
          const [x, y] = origin(b.grid),
            step = nextStep(b),
            isSelected = b.id === selected,
            fill = !b.known
              ? "url(#grid-unknown)"
              : b.owned
                ? OURS
                : b.owner === "무주지"
                  ? "#3b3f37"
                  : b.accent,
            annex = b.annexOf !== null ? byId.get(b.annexOf) : undefined;
          return (
            <g
              key={b.id}
              className="grid-tile"
              transform={`translate(${x} ${y})`}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${b.name} · ${b.known ? b.owner : "소유 미확인"} · ${b.statusName}`}
              onClick={() => onSelect(b.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(b.id);
                }
              }}
            >
              <rect
                width={TILE_W}
                height={TILE_H}
                rx={6}
                fill={fill}
                fillOpacity={b.known && !b.owned && b.owner !== "무주지" ? 0.45 : 1}
                stroke={isSelected ? "#ecdc9c" : step ? "#c9b067" : "#59654f"}
                strokeWidth={isSelected ? 4 : step ? 2.5 : 1}
                strokeDasharray={step && !isSelected ? "8 5" : undefined}
              />
              <text x={10} y={20} className="grid-num">
                {String(b.id + 1).padStart(2, "0")}
              </text>
              {b.owned && (
                <text x={TILE_W - 10} y={20} className="grid-floors" textAnchor="end">
                  {b.id === 0 ? "본부" : `${b.level}층`}
                </text>
              )}
              <text x={10} y={50} className="grid-name">
                {b.name.length > 9 ? `${b.name.slice(0, 9)}…` : b.name}
              </text>
              <text x={10} y={72} className="grid-sub">
                {annex
                  ? `${annex.name} 별관`
                  : b.known
                    ? `${b.owner} · ${b.statusName}`.slice(0, 18)
                    : "소유 미확인"}
              </text>
              {/* 개발 정도: 칸마다 한 칸씩(지은 칸·공사 칸·빈 칸) */}
              {b.owned && b.roomsTotal > 0 && (
                <g transform={`translate(10 ${TILE_H - 44})`}>
                  {Array.from({ length: b.roomsTotal }, (_, i) => {
                    const per = Math.min(20, (TILE_W - 20) / b.roomsTotal),
                      kind =
                        i < b.roomsBuilt
                          ? "built"
                          : i < b.roomsBuilt + b.roomsBuilding
                            ? "building"
                            : "empty";
                    return (
                      <rect
                        key={i}
                        x={i * per}
                        width={per - 3}
                        height={12}
                        rx={2}
                        className={`grid-room ${kind}`}
                      />
                    );
                  })}
                  <text y={30} className="grid-sub">
                    칸 {b.roomsBuilt}/{b.roomsTotal}
                    {b.roomsBuilding ? ` · 공사 ${b.roomsBuilding}` : ""}
                    {b.complexSize > 1 ? ` · ${b.complexSize}동 단지` : ""}
                  </text>
                </g>
              )}
              {b.owned && b.id === 0 && (
                <text x={10} y={TILE_H - 16} className="grid-sub">
                  쉘터 · 기초 생산과 주거
                </text>
              )}
              {b.status === "restoring" && (
                <g transform={`translate(10 ${TILE_H - 24})`}>
                  <rect width={TILE_W - 20} height={6} rx={3} fill="#2a332c" />
                  <rect
                    width={((TILE_W - 20) * b.progress) / 100}
                    height={6}
                    rx={3}
                    fill="#c9b067"
                  />
                </g>
              )}
              {!b.owned && b.danger !== null && (
                <text x={10} y={TILE_H - 16} className="grid-sub">
                  방어 {b.danger}
                </text>
              )}
              {step && (
                <text
                  x={TILE_W - 10}
                  y={TILE_H - 16}
                  textAnchor="end"
                  className="grid-step"
                >
                  {step}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <ul className="city-grid-legend" aria-label="범례">
        <li>
          <i style={{ background: OURS }} />
          우리 영토
        </li>
        {[...new Map(
          buildings
            .filter((b) => b.known && !b.owned && b.owner !== "무주지")
            .map((b) => [b.owner, b.accent]),
        )].map(([name, color]) => (
          <li key={name}>
            <i style={{ background: color, opacity: 0.6 }} />
            {name}
          </li>
        ))}
        <li>
          <i style={{ background: "#3b3f37" }} />
          무주지
        </li>
        <li>
          <i className="unknown" />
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
    </div>
  );
}
