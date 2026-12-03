// 칸 배치 효과: 같은 층 옆 칸과 바로 위·아래 칸의 시설이 서로 영향을 준다.
// 생산 시설·경계실은 효율(생산량)에, 생활실은 그 방에 사는 주민의 사기 회복에 반영한다.
// 저장 데이터에는 아무것도 더하지 않는다(칸 배치에서 매번 계산).
import { ROOMS } from "./config";
import { FACILITIES, facilityName } from "./data";
import type { Building, Facility } from "./model";

export interface AdjacencyEffect {
  /** 짧은 이름(물길·소음 등) */
  label: string;
  /** 무엇 때문인지(예: "2번 칸 정수 시설") */
  detail: string;
  /** 생산 시설은 효율 증감(0.25 = +25%), 생활실은 사기 회복 보너스 증감 비율 */
  value: number;
  /** 효과를 받는 칸의 시설(이웃에 주는 효과를 보일 때) */
  target?: Facility;
}

interface Rule {
  target: Facility;
  neighbor: Facility;
  value: number;
  label: string;
}
/** target 칸 옆(또는 위·아래)에 neighbor가 있으면 value만큼 */
export const ADJACENCY_RULES: Rule[] = [
  { target: "farm", neighbor: "pump", value: 0.25, label: "물길" },
  { target: "farm", neighbor: "generator", value: -0.15, label: "열기" },
  { target: "pump", neighbor: "generator", value: 0.15, label: "직결 전원" },
  { target: "pump", neighbor: "workshop", value: -0.15, label: "오염" },
  { target: "workshop", neighbor: "generator", value: 0.15, label: "직결 전원" },
  { target: "housing", neighbor: "farm", value: 0.5, label: "녹지" },
  { target: "housing", neighbor: "generator", value: -0.75, label: "소음" },
  { target: "housing", neighbor: "workshop", value: -0.75, label: "소음" },
  { target: "housing", neighbor: "chemlab", value: -0.5, label: "악취" },
];
/** 경계실은 출입구가 있는 층(첫 줄 칸)에 있으면 효율 +25% */
export const ENTRY_GUARD_BONUS = 0.25;
/** 생산 효율은 아무리 나빠도 이 아래로 내려가지 않는다 */
const MIN_FACTOR = 0.5;

/** 같은 층 좌우 + 바로 위·아래 칸 번호 */
export function roomNeighbors(b: Building, index: number): number[] {
  const per = ROOMS.base,
    out: number[] = [];
  if (index % per > 0) out.push(index - 1);
  if (index % per < per - 1 && index + 1 < b.rooms.length) out.push(index + 1);
  if (index - per >= 0) out.push(index - per);
  if (index + per < b.rooms.length) out.push(index + per);
  return out;
}

/** 완공되어 돌아가는 시설(공사 중인 칸은 영향을 주지 않는다) */
const activeFacility = (b: Building, index: number) => {
  const r = b.rooms[index];
  return r && !r.build ? r.facility : null;
};

/**
 * index 칸에 facility가 있을 때(생략하면 지금 시설) 받는 배치 효과.
 * 시설 고르기 화면에서 '이 자리에 지으면'을 미리 보여 줄 때도 쓴다.
 */
export function adjacencyEffects(
  b: Building,
  index: number,
  facility: Facility | null = activeFacility(b, index),
): AdjacencyEffect[] {
  if (!facility) return [];
  const effects: AdjacencyEffect[] = [];
  for (const n of roomNeighbors(b, index)) {
    const f = activeFacility(b, n);
    if (!f) continue;
    for (const rule of ADJACENCY_RULES)
      if (rule.target === facility && rule.neighbor === f)
        effects.push({
          label: rule.label,
          detail: `${n + 1}번 칸 ${facilityName(f, b.rooms[n]?.level ?? 1)}`,
          value: rule.value,
        });
  }
  if (facility === "barracks" && Math.floor(index / ROOMS.base) === 0)
    effects.push({ label: "출입구 경계", detail: "출입층", value: ENTRY_GUARD_BONUS });
  return effects;
}

/** index 칸에 facility를 지으면 이웃 칸들이 받게 되는 효과(시설 고르기 미리보기) */
export function neighborImpact(b: Building, index: number, facility: Facility): AdjacencyEffect[] {
  const out: AdjacencyEffect[] = [];
  for (const n of roomNeighbors(b, index)) {
    const f = activeFacility(b, n);
    if (!f) continue;
    for (const rule of ADJACENCY_RULES)
      if (rule.target === f && rule.neighbor === facility)
        out.push({
          label: rule.label,
          detail: `${n + 1}번 칸 ${facilityName(f, b.rooms[n]?.level ?? 1)}`,
          value: rule.value,
          target: f,
        });
  }
  return out;
}

const total = (effects: AdjacencyEffect[]) => effects.reduce((n, e) => n + e.value, 0);

/** 생산 시설·경계실 효율 배수(1 = 영향 없음) */
export const adjacencyFactor = (b: Building, index: number, facility?: Facility | null) =>
  Math.max(MIN_FACTOR, 1 + total(adjacencyEffects(b, index, facility)));

/** 생활실 사기 회복 보너스 배수(1 = 그대로, 0 아래면 오히려 깎인다) */
export const homeComfort = (b: Building, index: number) =>
  1 + total(adjacencyEffects(b, index, "housing"));

/** 화면 표시용: "+25%"/"-15%" (생활실은 "사기 +50%") */
export const effectText = (e: AdjacencyEffect, housing = false) =>
  `${housing ? "휴식 " : ""}${e.value > 0 ? "+" : ""}${Math.round(e.value * 100)}%`;
