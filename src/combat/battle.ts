// 턴제 전투 규칙(화면과 따로). 한 판은 BattleState 하나이고, step()이 한 사람의 차례를 처리하며
// 화면이 연출할 사건(BattleEvent) 목록을 돌려준다. 우리 편 차례에는 멈춰서 기술·대상을 기다린다(auto면 알아서 고른다).
// 함수들은 넘겨받은 상태를 직접 바꾼다. 화면은 structuredClone한 사본으로 부른다.
// 결과(우리 편 남은 체력·쓰러짐)는 engine의 secure 명령에 넘겨 부상·확보를 처리한다.
import type { GangRank } from "../gangs";
import type { BattleOutcome, Person } from "../model";
import { CLASS_INFO, enemyKit, kitOf, RANGE_RANKS, type CombatClass, type Effect, type Item, type Position, type Range, type Skill } from "./kit";

/**
 * 수치 균형(전투력 → 체력·공격력). 양쪽 다 자동으로 싸웠을 때 승률이 예전 주사위 판정과 비슷하게 맞췄다
 * (전투력 비율 0.6·0.8·1·1.25·1.5·2배 → 약 11·27·49·66·75·92%, 주사위는 19·37·51·64·77·90%). tests/combat.test.ts
 */
export const BAL = {
  hpBase: 0,
  hpPer: 10,
  atkBase: 0,
  atkPer: 3,
  critBase: 0.08,
  critMult: 1.6,
  /** 피해 흔들림(±) */
  spread: 0.2,
  maxRounds: 12,
  /** 전투력이 체력·공격력에 들어가는 지수(둘이 곱해져 힘이 되므로 0.5쯤이면 전투력에 비례한다) */
  exp: 0.45,
};
const POS: Record<Position, { hp: number; atk: number; def: number; speed: number }> = {
  tank: { hp: 1.5, atk: 0.75, def: 0.2, speed: 8 },
  healer: { hp: 1, atk: 0.7, def: 0.05, speed: 10 },
  dealer: { hp: 0.9, atk: 1.2, def: 0.05, speed: 12 },
};
const RANK_HP: Record<string, number> = { boss: 1.6, lieutenant: 1.3, grunt: 1, guard: 1 };
/** 상대 근접 딜러의 공격력 배율: 대열 규칙으로 앞 두 자리만 닿아 약해진 만큼 세게(자동 승률을 예전 판정에 맞춤) */
const ENEMY_MELEE_ATK = 1.25;

export type Side = "ally" | "enemy";
interface Timed {
  turns: number;
  amount: number;
}
export interface Status {
  taunt: number;
  guard: Timed[];
  buff: Timed[];
  weaken: Timed[];
  expose: Timed[];
  dot: (Timed & { label: string })[];
  regen: Timed[];
  stunned: boolean;
}
export interface Unit {
  key: string;
  side: Side;
  name: string;
  /** 직업·계급 같은 한 줄 */
  title: string;
  /** 우리 편: 주민 아이디 */
  personId?: string;
  /** 상대: 갱단·조직원(초상화) */
  gang?: string;
  memberId?: string;
  rank?: GangRank | "guard";
  cls?: CombatClass;
  position: Position;
  /** 기본 거리(대열 규칙: 쓸 수 있는 자리·닿는 자리) */
  range: Range;
  /** 대열 순서(작을수록 앞). 지금 자리는 살아 있는 같은 편 사이의 순번(rankOf) — 쓰러지면 뒤가 앞으로 당겨진다 */
  slot: number;
  item?: Item;
  skills: Skill[];
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  /** 회복·보호막의 기준(포지션 배율을 빼고 아이템·계열 배율을 넣은 값) */
  care: number;
  def: number;
  crit: number;
  speed: number;
  stunBonus: number;
  cd: Record<string, number>;
  status: Status;
}
export interface BattleState {
  seed: number;
  round: number;
  maxRounds: number;
  units: Unit[];
  /** 이번 라운드에 아직 차례가 남은 사람(앞에서부터) */
  order: string[];
  gauge: Record<Side, number>;
  /** 기술을 기다리는 우리 편(없으면 null) */
  waiting: string | null;
  over: null | "won" | "lost" | "fled";
}
export type BattleEvent =
  | { t: "round"; n: number }
  | { t: "turn"; unit: string }
  | { t: "skip"; unit: string }
  /** 자리 바꾸기: unit이 with와 자리를 맞바꿨다(dir -1 앞으로, 1 뒤로) */
  | { t: "move"; unit: string; with: string; dir: -1 | 1 }
  /** 쓸 기술이 없어 차례를 넘김 */
  | { t: "pass"; unit: string }
  | { t: "tick"; unit: string; amount: number; label: string; heal: boolean }
  | { t: "act"; unit: string; skill: string; name: string; ultimate: boolean; targets: string[] }
  | { t: "hit"; from: string; target: string; amount: number; crit: boolean; absorbed: number }
  | { t: "heal"; from: string; target: string; amount: number }
  | { t: "shield"; target: string; amount: number }
  | { t: "status"; target: string; label: string; good: boolean }
  | { t: "stun"; target: string }
  | { t: "ko"; unit: string }
  | { t: "end"; result: "won" | "lost" | "fled" };

export interface AllyInput {
  person: Person;
  /** 화면 표시 전투력(engine.personPower: 장비·방위 칸 배율 포함) */
  power: number;
  /** 직업 이름(없으면 계열 이름) */
  jobName?: string | null;
}
export interface EnemyInput {
  name: string;
  title: string;
  style: string;
  rank: GangRank | "guard";
  power: number;
  gang?: string;
  memberId?: string;
}

function rand(s: BattleState) {
  s.seed = (s.seed + 0x6d2b79f5) >>> 0;
  let t = s.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const fresh = (): Status => ({ taunt: 0, guard: [], buff: [], weaken: [], expose: [], dot: [], regen: [], stunned: false });
const sum = (list: Timed[]) => list.reduce((n, x) => n + x.amount, 0);

function makeAlly(a: AllyInput, i: number): Unit {
  const kit = kitOf(a.person),
    pos = POS[kit.position],
    item = kit.item,
    raw = BAL.atkBase + Math.pow(Math.max(1, a.power), BAL.exp) * BAL.atkPer,
    maxHp = Math.round((BAL.hpBase + Math.pow(Math.max(1, a.power), BAL.exp) * BAL.hpPer) * pos.hp * (1 + (item.hp ?? 0)));
  return {
    key: `a${i}`,
    side: "ally",
    name: a.person.name,
    title: a.jobName ?? CLASS_INFO[kit.cls].name,
    personId: a.person.id,
    cls: kit.cls,
    position: kit.position,
    range: kit.range,
    slot: i,
    item,
    skills: kit.skills,
    maxHp,
    hp: maxHp,
    shield: 0,
    atk: raw * pos.atk * (1 + (item.atk ?? 0)),
    care: raw * (1 + (item.heal ?? 0)) * (kit.cls === "tech" ? 1.25 : 1),
    def: pos.def + (item.def ?? 0),
    crit: BAL.critBase + (kit.cls === "solo" ? 0.1 : 0) + (item.crit ?? 0),
    speed: pos.speed + (item.speed ?? 0),
    stunBonus: item.stun ?? 0,
    cd: {},
    status: fresh(),
  };
}
function makeEnemy(e: EnemyInput, i: number): Unit {
  const leader = e.rank === "boss" || e.rank === "lieutenant",
    kit = enemyKit(e.style, leader),
    pos = POS[kit.position],
    raw = BAL.atkBase + Math.pow(Math.max(1, e.power), BAL.exp) * BAL.atkPer,
    maxHp = Math.round((BAL.hpBase + Math.pow(Math.max(1, e.power), BAL.exp) * BAL.hpPer) * pos.hp * RANK_HP[e.rank]);
  return {
    key: `e${i}`,
    side: "enemy",
    name: e.name,
    title: e.title,
    gang: e.gang,
    memberId: e.memberId,
    rank: e.rank,
    position: kit.position,
    range: kit.range,
    slot: i,
    skills: kit.skills,
    maxHp,
    hp: maxHp,
    shield: 0,
    atk: raw * pos.atk * (kit.range === "melee" && kit.position === "dealer" ? ENEMY_MELEE_ATK : 1),
    care: raw,
    def: pos.def,
    crit: BAL.critBase,
    speed: pos.speed,
    stunBonus: 0,
    cd: {},
    status: fresh(),
  };
}

/** 처음 대열: 탱커와 근접이 앞, 원거리·힐러가 뒤(같으면 들어온 순서) */
const RANGE_ORDER: Record<Range, number> = { melee: 0, mid: 1, ranged: 2 };
const lineUp = (u: Unit) => RANGE_ORDER[u.range] + (u.position === "tank" ? -0.5 : u.position === "healer" ? 0.6 : 0);
function arrange(list: Unit[]) {
  [...list].sort((a, b) => lineUp(a) - lineUp(b) || a.slot - b.slot).forEach((u, i) => (u.slot = i + 1));
  return list;
}

export function createBattle(allies: AllyInput[], enemies: EnemyInput[], seed: number): BattleState {
  return {
    seed: seed >>> 0,
    round: 0,
    maxRounds: BAL.maxRounds,
    units: [...arrange(allies.map(makeAlly)), ...arrange(enemies.map(makeEnemy))],
    order: [],
    gauge: { ally: 0, enemy: 0 },
    waiting: null,
    over: null,
  };
}

export const unitOf = (s: BattleState, key: string) => s.units.find((u) => u.key === key)!;
export const alive = (s: BattleState, side: Side) => s.units.filter((u) => u.side === side && u.hp > 0);
const other = (side: Side): Side => (side === "ally" ? "enemy" : "ally");
const hasUltimate = (s: BattleState, side: Side) => alive(s, side).some((u) => u.skills.some((k) => k.ultimate));

/** 살아 있는 같은 편을 대열 순서로 */
export const lineOf = (s: BattleState, side: Side) => alive(s, side).sort((a, b) => a.slot - b.slot);
/** 지금 자리(1이 맨 앞). 쓰러진 사람은 0 */
export function rankOf(s: BattleState, u: Unit) {
  return u.hp > 0 ? lineOf(s, u.side).indexOf(u) + 1 : 0;
}
const offensive = (k: Skill) => k.target === "enemy" || k.target === "enemies";
/** 기술이 쓸 수 있는 자리·닿는 상대 자리(아군·자신 기술과 필살기는 어디서나, 필살기 광역은 모두에게) */
export function skillRanks(u: Unit, k: Skill): { use: number[]; reach: number[] } {
  if (!offensive(k)) return { use: [1, 2, 3, 4], reach: [] };
  const r = RANGE_RANKS[k.range ?? u.range];
  if (k.ultimate) return { use: [1, 2, 3, 4], reach: k.target === "enemies" ? [1, 2, 3, 4] : r.reach };
  // 기본기는 한 칸 뒤에서도 쓴다(근접 1~3, 그 밖은 어디서나) — 뒷줄 근접도 손 놓고 있지 않게
  if (u.skills[0] === k) return { use: (k.range ?? u.range) === "melee" ? [1, 2, 3] : [1, 2, 3, 4], reach: r.reach };
  return r;
}
/** 지금 자리에서 이 기술을 쓸 수 있나(재사용 대기·기세는 따로) */
export function inPosition(s: BattleState, u: Unit, k: Skill) {
  return skillRanks(u, k).use.includes(rankOf(s, u));
}
/** 지금 쓸 수 있는 기술(재사용 대기·기세·자리·닿는 대상) */
export function usable(s: BattleState, u: Unit): Skill[] {
  return u.skills.filter((k) => !(u.cd[k.id] > 0) && (!k.ultimate || s.gauge[u.side] >= 100) && inPosition(s, u, k) && targetsFor(s, u, k).length > 0);
}
/** 이 기술로 고를 수 있는 대상. 상대는 닿는 자리에 있는 사람만, 그중 도발 중인 사람이 있으면 그 사람만 */
export function targetsFor(s: BattleState, u: Unit, k: Skill): Unit[] {
  if (k.target === "self") return [u];
  if (k.target === "ally" || k.target === "allies") return alive(s, u.side);
  const reach = skillRanks(u, k).reach;
  const foes = lineOf(s, other(u.side)).filter((_, i) => reach.includes(i + 1));
  if (k.target === "enemy") {
    const taunting = foes.filter((f) => f.status.taunt > 0);
    if (taunting.length) return taunting;
  }
  return foes;
}
/** 자리 바꾸기로 갈 수 있는 쪽(-1 앞으로, 1 뒤로) */
export function moves(s: BattleState, u: Unit): (-1 | 1)[] {
  const r = rankOf(s, u),
    n = lineOf(s, u.side).length;
  return [...(r > 1 ? [-1 as const] : []), ...(r > 0 && r < n ? [1 as const] : [])];
}
function doMove(s: BattleState, u: Unit, dir: -1 | 1, ev: BattleEvent[]) {
  const line = lineOf(s, u.side),
    i = line.indexOf(u),
    o = line[i + dir];
  if (!o) return;
  [u.slot, o.slot] = [o.slot, u.slot];
  ev.push({ t: "move", unit: u.key, with: o.key, dir });
}

function gain(s: BattleState, side: Side, n: number, who?: Unit) {
  if (!hasUltimate(s, side)) return;
  s.gauge[side] = Math.min(100, s.gauge[side] + n * (who?.cls === "netrunner" ? 1.5 : 1));
}

function finishCheck(s: BattleState, ev: BattleEvent[]) {
  if (s.over) return true;
  if (!alive(s, "enemy").length) s.over = "won";
  else if (!alive(s, "ally").length) s.over = "lost";
  if (s.over) {
    s.waiting = null;
    ev.push({ t: "end", result: s.over });
    return true;
  }
  return false;
}

function damage(s: BattleState, from: Unit, to: Unit, e: Extract<Effect, { kind: "damage" }>, ev: BattleEvent[]) {
  const hits = e.hits ?? 1;
  for (let h = 0; h < hits && to.hp > 0; h++) {
    const crit = e.sure || rand(s) < from.crit + (e.crit ?? 0);
    const power = Math.max(0.2, 1 + sum(from.status.buff) - sum(from.status.weaken));
    const taken = Math.max(0.15, 1 - to.def - sum(to.status.guard)) * (1 + sum(to.status.expose));
    let amount = Math.max(1, Math.round(from.atk * e.mult * power * taken * (1 - BAL.spread + rand(s) * 2 * BAL.spread) * (crit ? BAL.critMult : 1)));
    const absorbed = Math.min(to.shield, amount);
    to.shield -= absorbed;
    amount -= absorbed;
    to.hp = Math.max(0, to.hp - amount);
    ev.push({ t: "hit", from: from.key, target: to.key, amount, crit, absorbed });
    gain(s, from.side, crit ? 10 : 6, from);
    gain(s, to.side, 3);
    if (to.hp <= 0) {
      ev.push({ t: "ko", unit: to.key });
      to.status = fresh();
      to.shield = 0;
      s.order = s.order.filter((k) => k !== to.key);
      gain(s, to.side, 10);
    }
  }
}

function apply(s: BattleState, from: Unit, to: Unit, e: Effect, ev: BattleEvent[]) {
  if (to.hp <= 0) return;
  switch (e.kind) {
    case "damage":
      return damage(s, from, to, e, ev);
    case "heal": {
      const amount = Math.min(to.maxHp - to.hp, Math.round(from.care * e.mult));
      to.hp += amount;
      ev.push({ t: "heal", from: from.key, target: to.key, amount });
      return;
    }
    case "shield": {
      const amount = Math.round(from.care * e.mult);
      to.shield += amount;
      ev.push({ t: "shield", target: to.key, amount });
      return;
    }
    case "taunt":
      to.status.taunt = Math.max(to.status.taunt, e.turns);
      ev.push({ t: "status", target: to.key, label: "도발", good: true });
      return;
    case "guard":
      to.status.guard.push({ turns: e.turns, amount: e.amount });
      ev.push({ t: "status", target: to.key, label: "방어↑", good: true });
      return;
    case "buff":
      to.status.buff.push({ turns: e.turns, amount: e.amount });
      ev.push({ t: "status", target: to.key, label: "공격↑", good: true });
      return;
    case "weaken":
      to.status.weaken.push({ turns: e.turns, amount: e.amount });
      ev.push({ t: "status", target: to.key, label: "공격↓", good: false });
      return;
    case "expose":
      to.status.expose.push({ turns: e.turns, amount: e.amount });
      ev.push({ t: "status", target: to.key, label: "약점", good: false });
      return;
    case "stun": {
      const chance = (e.chance + from.stunBonus) * (to.rank === "boss" ? 0.5 : 1);
      if (rand(s) < chance) {
        to.status.stunned = true;
        ev.push({ t: "stun", target: to.key });
      }
      return;
    }
    case "dot":
      to.status.dot.push({ turns: e.turns, amount: Math.max(1, Math.round(from.atk * e.mult)), label: e.label });
      ev.push({ t: "status", target: to.key, label: e.label, good: false });
      return;
    case "regen":
      to.status.regen.push({ turns: e.turns, amount: Math.max(1, Math.round(from.care * e.mult)) });
      ev.push({ t: "status", target: to.key, label: "재생", good: true });
      return;
    case "cleanse":
      to.status.weaken = [];
      to.status.expose = [];
      to.status.dot = [];
      to.status.stunned = false;
      ev.push({ t: "status", target: to.key, label: "정화", good: true });
      return;
  }
}

/** 기술 하나를 쓴다(대상 검사 포함). 단일 대상이면 target이 필요하다 */
function perform(s: BattleState, u: Unit, k: Skill, target: string | null, ev: BattleEvent[]) {
  const pool = targetsFor(s, u, k);
  const multi = k.target === "enemies" || k.target === "allies";
  const chosen = multi ? pool : [pool.find((t) => t.key === target) ?? pool[0]].filter(Boolean);
  if (k.ultimate) s.gauge[u.side] = 0;
  if (k.cooldown) u.cd[k.id] = k.cooldown + 1; // 내 차례가 시작될 때 1씩 준다
  ev.push({ t: "act", unit: u.key, skill: k.id, name: k.name, ultimate: !!k.ultimate, targets: chosen.map((c) => c.key) });
  // 효과 순서대로, 대상마다. 자기에게 거는 효과(도발 등)는 광역 공격이어도 쓴 사람에게
  for (const e of k.effects) {
    if (e.kind === "taunt") {
      apply(s, u, u, e, ev);
      continue;
    }
    for (const c of chosen) apply(s, u, c, e, ev);
  }
}

function tickDown(list: Timed[]) {
  for (const x of list) x.turns -= 1;
  return list.filter((x) => x.turns > 0);
}
function endTurn(u: Unit) {
  if (u.hp <= 0) return;
  u.status.taunt = Math.max(0, u.status.taunt - 1);
  u.status.guard = tickDown(u.status.guard);
  u.status.buff = tickDown(u.status.buff);
  u.status.weaken = tickDown(u.status.weaken);
  u.status.expose = tickDown(u.status.expose);
}

// ---------- 고르기(상대, 그리고 우리 편 자동) ----------
function score(s: BattleState, u: Unit, k: Skill): number {
  const foes = alive(s, other(u.side)),
    friends = alive(s, u.side),
    hurt = friends.filter((f) => f.hp / f.maxHp < 0.55),
    worst = Math.min(...friends.map((f) => f.hp / f.maxHp));
  let v = 0;
  for (const e of k.effects) {
    const n = k.target === "enemies" ? foes.length : k.target === "allies" ? friends.length : 1;
    if (e.kind === "damage") v += e.mult * (e.hits ?? 1) * n;
    else if (e.kind === "dot") v += e.mult * e.turns * 0.6 * n;
    else if (e.kind === "heal") v += worst < 0.55 ? e.mult * 1.6 * Math.max(1, k.target === "allies" ? hurt.length : 1) : 0;
    else if (e.kind === "regen") v += hurt.length ? e.mult * e.turns * 0.5 * friends.length : 0;
    else if (e.kind === "shield") v += worst < 0.8 ? e.mult * 0.6 * n : 0.1;
    else if (e.kind === "taunt") v += friends.some((f) => f !== u && f.status.taunt > 0) || u.status.taunt > 0 ? 0 : friends.length > 1 ? 1.4 : 0;
    else if (e.kind === "buff") v += friends.some((f) => f.status.buff.length) ? 0.1 : e.amount * 3 * n;
    else if (e.kind === "weaken") v += e.amount * 2 * n;
    else if (e.kind === "expose") v += e.amount * 1.5 * n;
    else if (e.kind === "stun") v += e.chance * 0.8 * n;
    else if (e.kind === "guard") v += k.target === "self" ? 0.2 : e.amount * n;
    else if (e.kind === "cleanse") v += friends.some((f) => f.status.dot.length || f.status.weaken.length) ? 0.5 : 0;
  }
  return k.ultimate ? v + 3 : v;
}
/** 기술과 대상을 고른다(상대 쪽 생각, 우리 편 '자동'도 같다) */
export function choose(s: BattleState, u: Unit): { skill: Skill; target: string | null } | { move: -1 | 1 } | { pass: true } {
  const options = usable(s, u);
  if (!options.length) {
    // 닿는 기술이 없으면: 근접은 앞으로, 원거리는 맨 앞에서 뒤로, 아니면 넘긴다
    const can = moves(s, u);
    if (u.range !== "ranged" && can.includes(-1)) return { move: -1 };
    if (u.range === "ranged" && can.includes(1)) return { move: 1 };
    return can.length ? { move: can[0] } : { pass: true };
  }
  let best = options[0],
    top = -1;
  for (const k of options) {
    const v = score(s, u, k) + rand(s) * 0.3;
    if (v > top) {
      top = v;
      best = k;
    }
  }
  const pool = targetsFor(s, u, best);
  let target: Unit | undefined;
  if (best.target === "ally") target = [...pool].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  else if (best.target === "enemy") {
    // 우리 편은 끝낼 수 있는(체력이 가장 적은) 상대를, 상대는 대개 약한 쪽을 노리되 가끔 아무나
    target =
      u.side === "ally" || rand(s) < 0.6
        ? [...pool].sort((a, b) => a.hp - b.hp)[0]
        : pool[Math.floor(rand(s) * pool.length)];
  }
  return { skill: best, target: target?.key ?? null };
}

// ---------- 한 차례 ----------
function beginRound(s: BattleState, ev: BattleEvent[]) {
  s.round += 1;
  ev.push({ t: "round", n: s.round });
  s.order = s.units
    .filter((u) => u.hp > 0)
    .map((u) => ({ u, v: u.speed + rand(s) * 4 }))
    .sort((a, b) => b.v - a.v)
    .map((x) => x.u.key);
}

type Choice = ReturnType<typeof choose>;
function act(s: BattleState, u: Unit, c: Choice, ev: BattleEvent[]) {
  if ("move" in c) doMove(s, u, c.move, ev);
  else if ("pass" in c) ev.push({ t: "pass", unit: u.key });
  else perform(s, u, c.skill, c.target, ev);
}

/** 우리 편이 고를 수 있는 특별한 선택: 자리 바꾸기(앞·뒤), 넘기기 */
export const MOVE_FRONT = "move:front",
  MOVE_BACK = "move:back",
  PASS = "pass";

/**
 * 한 사람의 차례를 처리한다. 우리 편이 기술을 고를 차례면 waiting을 두고 멈춘다(auto면 알아서 고른다).
 * waiting 중에 choice를 주면 그 기술을 쓴다.
 */
export function step(s: BattleState, opts: { auto?: boolean; choice?: { skill: string; target: string | null } } = {}): BattleEvent[] {
  const ev: BattleEvent[] = [];
  if (s.over) return ev;
  if (s.waiting) {
    const u = unitOf(s, s.waiting);
    const id = opts.choice?.skill;
    const pick = id ? usable(s, u).find((k) => k.id === id) : undefined;
    const dir = id === MOVE_FRONT ? -1 : id === MOVE_BACK ? 1 : 0;
    const c: Choice | null = pick
      ? { skill: pick, target: opts.choice!.target }
      : dir && moves(s, u).includes(dir as -1 | 1)
        ? { move: dir as -1 | 1 }
        : id === PASS
          ? { pass: true }
          : opts.auto
            ? choose(s, u)
            : null;
    if (!c) return ev;
    s.waiting = null;
    act(s, u, c, ev);
    endTurn(u);
    finishCheck(s, ev);
    return ev;
  }
  if (!s.order.length) {
    if (s.round >= s.maxRounds) {
      // 정해진 라운드 안에 몰아내지 못하면 지키는 쪽이 버틴 것
      s.over = "lost";
      ev.push({ t: "end", result: "lost" });
      return ev;
    }
    beginRound(s, ev);
  }
  const key = s.order.shift()!;
  const u = unitOf(s, key);
  if (u.hp <= 0) return ev;
  ev.push({ t: "turn", unit: key });
  for (const id of Object.keys(u.cd)) if (u.cd[id] > 0) u.cd[id] -= 1;
  // 지속 피해·회복
  for (const d of u.status.dot) {
    const amount = Math.min(u.hp, d.amount);
    u.hp -= amount;
    ev.push({ t: "tick", unit: key, amount, label: d.label, heal: false });
  }
  for (const r of u.status.regen) {
    const amount = Math.min(u.maxHp - u.hp, r.amount);
    u.hp += amount;
    ev.push({ t: "tick", unit: key, amount, label: "재생", heal: true });
  }
  u.status.dot = u.status.dot.map((d) => ({ ...d, turns: d.turns - 1 })).filter((d) => d.turns > 0);
  u.status.regen = tickDown(u.status.regen);
  if (u.hp <= 0) {
    ev.push({ t: "ko", unit: key });
    gain(s, u.side, 10);
    finishCheck(s, ev);
    return ev;
  }
  if (u.status.stunned) {
    u.status.stunned = false;
    ev.push({ t: "skip", unit: key });
    endTurn(u);
    return ev;
  }
  if (u.side === "ally" && !opts.auto) {
    s.waiting = key;
    return ev;
  }
  act(s, u, choose(s, u), ev);
  endTurn(u);
  finishCheck(s, ev);
  return ev;
}

/** 물러나기: 지는 것으로 끝낸다 */
export function flee(s: BattleState): BattleEvent[] {
  if (s.over) return [];
  s.over = "fled";
  s.waiting = null;
  return [{ t: "end", result: "fled" }];
}

/** 남은 판을 자동으로 끝까지(건너뛰기·예상 승률) */
export function runToEnd(s: BattleState, limit = 2000) {
  for (let i = 0; i < limit && !s.over; i++) step(s, { auto: true });
  if (!s.over) {
    s.over = "lost";
  }
  return s.over;
}

/** 양쪽 모두 자동으로 n번 싸웠을 때 이긴 비율(비교 창의 예상 승률) */
export function estimateWin(allies: AllyInput[], enemies: EnemyInput[], seed: number, n = 120) {
  if (!allies.length) return 0;
  let won = 0;
  for (let i = 0; i < n; i++) {
    const s = createBattle(allies, enemies, (seed + i * 7919) >>> 0);
    if (runToEnd(s) === "won") won++;
  }
  return won / n;
}

/** engine에 넘길 결과(model.BattleOutcome): 우리 편 남은 체력 비율(0이면 쓰러짐) */
export function outcomeOf(s: BattleState): BattleOutcome {
  return {
    won: s.over === "won",
    rounds: s.round,
    units: s.units
      .filter((u) => u.side === "ally" && u.personId)
      .map((u) => ({ id: u.personId!, hp: Math.round((u.hp / u.maxHp) * 100) / 100 })),
  };
}
