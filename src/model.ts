export type Resource = "food" | "water" | "power" | "materials";
export type Stock = Record<Resource, number>;
export type WorkArea = Resource | "repair" | "guard";
export type Priority = 0 | 1 | 2;
export type Speed = 0 | 1 | 2 | 4;
export interface Assignment {
  area: WorkArea;
  building: number | null;
  /** 칸에서 일하면 그 칸 번호 */
  room?: number;
}
/** 실제 시간으로 진행하는 공사의 인원·시간(이전 저장에는 없을 수 있어 불러올 때 채운다) */
export interface JobCrew {
  /** 배정한 주민 id */
  crew: string[];
  /** 주민 1명이 할 때 걸리는 실제 시간(ms) */
  durationMs: number;
  /** progress를 마지막으로 정산한 실제 시각(ms) */
  tickedAt: number;
}
export interface Project extends Partial<JobCrew> {
  kind: "restore" | "convert" | "expand" | "merge";
  /** convert는 전환 시설, 이전 저장의 restore는 지정해 둔 시설, 그 밖에는 null */
  target: Facility | null;
  workRequired: number;
  paidMaterials: number;
  /** merge 전용: 본관에 흡수할 이웃 건물 id */
  annex?: number;
  /** expand 전용: 공사 인원 중 누군가 갖춰야 하는 시공 숙련(없거나 0이면 조건 없음) */
  foreman?: number;
}
export type Role = "farmer" | "engineer" | "scavenger" | "guard";
export type Gender = "female" | "male";
export type TraitId = "diligent" | "handy" | "tough" | "cheerful" | "sharpshooter" | "glutton" | "timid";
/** 출신 배경. gang = 전직 갱단원(무너진 조직에서 흩어진 사람, 어느 조직이었는지는 명부 formerGang) */
export type BackgroundId = "guard" | "engineer" | "farmer" | "merchant" | "gang";
/** 직접 고른(또는 뽑은) 외모: 피부·머리색은 목록 번호, 머리 모양은 이름 */
export interface ResidentLookChoice {
  skin: number;
  hair: number;
  style: "long" | "ponytail" | "bob" | "short" | "crop" | "swept";
}
export type Facility =
  | "farm"
  | "pump"
  | "generator"
  | "workshop"
  | "housing"
  | "barracks"
  | "tavern"
  | "chemlab";
export type BuildingStatus =
  | "unknown"
  | "discovered"
  | "secured"
  | "restoring"
  | "operating";
/** 건물 칸 하나를 가리킨다 */
export interface RoomRef {
  building: number;
  room: number;
}
/** 찾아와서 합류를 청하는 사람(답하지 않으면 leaves 시각에 떠난다) */
/** 명부의 사람이 가져오는 정보(직업·나라·안드로이드). 명부 밖 사람(지도자·옛 기본 주민)은 없음 */
export interface RosterInfo {
  /** 직업(src/data/roster.json의 jobs 키). 게임 역할(role)은 직업이 정한다 */
  job?: string;
  /** 나라(안드로이드는 "안드로이드") */
  nation?: string;
  /** 안드로이드: 먹고 마시지 않고 전력을 쓰며, 부상은 자재로 수리한다 */
  android?: boolean;
}
export interface Visitor extends RosterInfo {
  id: string;
  name: string;
  gender: Gender;
  role: Role;
  trait: TraitId | null;
  /** 출신 배경(주민과 같은 항목) */
  background?: BackgroundId | null;
  skill: number;
  /** 시공 숙련(소수점 아래는 다음 단계까지의 경험) */
  construction: number;
  story: string;
  arrived: number;
  leaves: number;
  /** 되찾은 구역의 원래 주민이면 그 건물 id(받으면 그 건물 시설 일꾼이 된다) */
  from?: number;
  /** 되찾은 그 자리에서 합류를 청한 사람(전투·협상). 돌려보내도 원래 주민 신뢰가 내려가지 않는다 */
  onSite?: "battle" | "negotiate";
  /** 명부 사람의 고정 외모 */
  look?: ResidentLookChoice | null;
}
export interface Person extends RosterInfo {
  id: string;
  name: string;
  gender: Gender;
  role: Role;
  /** 특성(작은 장단점). 없으면 null. 지도자도 같은 항목을 가진다 */
  trait: TraitId | null;
  /**
   * 출신 배경. 효과는 그 사람에게만 적용된다(기술자 집안: 본인 시공 +1·공사 ×1.2, 농가: 본인 식량 생산 ×1.1,
   * 경비대: 본인 전투 ×1.15). 떠돌이 상인은 그 사람이 지도자일 때 선물 관계 +4.
   */
  background: BackgroundId | null;
  /** 직접 고른 외모(없으면 아이디로 정해진 외모) */
  look: ResidentLookChoice | null;
  skill: number;
  /** 시공 숙련: 굴착·증축 현장 책임자 조건. 소수점 아래는 다음 단계까지의 경험 */
  construction: number;
  /** 분야별 작업 숙련(0~5, 소수점 아래는 경험). 없으면 모두 0 */
  mastery?: Partial<Record<"food" | "water" | "power" | "materials" | "guard", number>>;
  morale: number;
  health: number;
  hunger: number;
  thirst: number;
  injury: number;
  alive: boolean;
  task: string;
  assignment: Assignment | null;
  /** 직접 정한 작업장(생산 칸). null이면 자동 배정 */
  workplace: RoomRef | null;
  /** 직접 정한 생활실(주거 칸). null이면 쉘터 공동 생활실 */
  home: RoomRef | null;
  /** 사망 기록(언제·왜·어디서). 살아 있거나 기록 이전에 죽었으면 없음 */
  death?: Death;
  /** 굶주림·갈증을 못 견디고 공동체를 떠난 기록(alive는 false, 체력은 그대로). 챙겨 간 식량·식수 */
  departed?: { hour: number; food: number; water: number };
}
/** 사망 원인: 굶주림·갈증(탈수)·전투 부상. 옛 저장에서 기록 없이 죽은 주민은 unknown */
export type DeathCause = "hunger" | "thirst" | "battle" | "unknown";
export interface Death {
  /** 사망 시각. 옛 저장에서 원인만 추정한 경우 없음 */
  hour?: number;
  cause: DeathCause;
  /** 전투면 싸운 건물 이름 */
  place?: string;
}
/** 지금 지도자가 다스리는 동안의 업적(계승하면 새로 센다) */
export interface Reign {
  /** 취임한 게임 시각 */
  since: number;
  /** 옛 저장을 옮겨 온 경우, 이 시각부터 세기 시작했다(그 전 업적은 기록 없음) */
  trackedFrom?: number;
  /** 확보한 건물 */
  secured: number;
  battlesWon: number;
  battlesLost: number;
  /** 합류한 주민 */
  joined: number;
  /** 잃은 주민(사망) */
  lost: number;
  /** 떠난 주민 */
  departed: number;
  /** 다녀온 탐사 */
  expeditions: number;
  /** 끝낸 의뢰 */
  requests: number;
  /** 완공한 시설·복구·증축 */
  built: number;
}
export interface RoomBuild extends Partial<JobCrew> {
  target: Facility;
  progress: number;
  workRequired: number;
  paidMaterials: number;
  /** 업그레이드 공사면 올라갈 단계(시설은 그대로) */
  level?: number;
  /** 업그레이드에 낸 부품(취소·이관 대비 기록) */
  paidParts?: number;
}
/** 건물 안의 칸 하나. 비어 있거나(facility null) 시설 하나를 둔다. */
export interface Room {
  facility: Facility | null;
  build: RoomBuild | null;
  /** 시설 단계(없으면 1). 설계도와 부품으로 올린다 */
  level?: number;
}
/**
 * 의뢰: 술집 픽서의 게시판에 걸리고(board), 받으면 진행 중(requests)이 된다. 의뢰주는 세력.
 * deliver(납품): deadline까지 자원 amount를 가져온다. dispatch(파견): 역할 role 주민 count명을 hours시간 보낸다.
 */
export interface FactionRequest {
  id: number;
  faction: string;
  /** 없으면 납품(이전 저장) */
  kind?: "deliver" | "dispatch";
  resource: Resource;
  amount: number;
  /** 파견: 필요한 역할·인원·시간, 보낸 주민과 돌아오는 시각 */
  role?: Role;
  count?: number;
  hours?: number;
  people?: string[];
  returns?: number;
  reward: {
    kind: "parts" | "blueprint" | "materials" | "relation";
    amount: number;
    facility?: Facility;
  };
  posted: number;
  /** 게시판에서 내려가는 시각(다음 갱신) */
  expires: number;
  accepted: boolean;
  /** 받은 뒤 납품 기한 */
  deadline?: number;
  /** 기한 임박 알림을 보냈는가 */
  warned?: boolean;
}
/** 밖에 나갔던 주민(탐사대·파견)이 돌아왔을 때의 보고서. 확인할 때까지 남는다. */
export interface OutingReport {
  id: number;
  kind: "expedition" | "dispatch";
  /** 돌아온 게임 시간 */
  hour: number;
  /** 탐사한 건물 이름 또는 의뢰한 세력 이름 */
  place: string;
  /** 탐사지 id(다시 보내기용) */
  site?: string;
  people: string[];
  /** 얻은 것(한 줄씩) */
  found: string[];
  /** 다친 주민 이름 */
  hurt: string[];
  /** 덧붙이는 안내(다시 뒤지면 줄어든다 등) */
  note?: string;
}
/** 탐사대: 게임 시간 returns에 돌아온다 */
export interface Expedition {
  id: number;
  /** 탐사지(sites.ts) */
  site?: string;
  /** 이전 저장: 도시 안 폐허 */
  building?: number;
  people: string[];
  departed: number;
  returns: number;
}
export interface Building {
  id: number;
  name: string;
  x: number;
  y: number;
  status: BuildingStatus;
  owner: string | null;
  danger: number;
  terrain: number;
  cost: number;
  progress: number;
  facility: Facility | null;
  loot: number;
  type: string;
  structure: number;
  repairDifficulty: number;
  allowedFacilities: Facility[];
  suitability: Record<Facility, number>;
  effects: { storage: number; housing: number; healing: number };
  project: Project | null;
  /** 증축 단계(1부터). 단지는 모든 동이 같은 단계를 공유한다. */
  level: number;
  /** 병합된 별관이면 본관 id, 독립 건물·본관이면 null */
  annexOf: number | null;
  /** 복구 후 생기는 칸. 증축 1단계마다 1칸씩 늘고, 병합하면 단지에 합쳐진다. */
  rooms: Room[];
  /** 쉘터만: 굴착으로 연 칸 수(굴착은 한 번에 한 칸). 없으면 층마다 2칸 × 층수 */
  openRooms?: number;
  /**
   * 원래 주민(갱단·세력 아래 살던 사람들). count는 아직 합류하지 않은 수, trust는 우리 공동체를 믿는 정도(0~100).
   * 되찾은 뒤에는 낡은 시설에서 일하고, 신뢰가 쌓이면 한 명씩 합류를 청한다. 쉘터·옛 저장의 운영 건물은 없음.
   */
  locals?: { count: number; trust: number };
  /** 갱단·세력 아래에서 돌던 낡은 시설. 확보하면 이 시설 1칸이 낮은 효율로 바로 돈다 */
  oldFacility?: Facility | null;
  /** 수리 전 시설 효율(0~1). 없으면 수리됐거나 처음부터 온전한 건물(1) */
  condition?: number;
  /** 되찾은 방식(수리 전 겉모습): 전투면 부서지고 연기·불꽃, 협상이면 낡은 티만. 수리가 끝나면 사라진다 */
  scars?: "battle" | "negotiate";
  /** 갱단과 협상해 넘겨받은 건물: 갱단이 무너질 때까지 생산의 일부(share)를 그 갱단에 바친다 */
  tribute?: { gang: string; share: number };
}
export interface Faction {
  id: string;
  name: string;
  leader: string;
  title: string;
  color: string;
  relation: number;
  interest: string;
  resource: Resource;
  recognized: number[];
}
export interface Contract {
  allegiance: boolean;
  tax: boolean;
  military: boolean;
  patron: string;
}
export interface LogEntry {
  id: number;
  hour: number;
  category: "system" | "work" | "combat" | "diplomacy";
  text: string;
  important?: boolean;
}
export interface Battle {
  hour: number;
  building: string;
  strength: number;
  defense: number;
  roll: number;
  /** 우리 d20 눈(옛 기록엔 없음) */
  die?: number;
  /** 상대 d20 눈 */
  enemyDie?: number;
  won: boolean;
  casualties: string[];
}
/** 턴제 전투(src/combat/battle.ts)의 결과: 이겼는지, 몇 라운드, 우리 편 남은 체력 비율(0이면 쓰러짐) */
export interface BattleOutcome {
  won: boolean;
  rounds: number;
  units: { id: string; hp: number }[];
}
/** 가장 최근 정복 전투·평화 협상 맞굴림 판정(화면의 주사위 창이 결과를 읽는다) */
export interface CheckResult {
  n: number;
  kind: "secure" | "negotiate";
  building: number;
  /** 우리 d20 */
  die: number;
  /** 상대 d20(옛 판정엔 없음) */
  enemyDie?: number;
  /** 우리 보정치(수치 비교로 정해짐) */
  mod?: number;
  won: boolean;
  /** 이 판정으로 그 자리에서 합류를 청한 방문자 아이디 */
  recruit?: string;
  /** 턴제 전투로 정했으면 그 요약(주사위 대신 화면에 보인다) */
  battle?: { rounds: number; down: number; perfect: boolean };
}
export type GangLieutenantStatus = "waiting" | "active" | "defeated" | "surrendered";
/** 맵의 갱단 하나의 진행(정의는 src/gangs.ts) */
export interface GangState {
  id: string;
  /** 갱단이 쥔 건물(본거지 포함). 우리가 되찾아도 목록은 그대로 두고 owner로 가린다 */
  territory: number[];
  hq: number;
  lieutenants: { id: string; status: GangLieutenantStatus; building: number | null }[];
  /** sealed: 본거지 잠김, active: 열림, defeated/surrendered: 갱단 무너짐 */
  boss: "sealed" | "active" | "defeated" | "surrendered";
}
export interface GameState {
  version: 2;
  campaignId: string;
  revision: number;
  clock: {
    speed: Speed;
    onlineRemainderMs: number;
    offlineRemainderMs: number;
  };
  priorities: Record<WorkArea, Priority>;
  processedCommands: string[];
  warnings: string[];
  seed: number;
  hour: number;
  resources: Stock;
  people: Person[];
  buildings: Building[];
  factions: Faction[];
  leader: string;
  successor: string | null;
  expeditionLeader: boolean;
  partySize: number;
  equipment: number;
  policy: "balanced" | "ration" | "salvage";
  title: "commoner" | "baron";
  contract: Contract | null;
  pendingSuccession: boolean;
  ended: boolean;
  /** 지금 지도자의 업적 기록 */
  reign: Reign;
  /** 지도자 위독 경고(시간을 멈추고 확인을 기다린다). 없으면 null */
  crisis: { person: string; cause: DeathCause; hour: number } | null;
  logs: LogEntry[];
  nextLog: number;
  battles: Battle[];
  lastCheck?: CheckResult;
  /** 이미 본 이야기 장면(갱단 첫 대면·행동대장·두목). 한 판에 한 번만 보여 준다 */
  scenes?: string[];
  /** 맵의 갱단(없으면 저장 이관 때 맵 정의로 만든다) */
  gangs?: GangState[];
  /** 시작할 때 고른 맵 */
  mapId: string;
  /** (옛 저장 호환용) 예전에는 공동체에 붙던 출신 배경. 지금은 주민 개인 항목이라 늘 null */
  background: BackgroundId | null;
  /** 찾아와 합류 답을 기다리는 방문자 대기열(먼저 온 순서, 최대 VISIT.maxQueue) */
  visitors: Visitor[];
  /** 운영 중 사건(고장·침수 등). 칸마다 하나까지 */
  incidents: Incident[];
  nextIncident: number;
  /** 희귀 부품(탐사로 얻고 시설 업그레이드에 쓴다) */
  parts: number;
  /** 얻은 시설 설계도(있으면 그 시설 칸을 업그레이드할 수 있다) */
  blueprints: Facility[];
  /** 나가 있는 탐사대 */
  expeditions: Expedition[];
  /** 확인하지 않은 귀환 보고서(이전 저장에는 없다) */
  reports?: OutingReport[];
  nextExpedition: number;
  /** 건물별 탐사 횟수(같은 곳을 다시 뒤지면 덜 나온다) */
  scavenged: number[];
  /** 탐사지마다 뒤진 횟수와 마지막으로 뒤진 시각(회복 계산) */
  siteVisits?: Record<string, { n: number; at: number }>;
  /** 탐사로 얻은 특별한 물건(증류 노트 등) */
  items: string[];
  /** 합성 알코올(화학 창고가 만들고 술집이 게시판을 갈 때 쓴다) */
  alcohol: number;
  /** 진행 중인 의뢰(술집 픽서에게서 받은 것) */
  requests: FactionRequest[];
  nextRequest: number;
  /** 술집 게시판에 걸린 의뢰(매일 아침 6시에 새로 바뀐다) */
  board: FactionRequest[];
  /** 게시판을 마지막으로 바꾼 날(게임 일 수, 없으면 -1) */
  boardDay: number;
  /** 픽서 평판: 의뢰를 잘 처리할수록 오르고, 더 많은·좋은 의뢰가 걸린다 */
  fixerRep: number;
  lastSavedAt: number;
  offlineSummary: string | null;
}
/**
 * 운영 중 사건. breakdown(고장)·flood(침수)·sealed(침수 봉쇄)는 칸이 멈추고,
 * patched(임시 수리)는 until까지 효율이 떨어진 채 돌다가 다시 고장날 수 있다.
 */
export type IncidentKind = "breakdown" | "patched" | "flood" | "sealed";
export interface Incident {
  id: number;
  kind: IncidentKind;
  building: number;
  room: number;
  /** 생긴(또는 마지막으로 번진) 게임 시각 */
  since: number;
  /** 임시 수리가 버티는 시각 */
  until?: number;
}
export type IncidentChoice = "repair" | "patch" | "drain" | "seal";
export type Command = (
  | {
      type: "negotiate";
      building: number;
    }
  // team: 정복 전투에 내보낼 주민 1~5명(생략하면 강한 순서로 탐사대 인원만큼)
  // result: 턴제 전투 결과(없으면 예전처럼 주사위 맞굴림으로 정한다)
  | { type: "secure"; building: number; team?: string[]; result?: BattleOutcome }
  // crew: 공사에 배정할 주민(생략하면 놀고 있는 주민을 자동으로 고른다)
  | { type: "restore" | "expand"; building: number; crew?: string[] }
  | { type: "merge"; building: number; target: number; crew?: string[] }
  | { type: "room"; building: number; room: number; facility: Facility; crew?: string[] }
  // 진행 중인 공사의 인원 바꾸기(room이 있으면 칸 공사)
  | { type: "crew"; building: number; room?: number; people: string[] }
  | { type: "role"; person: string; role: Role }
  | { type: "party"; size: number }
  | { type: "expeditionLeader"; value: boolean }
  | { type: "policy"; policy: GameState["policy"] }
  | { type: "equipment" }
  | { type: "gift" | "recognition" | "trade"; faction: string }
  | {
      type: "claim";
      faction: string;
      allegiance: boolean;
      tax: boolean;
      military: boolean;
    }
  | { type: "successor"; person: string }
  | { type: "workplace" | "home"; person: string; target: RoomRef | null }
  // visitor: 방문자 아이디(명령의 id는 중복 요청 방지용이라 따로 둔다)
  | { type: "visitor"; visitor: string; accept: boolean }
  // 운영 중 사건에 대응(incident: 사건 번호)
  | { type: "incident"; incident: number; choice: IncidentChoice }
  // 칸 시설 업그레이드(설계도·부품 필요, 칸 공사)
  | { type: "upgrade"; building: number; room: number; crew?: string[] }
  // 도시 밖 탐사지로 탐사대 보내기
  | { type: "expedition"; site: string; people: string[] }
  // 귀환 보고서 확인(닫기)
  | { type: "report"; report: number }
  // 세력 의뢰에 답하기(받기·거절/포기·납품)
  | { type: "request"; request: number; action: "accept" | "decline" | "deliver"; people?: string[] }
  | { type: "priority"; area: WorkArea; priority: Priority }
  | { type: "speed"; speed: Speed }
  // 이야기 장면을 봤다고 기록(다시 보여 주지 않는다)
  | { type: "scene"; scene: string }
  // person: 계승할 주민(생략하면 정해 둔 후계 후보, 그도 없으면 사기가 가장 높은 주민)
  | { type: "succeed"; person?: string }
  | { type: "end" }
  // 위독 경고 확인
  | { type: "ack" }
) & {
  id?: string;
  /** 명령을 내린 실제 시각(ms). 생략하면 지금 */
  at?: number;
};
export interface Result {
  state: GameState;
  error?: string;
}
