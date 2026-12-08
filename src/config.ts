// 시간·경제·작업·행동의 조정 가능한 초기 수치. 단위는 게임 1시간 기준이다.
import type { Priority, Resource, Role, WorkArea } from "./model";
export const TIME = {
  // 게임 1시간 = 실제 6초(1배속). 하루는 1배속 2분 24초.
  onlineHourMs: 6000,
  offlineHourMs: 5 * 60_000,
  offlineLimit: 12,
  onlineCatchupLimit: 24,
  maxAdvanceHours: 240,
  pollMs: 250,
  autoSaveMs: 2000,
};
export const ECONOMY = {
  initial: { food: 75, water: 85, power: 45, materials: 65 },
  consumption: { food: 0.18, water: 0.22, power: 0.25 },
  baseProduction: { food: 0.8, water: 1, power: 1.1, materials: 0.65 },
  baseSlots: { food: 3, water: 3, power: 1, materials: 2, guard: 2 },
  facilityProduction: {
    farm: 2.8,
    pump: 3.5,
    generator: 2.5,
    workshop: 1.8,
    housing: 5,
    barracks: 0.15,
    tavern: 0,
    chemlab: 0.5,
  },
  facilityPower: {
    farm: 0.3,
    pump: 0.3,
    generator: 0,
    workshop: 0.15,
    housing: 0,
    barracks: 0,
    tavern: 0.1,
    chemlab: 0.2,
  },
  maintenance: {
    farm: 0.04,
    pump: 0.04,
    generator: 0.08,
    workshop: 0.03,
    housing: 0.02,
    barracks: 0.04,
    tavern: 0.03,
    chemlab: 0.12,
  },
  facilityWorkers: 2,
  unpoweredEfficiency: 0.35,
  unfundedEfficiency: 0.5,
  storage: 150,
  storagePerBuilding: 25,
  /** 밤(석양·새벽은 절반)에 운영 중인 우리 건물마다 드는 조명 전력 */
  nightLightingPerBuilding: 0.06,
  housing: 10,
  /** 쉘터를 제외한 확보 블록 한 곳마다 늘어나는 공동체 수용 인원 */
  housingPerSecuredBlock: 2,
  rationMultiplier: 0.65,
  salvageMultiplier: 1.5,
};
export const WORK = {
  minHealth: 25,
  maxInjury: 60,
  fullHealth: 70,
  fullInjury: 20,
  minEfficiency: 0.4,
  repairWorkers: 2,
  repairPerSkill: 12,
  repairWork: 100,
  conversionWork: 65,
  conversionCostFraction: 0.6,
  conversionMinCost: 10,
};
// 증축(층 올리기)과 병합(단지화). 단계는 1부터, 단지는 본관+별관.
export const GROWTH = {
  maxComplex: 4,
  /** 병합한 동 하나마다 늘어나는 증축 상한 */
  levelsPerAnnex: 3,
  /** 이 단계까지는 동마다 따로 오르고, 넘으면 단지 위로 하나의 탑이 오른다 */
  podiumLevels: 5,
  /** 도시 첫 마천루·메가빌딩 완공 때 모든 세력 관계 상승 */
  skyscraperLevel: 6,
  megaLevel: 9,
  skyscraperRelation: 4,
  megaRelation: 8,
  /** 단계가 오를 때 칸이 늘어나므로, 단계 자체의 생산 보너스는 작게 둔다 */
  outputPerLevel: 0.05,
  slotEveryLevels: 2,
  maintenancePerLevel: 0.3,
  storagePerLevel: 15,
  housingPerLevel: 2,
  expandWork: 70,
  expandWorkPerLevel: 0.3,
  expandCostFraction: 0.8,
  mergeWork: 80,
  mergeCatchUpWork: 25,
  mergeCost: 24,
  mergeOutputBonus: 0.1,
  mergeMaintenanceDiscount: 0.15,
};
// 건물 칸: 층마다 2칸(1층 단독 건물 = 2칸, n층 = 2n칸). 칸마다 시설 하나·주민 1명.
export const ROOMS = {
  /** 한 층의 칸 수 */
  base: 2,
  buildCost: 10,
  rebuildCost: 8,
  buildWork: 55,
  rebuildWork: 40,
  /** 주거 칸 하나의 수용 인원(이전 주거 시설 5명 = 2칸) */
  housing: 2.5,
};
// 공사(칸 개발·복구·증축·굴착·병합)는 실제 시간으로 진행한다. 배정한 인원이 많을수록 빨라진다.
// 시간 값은 주민 1명 기준(ms). 인원이 n명이면 1 + extraWorker×(n-1)배 빠르다.
export const JOBS = {
  /** 한 명 늘 때마다 더해지는 속도 */
  extraWorker: 0.7,
  /** 최대 인원으로도 이보다 빨리 끝나지 않는다 */
  minMs: 30_000,
  /** 진행을 저장해 두는 간격(화면 진행 막대 갱신용) */
  settleMs: 5_000,
  roomMs: 100_000,
  /** 칸이 한 층 위(쉘터는 한 층 아래)일 때마다 곱해진다 */
  roomFloorGrowth: 1.5,
  rebuildFactor: 0.85,
  roomCrew: 3,
  restoreMs: 6 * 60_000,
  restoreCrew: 4,
  expandMs: 4 * 60_000,
  /** 단계가 하나 오를 때마다 곱해진다(8단계 1명 ≈ 하루) */
  expandGrowth: 2.3,
  expandCrewBase: 4,
  expandCrewMax: 8,
  mergeMs: 8 * 60_000,
  mergeGrowth: 1.6,
  /** 별관을 본관 단계까지 끌어올리는 단계마다 더해진다 */
  mergeCatchUpMs: 4 * 60_000,
  mergeCrew: 6,
};
// 시공 숙련: 굴착·증축의 현장 책임자 조건. 소수점 아래는 다음 단계까지의 경험이다(1.4 = 숙련 1, 다음까지 40%).
export const CONSTRUCTION = {
  /** 숙련 상한 */
  maxLevel: 5,
  /** 공사를 마칠 때 인원 각자가 얻는 경험(숙련 0 기준) */
  gain: { room: 0.25, convert: 0.25, restore: 0.35, merge: 0.5, expand: 0.4 },
  /** 증축·굴착은 목표 단계마다 경험이 더 붙는다 */
  expandGainPerLevel: 0.1,
  /** 숙련이 1 오를 때마다 경험이 이만큼 나뉜다(1 + slow×숙련) */
  slow: 0.5,
  /** 기술자 역할의 경험 배수 */
  engineerBonus: 1.5,
  /** 손재주 특성의 경험 배수 */
  handyBonus: 1.25,
  /** 기술자 방문자가 시공 숙련을 갖고 올 확률 */
  visitorChance: 0.35,
};
// 찾아오는 방문자: 12시간마다 확률로 오고, 12시간 안에 답하지 않으면 떠난다.
/** 갱단·세력에게서 되찾은 구역(docs/design/LIBERATED_DISTRICTS.md) */
export const LIBERATION = {
  /** 협상으로 넘겨받으면 낡은 시설 효율 */
  negotiateCondition: 0.4,
  /** 싸워서 되찾으면 시설이 상해 이만큼 */
  battleCondition: 0.25,
  negotiateTrust: 60,
  battleTrust: 30,
  /** 협상은 회수 자재의 이만큼만(나머지는 주민 몫) */
  negotiateLoot: 0.5,
  /** 전투로 상한 시설은 수리 자재가 이만큼 더 든다 */
  battleRepair: 1.25,
  /** 하루 신뢰 변화 */
  trustDaily: 6,
  stableAt: 60,
  stableBonus: 4,
  repairedBonus: 4,
  shortagePenalty: 8,
  /** 되찾은 그 자리에서 원래 주민 한 명이 합류를 청할 확률(대성공이면 반드시, 행동대장·두목이 있던 곳이면 더해서) */
  /** 갱단과 협상해 넘겨받은 건물이 갱단이 무너질 때까지 바치는 생산 몫 */
  tributeShare: 0.3,
  /** 협상 보정: 같은 건물 전투(기본 탐사대)보다 이만큼 유리하게 시작한다 */
  negotiateBonus: 2,
  recruitNegotiate: 0.35,
  recruitBattle: 0.2,
  recruitLeader: 0.15,
  /** 이만큼 믿으면 한 명이 합류를 청한다 */
  joinAt: 70,
  /** 한 명 합류하면 남은 사람들 신뢰가 이만큼 내려간다(다음 사람은 다시 쌓여야) */
  joinTrustCost: 15,
  /** 합류를 거절하거나 답하지 않으면 */
  declinePenalty: 10,
  /** 합류를 청하고 기다리는 시간 */
  stay: 24,
};
/** 안드로이드: 먹고 마시지 않는 대신 전력을 쓰고, 부상은 자재로 수리한다 */
export const ANDROID = {
  /** 시간당 전력(사람은 식량 0.18 + 식수 0.22) */
  power: 0.3,
  /** 부상 수리에 드는 시간당 자재(없으면 부상이 낫지 않는다) */
  repairMaterials: 0.15,
  /** 수리할 때 시간당 부상 회복(사람의 자연 회복과 같은 값) */
  repairRate: 2,
  /** 사기는 이 값에 고정(배고픔·생활실·궁합에 흔들리지 않는다) */
  morale: 65,
  /** 방전(전력 부족)이 꽉 차면 작업 효율이 이만큼까지 떨어진다 */
  dischargedEfficiency: 0.3,
  /** 동료 궁합이 생산에 주는 영향 비율(사람은 1) */
  chemistry: 0.5,
};
export const VISIT = {
  every: 12,
  chance: 0.6,
  stay: 12,
  minStability: 45,
  /** 동시에 기다릴 수 있는 방문자 수 */
  maxQueue: 3,
};
/** 역할이 맞지 않는 칸에 직접 배정하면 생산 배수 */
export const ROLE_MISMATCH = 0.6;
export const LIFE = {
  /** 자기 생활실이 있는 주민의 시간당 추가 사기 회복 */
  homeMorale: 0.15,
  migrationEvery: 12,
  migrationStock: 20,
  migrationCost: 5,
  migrationMorale: 55,
  offlineHealthFloor: 25,
  offlineMoraleFloor: 40,
  /** 갈증이 위험선을 넘으면 시간당 체력 피해(기준값, 사람마다 needDamage로 달라진다). 약 하루 반 */
  thirstDamage: 3,
  /** 굶주림의 시간당 체력 피해 기준값. 약 4~5일 */
  hungerDamage: 0.9,
  shortageMorale: 3,
  rationMorale: 0.35,
  salvageMorale: 0.15,
  moraleRecovery: 0.3,
  injuryRecovery: 2,
  injuryRecoveryShortage: 0.3,
  healthRecovery: 2,
  injuredRecovery: 0.5,
  hungerGain: 12,
  hungerRecovery: 10,
  thirstGain: 15,
  thirstRecovery: 12,
  criticalNeed: 60,
  /** 사기가 이 이하인 주민이 굶주리거나 목마르면 떠날 수 있다(지도자·탐사·파견 중인 주민은 제외) */
  desertMorale: 15,
  /** 위 조건에서 시간당 떠날 확률(사기 0이면 두 배) */
  desertChance: 0.05,
  /** 떠나면서 챙겨 가는 식량·식수(남은 만큼) */
  desertTake: 3,
  /** 누가 떠나면 남은 주민 사기 하락 */
  desertMoraleLoss: 4,
  /** 결핍으로 체력이 이 아래로 떨어지면 경고(지도자면 시간을 멈춘다) */
  dangerHealth: 40,
  logEvery: 6,
};
export const ACTIONS = {
  /** 정복 전투 보급: 내보내는 한 명당 식량 */
  battleFoodPerPerson: 1,
  /** 한 번에 내보낼 수 있는 전투원(상대 조직원 수도 같은 상한). 2026-12-08 대열(자리 1~4) 전투를 위해 5 → 4 */
  maxTeam: 4,
  neutralSupply: 12,
  factionSupply: 30,
  gift: 15,
  giftRelation: 12,
  tradeCost: 12,
  tradeReturn: 10,
  recognitionCost: 10,
  recognitionRelation: 8,
  equipmentCost: 18,
  obligationsEvery: 24,
  tax: 8,
};
export const WORK_NAMES: Record<WorkArea, string> = {
  food: "식량 생산",
  water: "식수 생산",
  power: "전력 생산",
  materials: "자재 회수",
  repair: "건물 복구",
  guard: "경비·방어",
};
export const WORK_ROLES: Record<WorkArea, Role> = {
  food: "farmer",
  water: "engineer",
  power: "engineer",
  materials: "scavenger",
  repair: "engineer",
  guard: "guard",
};
export const PRIORITY_NAMES = ["낮음", "보통", "높음"] as const;
export const DEFAULT_PRIORITIES: Record<WorkArea, Priority> = {
  food: 1,
  water: 1,
  power: 1,
  materials: 1,
  repair: 1,
  guard: 1,
};
export const RESOURCES: Resource[] = ["food", "water", "power", "materials"];
