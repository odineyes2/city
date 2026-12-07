import type { BackgroundId, Facility, GameState, Gender, Resource, ResidentLookChoice, Role, RosterInfo, TraitId } from "./model";
import { DEFAULT_MAP, personFrom, rollSkill, type FollowerDraft, type MapId } from "./origins";
/** 처음 주민 10명의 성별(p0–p9 순서). 바꾸려면 이 목록만 고친다. */
export const STARTING_GENDERS: Gender[] = [
  "female", // 윤서
  "male", // 도윤
  "female", // 하린
  "male", // 서진
  "male", // 지호
  "female", // 수아
  "male", // 이준
  "female", // 나래
  "male", // 민재
  "female", // 해솔
];
/** 찾아오는 방문자 이름과 성별(이미 있는 이름은 건너뛴다) */
export const VISITOR_NAMES: [string, Gender][] = [
  ["가온", "female"], ["하람", "male"], ["새봄", "female"], ["태오", "male"],
  ["다온", "female"], ["로운", "male"], ["은솔", "female"], ["시우", "male"],
  ["보람", "female"], ["건우", "male"], ["여름", "female"], ["한결", "male"],
  ["다솜", "female"], ["우진", "male"], ["봄이", "female"], ["재윤", "male"],
  ["소이", "female"], ["강산", "male"], ["아라", "female"], ["누리", "male"],
];
/** 역할별 방문 사연 */
export const VISITOR_STORIES: Record<Role, string[]> = {
  farmer: [
    "무너진 온실에서 씨앗 한 자루를 지켜 왔다고 합니다.",
    "강가 마을이 물에 잠긴 뒤 먹을 것을 키울 곳을 찾고 있습니다.",
  ],
  engineer: [
    "꺼진 정수장을 혼자 고치다 부품이 떨어져 길을 나섰습니다.",
    "배전반 소리만 듣고도 고장을 안다는 떠돌이 기술자입니다.",
  ],
  scavenger: [
    "폐허 지도를 머릿속에 그려 둔 회수꾼입니다.",
    "철의 조합에서 도망쳐 나와 몸을 숨길 곳을 찾고 있습니다.",
  ],
  guard: [
    "흰탑의 경비대에서 쫓겨났지만 총은 아직 손에 익습니다.",
    "탐사대를 따라 다니며 길목을 지켜 온 사람입니다.",
  ],
};
/** 저장에 성별이 없던 주민: 처음 주민은 위 목록, 그 밖(이주민)은 번갈아 */
export const genderFor = (id: string, index: number): Gender =>
  /^p\d+$/.test(id) && STARTING_GENDERS[Number(id.slice(1))]
    ? STARTING_GENDERS[Number(id.slice(1))]
    : index % 2
      ? "male"
      : "female";
import { ECONOMY, DEFAULT_PRIORITIES } from "./config";
import { buildingTraits, originalDistrict } from "./buildings";
import { initGangs } from "./gangs";
import { blankReign } from "./reign";
export const RESOURCE_NAMES: Record<Resource, string> = {
  food: "식량",
  water: "식수",
  power: "전력",
  materials: "자재",
};
export const ROLE_NAMES: Record<Role, string> = {
  farmer: "재배",
  engineer: "기술",
  scavenger: "수색",
  guard: "경비",
};
export const FACILITIES: Record<
  Facility,
  {
    name: string;
    description: string;
    role: Role;
    resource?: Resource;
    amount: number;
  }
> = {
  farm: {
    name: "수경 농장",
    description: "재배 주민이 식량 생산 · 전력·유지 자재 필요",
    role: "farmer",
    resource: "food",
    amount: ECONOMY.facilityProduction.farm,
  },
  pump: {
    name: "정수 시설",
    description: "기술 주민이 식수 생산 · 전력·유지 자재 필요",
    role: "engineer",
    resource: "water",
    amount: ECONOMY.facilityProduction.pump,
  },
  generator: {
    name: "발전 시설",
    description: "기술 주민이 전력 생산",
    role: "engineer",
    resource: "power",
    amount: ECONOMY.facilityProduction.generator,
  },
  workshop: {
    name: "재활용 작업장",
    description: "수색 주민이 자재 생산",
    role: "scavenger",
    resource: "materials",
    amount: ECONOMY.facilityProduction.workshop,
  },
  housing: {
    name: "주거 구역",
    description: "칸마다 수용 인원 +2.5 · 개인 생활실(사기 회복 +) · 찾아온 방문자를 받을 자리",
    role: "engineer",
    amount: ECONOMY.facilityProduction.housing,
  },
  barracks: {
    name: "방위 초소",
    description: "배정 경비·적합성에 따른 방어 보너스 · 군사 의무 대응",
    role: "guard",
    amount: ECONOMY.facilityProduction.barracks,
  },
  tavern: {
    name: "술집",
    description: "픽서가 의뢰를 걸어 두는 곳 · 합성 알코올이 넉넉하면 의뢰가 더 걸린다 · 증류 노트·화학 창고 필요",
    role: "scavenger",
    amount: ECONOMY.facilityProduction.tavern,
  },
  chemlab: {
    name: "화학 창고",
    description: "기술 주민이 자재로 합성 알코올을 만든다 · 유지 자재 많음 · 증류 노트 필요",
    role: "engineer",
    amount: ECONOMY.facilityProduction.chemlab,
  },
};
// 시설은 단계마다 다른 이름이다(폐품으로 버팀 → 고쳐 쓴 기계 → 되살린 전쟁 전 기술).
// FACILITIES[f].name은 분류 이름(칸 개발 메뉴·설계도·적합도), 지은 칸은 facilityName(f, 단계)로 부른다.
export const FACILITY_STAGES: Record<Facility, { short: string; names: [string, string, string] }> = {
  generator: { short: "발전", names: ["인력 발전기", "디젤 발전기", "연료전지 발전소"] },
  pump: { short: "정수", names: ["빗물 여과통", "모래 여과 정수기", "역삼투 정수 설비"] },
  farm: { short: "식량", names: ["버섯 재배 상자", "수경 재배대", "자동 수경 농장"] },
  workshop: { short: "재활용", names: ["고물 분해대", "용접 작업장", "정밀 가공 공방"] },
  housing: { short: "주거", names: ["침낭 바닥", "2층 침상 칸", "개인 거주실"] },
  barracks: { short: "경비", names: ["바리케이드 초소", "철판 경비소", "무장 경비대 본부"] },
  tavern: { short: "술집", names: ["드럼통 술판", "지하 선술집", "픽서 라운지"] },
  chemlab: { short: "화학", names: ["약품 보관함", "증류 작업실", "화학 실험실"] },
};
/** 단계별 시설 이름(1단계부터) */
export const facilityName = (f: Facility, level = 1) => {
  const names = FACILITY_STAGES[f].names;
  return names[Math.max(1, Math.min(names.length, level)) - 1];
};
/** 지은 칸의 이름(단계 반영) */
export const roomName = (room: { facility: Facility | null; level?: number }) =>
  room.facility ? facilityName(room.facility, room.level ?? 1) : "";
/** "디젤 발전기 · 발전 2단계" */
export const stageLabel = (f: Facility, level = 1) =>
  `${facilityName(f, level)} · ${FACILITY_STAGES[f].short} ${level}단계`;
export const STATUS_NAMES = {
  unknown: "미발견",
  discovered: "발견",
  secured: "확보",
  restoring: "공사 중",
  operating: "운영 중",
};
/** 첫 지도자: 시작 화면에서 직접 고른다는 것만 다르고, 항목은 다른 주민과 같은 틀(PersonDraft) */
export interface LeaderProfile extends RosterInfo {
  /** 명부 사람이면 그 번호(주민 아이디로 써서 초상화·소품이 맞는다) */
  rosterId?: string;
  name: string;
  gender: Gender;
  role: Role;
  look: ResidentLookChoice;
  background: BackgroundId | null;
  trait: TraitId | null;
  /** 없으면 부하와 같은 범위에서 뽑는다 */
  skill?: number;
}
/** 시작 화면에서 고른 내용으로 새 게임: 지도자 1명 + 부하 2명 */
export function createCampaign(options: {
  leader: LeaderProfile;
  followers: FollowerDraft[];
  mapId?: MapId;
  seed?: number;
  now?: number;
  campaignId?: string;
}): GameState {
  const now = options.now ?? Date.now(),
    seed = options.seed ?? Math.floor(Math.random() * 2 ** 31),
    g = newGame(seed, now, options.campaignId ?? `city-${seed}-${now}`),
    l = options.leader;
  // 지도자·부하 모두 같은 틀(personFrom)로 만든다. 지도자는 시작 화면에서 고른 값, 부하는 뽑은 값.
  g.people = [
    personFrom(
      {
        name: l.name.trim().slice(0, 12) || "지도자",
        gender: l.gender,
        role: l.role,
        trait: l.trait,
        background: l.background,
        skill: l.skill ?? rollSkill(),
        look: l.look,
        job: l.job,
        nation: l.nation,
        android: l.android,
      },
      l.rosterId ?? "p0",
    ),
    // 명부 사람은 명부 번호를 아이디로 써서 소품·개인 색이 초상화 프롬프트와 같게 한다
    ...options.followers.slice(0, 2).map((f, i) => personFrom(f, f.rosterId ?? `p${i + 1}`)),
  ];
  g.leader = g.people[0].id;
  g.mapId = options.mapId ?? DEFAULT_MAP;
  g.gangs = initGangs(g.mapId);
  g.background = null;
  g.successor = g.people[1]?.id ?? null;
  g.partySize = 2;
  g.logs = [
    {
      id: 0,
      hour: 0,
      category: "system",
      text: `${g.people[0].name}와(과) 부하 ${g.people.length - 1}명이 하부 환승역에 자리를 잡았습니다. 사람을 모으고, 이곳을 우리의 도시로 만드세요.`,
      important: false,
    },
  ];
  return g;
}
export function newGame(
  seed = 727,
  now = Date.now(),
  campaignId = `city-${seed}-${now}`,
): GameState {
  const names = [
    "윤서",
    "도윤",
    "하린",
    "서진",
    "지호",
    "수아",
    "이준",
    "나래",
    "민재",
    "해솔",
  ];
  const roles: Role[] = [
    "guard",
    "farmer",
    "farmer",
    "engineer",
    "engineer",
    "scavenger",
    "scavenger",
    "guard",
    "engineer",
    "farmer",
  ];
  const labels = [
    "하부 환승 쉘터",
    "옛 식료품점",
    "빗물 집수장",
    "서부 공동 주택",
    "폐쇄 배전소",
    "골목 정비소",
    "철골 주차장",
    "교각 시장",
    "검문 초소",
    "온실 연구동",
    "수몰 도서관",
    "동부 아파트",
    "철도 창고",
    "흰탑 전초지",
    "고가 쉼터",
    "폐병원",
    "태양광 옥상",
    "중앙 물류국",
    "기계 보관소",
    "관측 타워",
  ];
  return {
    version: 2,
    campaignId,
    revision: 0,
    clock: { speed: 0, onlineRemainderMs: 0, offlineRemainderMs: 0 },
    priorities: { ...DEFAULT_PRIORITIES },
    processedCommands: [],
    warnings: [],
    seed: seed >>> 0,
    hour: 0,
    resources: { ...ECONOMY.initial },
    // 기본 주민(시험·옛 시작)도 같은 틀로 만든다
    people: names.map((name, i) =>
      personFrom(
        {
          name,
          gender: STARTING_GENDERS[i],
          role: roles[i],
          trait: null,
          background: null,
          look: null,
          skill: 1 + (i % 3) * 0.2,
        },
        `p${i}`,
      ),
    ),
    buildings: labels.map((name, i) => ({
      id: i,
      ...buildingTraits(i),
      ...originalDistrict(i, buildingTraits(i)),
      name,
      x: i % 5,
      y: Math.floor(i / 5),
      status:
        i === 0 ? "operating" : i === 1 || i === 5 ? "discovered" : "unknown",
      owner:
        i === 0
          ? "player"
          : i === 8 || i === 13
            ? "tower"
            : i === 7 || i === 12
              ? "bridge"
              : i === 17 || i === 18
                ? "iron"
                : null,
      danger: i === 0 ? 0 : 12 + i * 3,
      terrain: i % 4 === 0 ? 1.25 : 1,
      cost: 16 + (i % 5) * 4,
      progress: 0,
      facility: i === 0 ? "housing" : null,
      loot: 8 + (i % 4) * 4,
    })),
    factions: [
      {
        id: "bridge",
        name: "교각 연맹",
        leader: "류하",
        title: "남작",
        color: "#c3a46c",
        relation: 25,
        interest: "식량과 안전한 교역로",
        resource: "food",
        recognized: [],
      },
      {
        id: "tower",
        name: "흰탑 자치령",
        leader: "백서린",
        title: "백작",
        color: "#8caebb",
        relation: 10,
        interest: "식수와 공동체의 안정",
        resource: "water",
        recognized: [],
      },
      {
        id: "iron",
        name: "철의 조합",
        leader: "강무진",
        title: "남작",
        color: "#bf7c6b",
        relation: -5,
        interest: "자재와 군사 협력",
        resource: "materials",
        recognized: [],
      },
    ],
    leader: "p0",
    successor: "p1",
    expeditionLeader: false,
    partySize: 3,
    equipment: 1,
    policy: "balanced",
    title: "commoner",
    contract: null,
    pendingSuccession: false,
    ended: false,
    reign: blankReign(0),
    crisis: null,
    logs: [
      {
        id: 0,
        hour: 0,
        category: "system",
        text: "하부 환승역에 10명의 생존자가 모였습니다. 식량과 식수를 확보하고, 이곳을 우리의 도시로 만드세요.",
      },
    ],
    nextLog: 1,
    battles: [],
    mapId: "basic-1",
    gangs: initGangs("basic-1"),
    background: null,
    visitors: [],
    incidents: [],
    nextIncident: 1,
    parts: 0,
    blueprints: [],
    expeditions: [],
    nextExpedition: 1,
    scavenged: Array(20).fill(0),
    siteVisits: {},
    requests: [],
    nextRequest: 1,
    items: [],
    reports: [],
    alcohol: 0,
    board: [],
    boardDay: -1,
    fixerRep: 0,
    lastSavedAt: now,
    offlineSummary: null,
  };
}
