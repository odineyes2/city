// 턴제 전투의 사람별 구성: 직업군(솔로·넷러너·테키 …) · 포지션(탱커·힐러·딜러) · 아이템 · 기술.
// 두 층 구조(2026-12-07 사용자 결정): 명부의 생활 직업(src/data/roster.json의 jobs, 일터·초상화에 쓰임) 위에
// 직업군 10개를 둔다. 생활 직업 하나가 직업군·포지션·아이템·기술을 모두 정한다. 명부 밖 사람(옛 저장)은 게임 역할로 대신 고른다.
// 직업군은 9개를 모두 정의해 두되, 맵마다 열린 것만 나온다(기본맵 1: 솔로·넷러너·테키). 새 맵을 만들 때
// 그 맵에서 여는 직업군의 opensOn에 맵 아이디를 넣고, 그 직업군을 쓰는 생활 직업·패시브 효과를 함께 더한다.
// 갱은 직업군이 아니라 소속·출신이다(갱단원도 솔로·테키·넷러너일 수 있다). 현역 갱단원은 명부의 갱단 풀(roster.ts).
import type { Person, Role } from "../model";

export type CombatClass =
  | "solo"
  | "netrunner"
  | "tech"
  | "rockerboy"
  | "media"
  | "exec"
  | "lawman"
  | "fixer"
  | "nomad";
export type Position = "tank" | "healer" | "dealer";

export interface ClassInfo {
  name: string;
  /** 이 세계에서 어떤 사람들인지 */
  desc: string;
  /** 전투 패시브(열린 직업군만 효과가 있다. 아직 안 열린 직업군은 등장할 때 정한다) */
  passive: string | null;
  /** 이 직업군이 나오는 맵(비었으면 아직 어느 맵에도 없음) */
  opensOn: string[];
}
export const CLASS_INFO: Record<CombatClass, ClassInfo> = {
  solo: { name: "솔로", desc: "싸움으로 먹고사는 사람. 경호·저격·용병.", passive: "치명타 확률 +10%", opensOn: ["basic-1"] },
  netrunner: { name: "넷러너", desc: "끊긴 회선과 옛 기록을 파고드는 사람.", passive: "기세가 1.5배로 찬다", opensOn: ["basic-1"] },
  tech: { name: "테키", desc: "고치고 만들고 키우는 손재주꾼.", passive: "회복·보호막 +25%", opensOn: ["basic-1"] },
  rockerboy: { name: "락커보이", desc: "노래와 무대로 사람을 움직이는 반항아.", passive: null, opensOn: [] },
  media: { name: "미디어", desc: "보고 들은 것을 퍼뜨려 진실을 드러내는 사람.", passive: null, opensOn: [] },
  exec: { name: "이그젝", desc: "옛 기업의 간부. 돈과 사람을 부린다.", passive: null, opensOn: [] },
  lawman: { name: "로맨", desc: "무너진 도시에서도 질서를 지키려는 사람.", passive: null, opensOn: [] },
  fixer: { name: "픽서", desc: "사람과 물건을 이어 주는 중개인.", passive: null, opensOn: [] },
  nomad: { name: "노마드", desc: "도시 밖을 떠도는 운반꾼과 그 가족.", passive: null, opensOn: [] },
};
/** 이 맵에서 열린 직업군 */
export const openClasses = (mapId: string) =>
  (Object.keys(CLASS_INFO) as CombatClass[]).filter((c) => CLASS_INFO[c].opensOn.includes(mapId));
export const POSITION_INFO: Record<Position, { name: string; short: string }> = {
  tank: { name: "탱커", short: "막기" },
  healer: { name: "힐러", short: "회복" },
  dealer: { name: "딜러", short: "공격" },
};

/** 기술이 겨누는 곳 */
export type Target = "enemy" | "enemies" | "ally" | "allies" | "self";
/** 기술 효과 하나. 수치는 쓰는 사람의 공격력(atk)에 곱한다 */
export type Effect =
  | { kind: "damage"; mult: number; hits?: number; crit?: number; sure?: boolean }
  | { kind: "heal"; mult: number }
  | { kind: "shield"; mult: number }
  | { kind: "taunt"; turns: number }
  | { kind: "guard"; turns: number; amount: number }
  | { kind: "buff"; turns: number; amount: number }
  | { kind: "weaken"; turns: number; amount: number }
  | { kind: "expose"; turns: number; amount: number }
  | { kind: "stun"; chance: number }
  | { kind: "dot"; turns: number; mult: number; label: string }
  | { kind: "regen"; turns: number; mult: number }
  | { kind: "cleanse" };
export interface Skill {
  id: string;
  name: string;
  desc: string;
  target: Target;
  effects: Effect[];
  /** 다시 쓰기까지 내 차례 수(0이면 매번) */
  cooldown: number;
  /** 필살기: 기세 100을 쓴다 */
  ultimate?: boolean;
  /** 거리(없으면 쓰는 사람의 기본 거리) — 대열 규칙 */
  range?: Range;
}

/**
 * 대열(자리 1~4, 1이 맨 앞) 규칙: 상대를 겨누는 기술은 거리마다 쓸 수 있는 자리와 닿는 상대 자리가 정해진다.
 * 근접은 앞 두 자리에서 앞 두 자리를, 중거리는 앞 세 자리에서 앞 세 자리를, 원거리는 뒤 세 자리에서 모두를.
 * 아군·자신에게 쓰는 기술과 필살기는 어느 자리에서나 쓴다(필살기 광역은 모두에게 닿는다). 2026-12-08 다키스트 던전식 대열.
 */
export type Range = "melee" | "mid" | "ranged";
export const RANGE_RANKS: Record<Range, { use: number[]; reach: number[]; name: string }> = {
  melee: { use: [1, 2], reach: [1, 2], name: "근접" },
  mid: { use: [1, 2, 3], reach: [1, 2, 3], name: "중거리" },
  ranged: { use: [2, 3, 4], reach: [1, 2, 3, 4], name: "원거리" },
};
/** 직업별 기본 거리 */
export const JOB_RANGE: Record<string, Range> = {
  bodyguard: "melee",
  scrap: "melee",
  bouncer: "melee",
  guide: "melee",
  drone: "mid",
  neon: "mid",
  limb: "mid",
  cook: "mid",
  hydro: "mid",
  solder: "mid",
  grid: "mid",
  sniper: "ranged",
  signal: "ranged",
  data: "ranged",
  pilot: "ranged",
  fungus: "ranged",
};
/** 상대 싸우는 방식별 거리 */
export const STYLE_RANGE: Record<string, Range> = { 근접: "melee", 방어: "melee", 원거리: "ranged", 투척: "ranged", 정찰: "mid", 지휘: "mid" };
export interface Item {
  name: string;
  desc: string;
  hp?: number;
  atk?: number;
  def?: number;
  crit?: number;
  heal?: number;
  speed?: number;
  stun?: number;
}
export interface Kit {
  job: string;
  cls: CombatClass;
  position: Position;
  /** 기본 거리(대열 규칙) */
  range: Range;
  item: Item;
  skills: Skill[];
}

const dmg = (mult: number, extra: Partial<Extract<Effect, { kind: "damage" }>> = {}): Effect => ({ kind: "damage", mult, ...extra });

/** 계열마다 같은 기본기(재사용 대기 없음) */
const BASIC: Partial<Record<CombatClass, Skill>> = {
  solo: { id: "strike", name: "후려치기", desc: "가장 믿는 한 방.", target: "enemy", effects: [dmg(1)], cooldown: 0 },
  netrunner: {
    id: "jab",
    name: "회선 찌르기",
    desc: "약한 공격과 함께 약점을 1턴 드러낸다.",
    target: "enemy",
    effects: [dmg(0.85), { kind: "expose", turns: 1, amount: 0.2 }],
    cooldown: 0,
  },
  tech: { id: "wrench", name: "공구 휘두르기", desc: "손에 든 공구로 친다.", target: "enemy", effects: [dmg(0.9)], cooldown: 0 },
};

type Def = { cls: CombatClass; position: Position; item: Item; skills: [Skill, Skill, Skill] };
const s = (
  id: string,
  name: string,
  desc: string,
  target: Target,
  effects: Effect[],
  cooldown: number,
  ultimate = false,
): Skill => ({ id, name, desc, target, effects, cooldown, ...(ultimate ? { ultimate } : {}) });

/** 직업별 구성: 기술 두 개(재사용 대기) + 필살기 */
const JOB_KITS: Record<string, Def> = {
  bodyguard: {
    cls: "solo",
    position: "tank",
    item: { name: "접이식 방탄 방패", desc: "받는 피해 -10%", def: 0.1 },
    skills: [
      s("cover", "막아서기", "2턴 동안 상대의 공격을 끌어오고 단단해진다.", "self", [{ kind: "taunt", turns: 2 }, { kind: "guard", turns: 2, amount: 0.3 }], 3),
      s("bash", "방패 밀치기", "방패로 밀쳐 35% 확률로 기절시킨다.", "enemy", [dmg(0.8), { kind: "stun", chance: 0.35 }], 2),
      s("contract", "마지막 계약", "모두에게 보호막을 씌우고 2턴 동안 공격을 끌어온다.", "allies", [{ kind: "shield", mult: 1.4 }, { kind: "taunt", turns: 2 }], 0, true),
    ],
  },
  scrap: {
    cls: "solo",
    position: "tank",
    item: { name: "고철 덧댄 갑옷", desc: "체력 +20%", hp: 0.2 },
    skills: [
      s("wall", "고철 방벽", "2턴 동안 공격을 끌어오고 1턴 단단해진다.", "self", [{ kind: "taunt", turns: 2 }, { kind: "guard", turns: 1, amount: 0.4 }], 3),
      s("crowbar", "쇠지레 내려치기", "내려쳐 2턴 동안 약점을 드러낸다.", "enemy", [dmg(1.1), { kind: "expose", turns: 2, amount: 0.25 }], 2),
      s("avalanche", "고철 산사태", "쌓아 둔 고철을 무너뜨려 모두를 치고 30% 확률로 기절시킨다.", "enemies", [dmg(1), { kind: "stun", chance: 0.3 }], 0, true),
    ],
  },
  bouncer: {
    cls: "solo",
    position: "tank",
    item: { name: "귀걸이 무전기", desc: "체력 +15%", hp: 0.15 },
    skills: [
      s("door", "문 막기", "2턴 동안 공격을 끌어오고 단단해진다.", "self", [{ kind: "taunt", turns: 2 }, { kind: "guard", turns: 2, amount: 0.3 }], 3),
      s("collar", "멱살 잡기", "붙잡아 35% 확률로 기절시킨다.", "enemy", [dmg(0.85), { kind: "stun", chance: 0.35 }], 2),
      s("banned", "출입 금지", "모두를 밀어내고 2턴 동안 공격력을 30% 깎는다.", "enemies", [dmg(0.8), { kind: "weaken", turns: 2, amount: 0.3 }], 0, true),
    ],
  },


  sniper: {
    cls: "solo",
    position: "dealer",
    item: { name: "개조 저격총", desc: "치명타 확률 +15%", crit: 0.15 },
    skills: [
      s("vital", "급소 노리기", "치명타 확률이 30% 높은 한 발.", "enemy", [dmg(1.3, { crit: 0.3 })], 2),
      s("suppress", "제압 사격", "모두를 쏴서 1턴 동안 공격력을 30% 깎는다.", "enemies", [dmg(0.45), { kind: "weaken", turns: 1, amount: 0.3 }], 3),
      s("oneshot", "옥상의 한 발", "반드시 치명타가 되는 한 발.", "enemy", [dmg(2.6, { sure: true })], 0, true),
    ],
  },
  guide: {
    cls: "solo",
    position: "dealer",
    item: { name: "손때 묻은 도시 지도", desc: "속도 +3", speed: 3 },
    skills: [
      s("ambush", "지름길 기습", "치명타 확률이 20% 높은 기습.", "enemy", [dmg(1.2, { crit: 0.2 })], 2),
      s("retreat", "퇴로 확보", "아군 모두 1턴 동안 받는 피해가 25% 준다.", "allies", [{ kind: "guard", turns: 1, amount: 0.25 }], 3),
      s("lure", "무너진 길로 유인", "모두를 끌어들여 치고 50% 확률로 기절시킨다.", "enemies", [dmg(0.8), { kind: "stun", chance: 0.5 }], 0, true),
    ],
  },
  signal: {
    cls: "netrunner",
    position: "dealer",
    item: { name: "도청 안테나", desc: "기절 확률 +10%", stun: 0.1 },
    skills: [
      s("jam", "전파 교란", "모두를 살짝 치고 2턴 동안 공격력을 25% 깎는다.", "enemies", [dmg(0.3), { kind: "weaken", turns: 2, amount: 0.25 }], 3),
      s("overload", "신호 과부하", "강한 한 방, 25% 확률로 기절.", "enemy", [dmg(1.3), { kind: "stun", chance: 0.25 }], 2),
      s("blackout", "도시 전체 정전", "모두를 치고 40% 확률로 기절시킨다.", "enemies", [dmg(1.1), { kind: "stun", chance: 0.4 }], 0, true),
    ],
  },
  data: {
    cls: "netrunner",
    position: "dealer",
    item: { name: "옛 저장 장치", desc: "치명타 확률 +8%", crit: 0.08 },
    skills: [
      s("analyze", "약점 분석", "3턴 동안 약점을 크게 드러낸다.", "enemy", [dmg(0.6), { kind: "expose", turns: 3, amount: 0.35 }], 3),
      s("overwrite", "기록 덮어쓰기", "강한 한 방.", "enemy", [dmg(1.45)], 2),
      s("delete", "삭제 명령", "한 명을 크게 치고 모두의 약점을 2턴 드러낸다.", "enemy", [dmg(2.4), { kind: "expose", turns: 2, amount: 0.25 }], 0, true),
    ],
  },
  pilot: {
    cls: "netrunner",
    position: "dealer",
    item: { name: "관제 고글", desc: "공격력 +5% · 속도 +2", atk: 0.05, speed: 2 },
    skills: [
      s("bomb", "드론 폭격", "모두를 친다.", "enemies", [dmg(0.6)], 2),
      s("scout", "정찰 드론", "아군 모두 2턴 동안 공격력 +20%.", "allies", [{ kind: "buff", turns: 2, amount: 0.2 }], 3),
      s("squadron", "편대 출격", "드론 편대가 모두를 두 번 친다.", "enemies", [dmg(0.7, { hits: 2 })], 0, true),
    ],
  },
  neon: {
    cls: "netrunner",
    position: "healer",
    item: { name: "골목 단골 명함", desc: "회복 +15%", heal: 0.15 },
    skills: [
      s("cheer", "수다로 북돋기", "한 명을 회복하고 2턴 동안 공격력 +15%.", "ally", [{ kind: "heal", mult: 1.2 }, { kind: "buff", turns: 2, amount: 0.15 }], 2),
      s("sway", "말로 흔들기", "2턴 동안 공격력을 35% 깎고 30% 확률로 기절시킨다.", "enemy", [{ kind: "weaken", turns: 2, amount: 0.35 }, { kind: "stun", chance: 0.3 }], 3),
      s("song", "골목의 노래", "아군 모두 회복하고 2턴 동안 공격력 +20%.", "allies", [{ kind: "heal", mult: 1 }, { kind: "buff", turns: 2, amount: 0.2 }], 0, true),
    ],
  },
  limb: {
    cls: "tech",
    position: "healer",
    item: { name: "현장 수리 키트", desc: "회복 +20%", heal: 0.2 },
    skills: [
      s("patch", "응급 수리", "한 명을 크게 회복한다.", "ally", [{ kind: "heal", mult: 1.6 }], 2),
      s("brace", "관절 고정", "한 명에게 보호막을 씌우고 1턴 단단하게 한다.", "ally", [{ kind: "shield", mult: 1.2 }, { kind: "guard", turns: 1, amount: 0.2 }], 3),
      s("overhaul", "전신 오버홀", "아군 모두 크게 회복하고 나쁜 상태를 지운다.", "allies", [{ kind: "heal", mult: 1.3 }, { kind: "cleanse" }], 0, true),
    ],
  },
  cook: {
    cls: "tech",
    position: "healer",
    item: { name: "보온 도시락통", desc: "회복 +10% · 체력 +10%", heal: 0.1, hp: 0.1 },
    skills: [
      s("meal", "든든한 한 끼", "한 명을 회복한다.", "ally", [{ kind: "heal", mult: 1.4 }], 2),
      s("sauce", "매운 소스 투척", "맞히고 2턴 동안 공격력을 30% 깎는다.", "enemy", [dmg(0.7), { kind: "weaken", turns: 2, amount: 0.3 }], 3),
      s("feast", "잔칫상", "아군 모두 회복하고 1턴 단단하게 한다.", "allies", [{ kind: "heal", mult: 1.2 }, { kind: "guard", turns: 1, amount: 0.25 }], 0, true),
    ],
  },
  hydro: {
    cls: "tech",
    position: "healer",
    item: { name: "약초 분무기", desc: "회복 +15%", heal: 0.15 },
    skills: [
      s("herb", "진정 약초", "한 명을 회복한다.", "ally", [{ kind: "heal", mult: 1.5 }], 2),
      s("growth", "성장 촉진제", "아군 모두 3턴 동안 조금씩 회복한다.", "allies", [{ kind: "regen", turns: 3, mult: 0.45 }], 3),
      s("greenhouse", "옥상 온실", "아군 모두 크게 회복한다.", "allies", [{ kind: "heal", mult: 1.45 }], 0, true),
    ],
  },
  solder: {
    cls: "tech",
    position: "dealer",
    item: { name: "개조 테이저", desc: "기절 확률 +10%", stun: 0.1 },
    skills: [
      s("shock", "전기 충격", "35% 확률로 기절시킨다.", "enemy", [dmg(1), { kind: "stun", chance: 0.35 }], 2),
      s("burnout", "회로 폭주", "맞히고 3턴 동안 태운다.", "enemy", [dmg(0.5), { kind: "dot", turns: 3, mult: 0.45, label: "화상" }], 3),
      s("short", "합선 폭발", "모두를 치고 2턴 동안 태운다.", "enemies", [dmg(1.1), { kind: "dot", turns: 2, mult: 0.35, label: "화상" }], 0, true),
    ],
  },
  grid: {
    cls: "tech",
    position: "dealer",
    item: { name: "절연 장갑", desc: "공격력 +5% · 받는 피해 -5%", atk: 0.05, def: 0.05 },
    skills: [
      s("whip", "고압선 휘감기", "강한 한 방, 20% 확률로 기절.", "enemy", [dmg(1.25), { kind: "stun", chance: 0.2 }], 2),
      s("discharge", "방전", "모두를 친다.", "enemies", [dmg(0.6)], 3),
      s("lightning", "철탑 낙뢰", "모두에게 벼락을 떨어뜨린다.", "enemies", [dmg(1.5)], 0, true),
    ],
  },
  drone: {
    cls: "tech",
    position: "tank",
    item: { name: "호위 드론", desc: "체력 +15%", hp: 0.15 },
    skills: [
      s("decoy", "미끼 드론", "2턴 동안 공격을 끌어오고 1턴 단단해진다.", "self", [{ kind: "taunt", turns: 2 }, { kind: "guard", turns: 1, amount: 0.35 }], 3),
      s("shields", "방패 드론 전개", "아군 모두에게 보호막을 씌운다.", "allies", [{ kind: "shield", mult: 0.7 }], 3),
      s("titan", "고철 거신", "거대한 드론을 세워 3턴 동안 공격을 끌어오고 모두를 친다.", "enemies", [dmg(0.7), { kind: "taunt", turns: 3 }], 0, true),
    ],
  },
  fungus: {
    cls: "tech",
    position: "dealer",
    item: { name: "포자 주머니", desc: "공격력 +5%", atk: 0.05 },
    skills: [
      s("spore", "독 포자", "3턴 동안 독이 퍼진다.", "enemy", [dmg(0.4), { kind: "dot", turns: 3, mult: 0.55, label: "중독" }], 2),
      s("cloud", "포자 구름", "모두를 2턴 중독시키고 1턴 공격력을 20% 깎는다.", "enemies", [{ kind: "dot", turns: 2, mult: 0.35, label: "중독" }, { kind: "weaken", turns: 1, amount: 0.2 }], 3),
      s("bloom", "균사 번식", "모두를 치고 3턴 중독시킨다.", "enemies", [dmg(0.6), { kind: "dot", turns: 3, mult: 0.5, label: "중독" }], 0, true),
    ],
  },
};
/** 명부 밖 사람(직업 없음)의 직업: 게임 역할로 고른다 */
const ROLE_JOB: Record<Role, string> = { farmer: "hydro", engineer: "solder", scavenger: "scrap", guard: "bodyguard" };

export function kitOf(p: Pick<Person, "job" | "role">): Kit {
  const job = p.job && JOB_KITS[p.job] ? p.job : ROLE_JOB[p.role];
  const def = JOB_KITS[job];
  return { job, cls: def.cls, position: def.position, range: JOB_RANGE[job] ?? "mid", item: def.item, skills: [BASIC[def.cls] ?? BASIC.solo!, ...def.skills] };
}

// ---------- 상대(갱단원·수비대) ----------
/** 싸우는 방식(gangs.ts style)별 기술. 간부(행동대장·두목)는 기세가 차면 특수 기술을 쓴다 */
const STYLE_KITS: Record<string, { position: Position; skills: Skill[] }> = {
  근접: {
    position: "dealer",
    skills: [
      s("slash", "베기", "칼로 벤다.", "enemy", [dmg(1)], 0),
      s("frenzy", "난도질", "두 번 벤다.", "enemy", [dmg(0.6, { hits: 2 })], 2),
    ],
  },
  원거리: {
    position: "dealer",
    skills: [
      s("shot", "사격", "총을 쏜다.", "enemy", [dmg(1)], 0),
      s("aimed", "조준 사격", "치명타 확률이 25% 높은 한 발.", "enemy", [dmg(1.35, { crit: 0.25 })], 3),
    ],
  },
  방어: {
    position: "tank",
    skills: [
      s("smash", "내려치기", "방패로 내려친다.", "enemy", [dmg(0.85)], 0),
      s("raise", "방패 세우기", "2턴 동안 공격을 끌어오고 단단해진다.", "self", [{ kind: "taunt", turns: 2 }, { kind: "guard", turns: 2, amount: 0.3 }], 3),
    ],
  },
  투척: {
    position: "dealer",
    skills: [
      s("throw", "던지기", "잡히는 대로 던진다.", "enemy", [dmg(0.95)], 0),
      s("molotov", "화염병", "모두에게 불을 붙인다.", "enemies", [dmg(0.45), { kind: "dot", turns: 2, mult: 0.3, label: "화상" }], 3),
    ],
  },
  정찰: {
    position: "dealer",
    skills: [
      s("poke", "찌르기", "빈틈을 찌른다.", "enemy", [dmg(0.85)], 0),
      s("flare", "신호탄", "동료 모두 2턴 동안 공격력 +20%.", "allies", [{ kind: "buff", turns: 2, amount: 0.2 }], 3),
    ],
  },
  지휘: {
    position: "tank",
    skills: [
      s("blow", "강타", "묵직하게 친다.", "enemy", [dmg(1.1)], 0),
      s("command", "호령", "부하 모두 2턴 동안 공격력 +25%.", "allies", [{ kind: "buff", turns: 2, amount: 0.25 }], 3),
    ],
  },
};
/** 간부 특수 기술(화면에 DANGER로 뜬다) */
const SPECIALS: Record<string, Skill> = {
  지휘: s("broadcast", "확성기 폭주", "찢어지는 음파로 모두를 치고 30% 확률로 기절시킨다.", "enemies", [dmg(1.2), { kind: "stun", chance: 0.3 }], 0, true),
  근접: s("gale", "칼바람", "모두를 베어 넘긴다.", "enemies", [dmg(1.15)], 0, true),
  방어: s("ram", "철벽 돌진", "한 명에게 돌진해 크게 치고 반드시 기절시킨다.", "enemy", [dmg(2.1), { kind: "stun", chance: 1 }], 0, true),
  원거리: s("volley", "일제 사격", "모두에게 총알을 퍼붓는다.", "enemies", [dmg(1.1)], 0, true),
  투척: s("firestorm", "불바다", "모두를 태운다.", "enemies", [dmg(0.8), { kind: "dot", turns: 3, mult: 0.35, label: "화상" }], 0, true),
  정찰: s("trap", "덫 작동", "모두를 치고 40% 확률로 기절시킨다.", "enemies", [dmg(0.8), { kind: "stun", chance: 0.4 }], 0, true),
};
export function enemyKit(style: string, leader: boolean): { position: Position; range: Range; skills: Skill[] } {
  const k = STYLE_KITS[style] ?? STYLE_KITS["근접"];
  const special = SPECIALS[style] ?? SPECIALS["근접"];
  return { position: k.position, range: STYLE_RANGE[style] ?? "melee", skills: leader ? [...k.skills, special] : k.skills };
}
export const ALL_JOB_KITS = JOB_KITS;
