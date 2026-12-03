// 탐사지: 도시 밖으로 나가는 탐사대의 목적지. 도시 안 폐허 블록은 확보 대상이고, 탐사는 여기로 간다.
// - 가까운 외곽(near): 지도에 보이는 외곽 구조물(landmarks.ts와 같은 id)
// - 먼 원정지(far): 지도 밖. 오래 걸리고 위험하지만 많이 나온다
// 같은 곳을 다시 뒤지면 덜 나오지만, 며칠 지나면 다시 차오른다(SITE_RECOVERY_HOURS마다 한 단계).
import type { Facility, GameState } from "./model";

export interface ExpeditionSite {
  id: string;
  name: string;
  range: "near" | "far";
  /** 한 줄 소개 */
  summary: string;
  /** 다녀오는 게임 시간 */
  hours: number;
  /** 위험도(부상 확률 = danger / EXPEDITION.injuryDivisor) */
  danger: number;
  /** 기본 부품 */
  parts: number;
  /** 덤으로 가져오는 자재·식량 */
  materials?: number;
  food?: number;
  /** 잘 나오는 설계도(없으면 아무 설계도나 낮은 확률로) */
  blueprints: Facility[];
  /** 설계도 확률 배수 */
  blueprintBonus?: number;
  /** 증류 노트가 있는 곳 */
  note?: boolean;
  /** 세력 관계 단서(가장 관계가 낮은 세력과 관계 +) */
  relation?: number;
  /** 잘 나오는 것(목록·카드에 보이는 한 줄) */
  specialty: string;
}

export const SITE_RECOVERY_HOURS = 72;

export const SITES: ExpeditionSite[] = [
  {
    id: "dam",
    name: "균열 난 댐",
    range: "near",
    summary: "무너진 댐의 발전실과 수문 기계실",
    hours: 7,
    danger: 25,
    parts: 3,
    blueprints: ["generator"],
    specialty: "발전 설계도 · 부품",
  },
  {
    id: "reservoir",
    name: "댐 뒤 저수지",
    range: "near",
    summary: "취수탑과 버려진 정수 장비",
    hours: 6,
    danger: 15,
    parts: 2,
    blueprints: ["pump"],
    specialty: "정수 설계도",
  },
  {
    id: "landfill",
    name: "잔해 산",
    range: "near",
    summary: "무너진 건물 잔해가 쌓인 산. 파면 나온다",
    hours: 6,
    danger: 30,
    parts: 5,
    materials: 25,
    blueprints: ["workshop"],
    blueprintBonus: 0.5,
    specialty: "부품 많이 · 자재",
  },
  {
    id: "overpass",
    name: "끊어진 고가도로",
    range: "near",
    summary: "멈춰 선 차들이 줄지어 있는 고가 위",
    hours: 6,
    danger: 20,
    parts: 4,
    blueprints: ["housing"],
    blueprintBonus: 0.6,
    specialty: "부품(버려진 차량)",
  },
  {
    id: "river",
    name: "말라붙은 강",
    range: "near",
    summary: "물웅덩이와 강가 농장 터",
    hours: 5,
    danger: 10,
    parts: 1,
    food: 12,
    blueprints: ["farm"],
    specialty: "수경 농장 설계도 · 식량",
  },
  {
    id: "bridge",
    name: "끊어진 다리",
    range: "near",
    summary: "강 건너 세력들이 지나다니는 길목",
    hours: 6,
    danger: 25,
    parts: 2,
    blueprints: ["barracks"],
    relation: 4,
    specialty: "경비 설계도 · 세력 관계",
  },
  {
    id: "military",
    name: "옛 군 기지",
    range: "far",
    summary: "철조망 너머 무기고와 정비창",
    hours: 14,
    danger: 60,
    parts: 7,
    blueprints: ["barracks", "generator"],
    blueprintBonus: 1.3,
    specialty: "경비 설계도 · 부품 많이",
  },
  {
    id: "library",
    name: "대학 도서관",
    range: "far",
    summary: "불타지 않은 서고와 실험실 기록",
    hours: 12,
    danger: 30,
    parts: 2,
    blueprints: ["pump", "farm"],
    note: true,
    specialty: "증류 노트 · 설계도",
  },
  {
    id: "hospital",
    name: "종합병원",
    range: "far",
    summary: "약품 창고와 의료 장비가 남은 병동",
    hours: 12,
    danger: 40,
    parts: 4,
    blueprints: ["housing"],
    note: true,
    specialty: "증류 노트 · 부품",
  },
  {
    id: "depot",
    name: "지하철 차량기지",
    range: "far",
    summary: "멈춘 전동차와 정비 공구가 가득한 기지",
    hours: 13,
    danger: 45,
    parts: 6,
    materials: 30,
    blueprints: ["workshop", "generator"],
    specialty: "부품 · 자재 많이",
  },
  {
    id: "chemplant",
    name: "화학 공장",
    range: "far",
    summary: "새어 나온 약품 냄새가 나는 공장 단지",
    hours: 14,
    danger: 55,
    parts: 5,
    blueprints: ["pump", "workshop"],
    blueprintBonus: 1.2,
    specialty: "정수·재활용 설계도",
  },
];

export const siteById = (id: string | undefined | null) => SITES.find((x) => x.id === id) ?? null;

/** 지금 이 탐사지를 뒤진 정도(시간이 지나면 줄어든다) */
export function siteVisits(s: GameState, id: string) {
  const v = s.siteVisits?.[id];
  if (!v) return 0;
  return Math.max(0, v.n - Math.floor((s.hour - v.at) / SITE_RECOVERY_HOURS));
}
/** 남은 양 표시 */
export function siteStock(visits: number) {
  return visits <= 0 ? "많이 남음" : visits === 1 ? "조금 남음" : "거의 없음";
}
/** 탐사대가 간 곳 이름(이전 저장의 도시 폐허 포함) */
export const expeditionPlace = (s: GameState, e: { site?: string; building?: number }) =>
  siteById(e.site)?.name ?? (e.building !== undefined ? s.buildings[e.building]?.name : undefined) ?? "탐사지";
