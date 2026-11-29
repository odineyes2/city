// 도시 바깥의 큰 구조물(랜드마크) 목록. 구조물마다 이름·소개·정보 칸, 앞으로 생길 기능, 모양(상자 묶음)을
// 한곳에 둔다. 지도에서 눌러 선택하면 프로필 카드가 뜬다(지금은 기능 칸이 잠겨 있고 버튼은 숨겨 둔다).
//
// 모양을 바꾸려면: parts()가 돌려주는 상자 묶음이 지금의 임시 모양이다. 나중에 고품질 3D 모델로 바꿀 때는
// 이 구조물의 parts만 모델로 갈아 끼우면 되고(자리·크기는 focus와 parts의 범위를 기준으로 맞춘다),
// 선택·카드·연출은 그대로 쓴다.
import { noise, type BoxItem } from "./CityGeometry";

export type LandmarkId = "dam" | "reservoir" | "landfill" | "overpass" | "river" | "bridge";

export interface Landmark {
  id: LandmarkId;
  name: string;
  /** 카드 머리의 영문 표기 */
  code: string;
  /** 방위와 종류 */
  kind: string;
  summary: string;
  facts: [string, string][];
  /** 앞으로 생길 기능(버튼은 숨긴 채로 둔다) */
  actions: string[];
  /** 카메라가 다가갈 자리 */
  focus: [number, number, number];
  icon: "dam" | "water" | "mountain" | "road" | "bridge";
  parts: () => BoxItem[];
}

export const LANDFILL: [number, number] = [138, 8];
export const OVERPASS_X = -104;
export const RIVER: [number, number] = [98, 130];
const DAM_Z = -114,
  DAM_H = 34,
  CONCRETE = "#7a7d6c",
  DECK = "#6b6d5a",
  PILLAR = "#666b58";

const box = (
  position: [number, number, number],
  scale: [number, number, number],
  color: string,
  rotation?: [number, number, number],
): BoxItem => ({ position, scale, color, rotation });

/** 랜드마크 자리에는 외곽 폐허 건물을 세우지 않는다. */
export const reservedForLandmark = (x: number, z: number) =>
  (z < -100 && Math.abs(x) < 178) ||
  Math.hypot(x - LANDFILL[0], z - LANDFILL[1]) < 60 ||
  Math.abs(x - OVERPASS_X) < 10 ||
  (z > RIVER[0] - 2 && z < RIVER[1] + 2);

function damParts() {
  const items: BoxItem[] = [];
  items.push(box([-71, DAM_H / 2, DAM_Z], [198, DAM_H, 9], CONCRETE));
  items.push(box([110, DAM_H / 2, DAM_Z], [128, DAM_H, 9], CONCRETE));
  items.push(box([-71, DAM_H + 0.6, DAM_Z], [198, 1.2, 10.5], "#6c6f5f"));
  items.push(box([110, DAM_H + 0.6, DAM_Z], [128, 1.2, 10.5], "#6c6f5f"));
  for (let x = -164; x <= 168; x += 22) {
    if (x > 22 && x < 52) continue;
    items.push(box([x, 15, DAM_Z + 6], [3.4, 30, 4], "#727565"));
    items.push(box([x + 6, 13, DAM_Z + 4.6], [1.6, 24 + noise(x) * 6, 0.3], "#565e55"));
  }
  // 무너진 틈 아래 쏟아진 콘크리트 덩어리
  for (let i = 0; i < 9; i++)
    items.push(
      box(
        [30 + noise(i + 60) * 18, 2 + noise(i + 61) * 4, DAM_Z + 6 + noise(i + 62) * 14],
        [5 + noise(i + 63) * 8, 4 + noise(i + 64) * 6, 5 + noise(i + 65) * 7],
        CONCRETE,
        [noise(i + 66) * 0.8, noise(i + 67) * 3, noise(i + 68) * 0.7],
      ),
    );
  // 틈에서 도시 쪽으로 흘러내린 물길
  items.push(box([38, 0.08, -90], [12, 0.12, 40], "#56625d", [0, 0.12, 0]));
  return items;
}

function landfillParts() {
  const items: BoxItem[] = [],
    colors = ["#5d5a48", "#6b654f", "#4f5446", "#77705a"];
  for (let layer = 0; layer < 7; layer++) {
    const radius = 54 * (1 - layer / 7.5),
      count = 26 - layer * 3;
    for (let i = 0; i < count; i++) {
      const s = layer * 100 + i,
        angle = (i / count) * Math.PI * 2 + noise(s + 7000) * 0.5,
        r = radius * (0.35 + noise(s + 7100) * 0.65);
      items.push(
        box(
          [LANDFILL[0] + Math.cos(angle) * r, 2 + layer * 4.6, LANDFILL[1] + Math.sin(angle) * r * 0.85],
          [9 + noise(s + 7200) * 12, 5.5, 8 + noise(s + 7300) * 10],
          colors[s % colors.length],
          [(noise(s + 7400) - 0.5) * 0.3, noise(s + 7500) * 6, (noise(s + 7600) - 0.5) * 0.3],
        ),
      );
    }
  }
  // 잔해 사이로 삐져나온 철판·기둥
  for (let i = 0; i < 14; i++)
    items.push(
      box(
        [LANDFILL[0] + (noise(i + 7800) - 0.5) * 70, 6 + noise(i + 7900) * 20, LANDFILL[1] + (noise(i + 8000) - 0.5) * 60],
        [0.4, 6 + noise(i + 8100) * 6, 3 + noise(i + 8200) * 4],
        "#4a4e45",
        [noise(i + 8300) - 0.5, noise(i + 8400) * 6, noise(i + 8500) - 0.5],
      ),
    );
  return items;
}

function overpassParts() {
  const items: BoxItem[] = [];
  items.push(box([-85, 8, -54], [38, 1.5, 5.5], DECK));
  items.push(box([OVERPASS_X, 8, -91], [7, 1.5, 222], DECK));
  items.push(box([OVERPASS_X, 8, 120], [7, 1.5, 152], DECK));
  for (let z = -196; z <= 196; z += 18) {
    if (z > 14 && z < 46) continue;
    items.push(box([OVERPASS_X, 3.7, z], [3, 8, 2.4], PILLAR));
  }
  // 끊어져 내려앉은 상판
  items.push(box([OVERPASS_X + 1.5, 4.2, 32], [7, 1.5, 26], DECK, [0.34, 0.08, 0.12]));
  items.push(box([OVERPASS_X - 2, 1.2, 30], [3, 2.4, 3], PILLAR, [0.4, 0.3, 1.2]));
  return items;
}

const riverMid = (RIVER[0] + RIVER[1]) / 2,
  riverWidth = RIVER[1] - RIVER[0];

function riverParts() {
  const items: BoxItem[] = [];
  items.push(box([0, 0.03, riverMid], [560, 0.1, riverWidth], "#4f5548"));
  items.push(box([0, 0.5, RIVER[0]], [560, 1.2, 2.6], "#5f6555"));
  items.push(box([0, 0.5, RIVER[1]], [560, 1.2, 2.6], "#5f6555"));
  for (let i = 0; i < 40; i++)
    items.push(
      box(
        [-250 + noise(i + 9000) * 500, 0.1, RIVER[0] + 3 + noise(i + 9100) * (riverWidth - 6)],
        [3 + noise(i + 9200) * 10, 0.08, 1 + noise(i + 9300) * 3],
        i % 3 ? "#454c42" : "#4e5d5a",
        [0, noise(i + 9400) * 3, 0],
      ),
    );
  return items;
}

function bridgeParts() {
  return [
    box([10, 2.2, RIVER[0] + 4], [6, 0.8, 12], DECK),
    box([10, 1, RIVER[0] + 8], [2, 2.4, 2], PILLAR),
    box([10, 2.2, RIVER[1] - 4], [6, 0.8, 10], DECK),
    box([10.5, 1, riverMid + 1], [6, 0.8, 9], DECK, [0.25, 0.1, 0.05]),
  ];
}

export const LANDMARKS: Landmark[] = [
  {
    id: "dam",
    name: "균열 난 댐",
    code: "NORTH DAM",
    kind: "북쪽 · 수리 시설",
    summary: "도시의 물을 막아 주던 콘크리트 댐. 가운데가 무너져 틈으로 물이 새어 도시 쪽으로 흐른다.",
    facts: [
      ["상태", "중앙부 붕괴 · 누수"],
      ["규모", "길이 약 330m · 높이 34m"],
      ["조사", "아직 접근하지 않음"],
    ],
    actions: ["댐 조사", "수문 복구", "수력 발전 재가동"],
    focus: [10, 0, -112],
    icon: "dam",
    parts: damParts,
  },
  {
    id: "reservoir",
    name: "댐 뒤 저수지",
    code: "RESERVOIR",
    kind: "북쪽 · 물",
    summary: "댐 뒤에 고인 넓은 물. 수위가 많이 내려갔지만 아직 도시에서 가장 큰 물웅덩이다.",
    facts: [
      ["상태", "수위 낮음 · 오염 여부 모름"],
      ["조사", "아직 접근하지 않음"],
    ],
    actions: ["수질 조사", "취수 시설 설치"],
    focus: [0, 0, -160],
    icon: "water",
    parts: () => [box([0, DAM_H - 7.5, -196], [380, 1, 156], "#4a5a58")],
  },
  {
    id: "landfill",
    name: "잔해 산",
    code: "EAST LANDFILL",
    kind: "동쪽 · 폐기물 더미",
    summary: "무너진 건물 잔해와 폐기물이 산처럼 쌓인 곳. 쓸 만한 자재가 묻혀 있을지도 모른다.",
    facts: [
      ["상태", "불안정 · 붕괴 위험"],
      ["높이", "약 30m"],
      ["조사", "아직 접근하지 않음"],
    ],
    actions: ["자재 발굴", "고철 수거"],
    focus: [LANDFILL[0], 0, LANDFILL[1]],
    icon: "mountain",
    parts: landfillParts,
  },
  {
    id: "overpass",
    name: "끊어진 고가도로",
    code: "WEST OVERPASS",
    kind: "서쪽 · 도로",
    summary: "도시 고가도로에서 남북으로 이어지던 길. 가운데 한 구간이 내려앉아 끊겼다.",
    facts: [
      ["상태", "한 구간 붕괴"],
      ["길이", "약 400m"],
      ["조사", "아직 접근하지 않음"],
    ],
    actions: ["구간 보수", "감시 초소 설치"],
    focus: [OVERPASS_X, 0, 0],
    icon: "road",
    parts: overpassParts,
  },
  {
    id: "river",
    name: "말라붙은 강",
    code: "SOUTH RIVERBED",
    kind: "남쪽 · 강바닥",
    summary: "도시 남쪽을 흐르던 강. 지금은 물웅덩이만 군데군데 남은 넓은 강바닥이다.",
    facts: [
      ["상태", "거의 마름 · 웅덩이 군데군데"],
      ["폭", "약 30m"],
      ["조사", "아직 접근하지 않음"],
    ],
    actions: ["물웅덩이 조사", "강바닥 탐색"],
    focus: [0, 0, riverMid],
    icon: "water",
    parts: riverParts,
  },
  {
    id: "bridge",
    name: "끊어진 다리",
    code: "SOUTH BRIDGE",
    kind: "남쪽 · 다리",
    summary: "강을 건너던 작은 다리. 가운데 상판이 무너져 지금은 건널 수 없다.",
    facts: [
      ["상태", "가운데 상판 붕괴"],
      ["조사", "아직 접근하지 않음"],
    ],
    actions: ["다리 보수", "강 건너 정찰"],
    focus: [10, 0, riverMid],
    icon: "bridge",
    parts: bridgeParts,
  },
];

export const landmarkById = (id: string | null | undefined) =>
  LANDMARKS.find((l) => l.id === id) ?? null;
