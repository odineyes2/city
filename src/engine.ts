import {
  FACILITIES,
  FACILITY_STAGES,
  facilityName,
  roomName,
  newGame,
  ROLE_NAMES,
  VISITOR_NAMES,
  VISITOR_STORIES,
} from "./data";
import {
  combatFactor,
  giftBonus,
  injuryFactor,
  moraleBonus,
  personFrom,
  rollTraits,
} from "./origins";
import type {
  Building,
  Command,
  Facility,
  Role,
  Visitor,
  GameState,
  Person,
  Result,
  Stock,
} from "./model";

import {
  TIME,
  ECONOMY,
  GROWTH,
  LIFE,
  ROOMS,
  WORK,
  ACTIONS,
  WORK_NAMES,
  VISIT,
  CONSTRUCTION,
  LIBERATION,
  ANDROID,
} from "./config";
import { siteById } from "./sites";
import { josa } from "./korean";
import { GANGS, gangMember, lieutenantThreshold, memberLabel, type GangMember } from "./gangs";
import type { GangState } from "./model";
import { jobName, pickRoster } from "./roster";
import type { AllyInput, EnemyInput } from "./combat/battle";
import { homeComfort } from "./adjacency";
import { blankReign, DEATH_NAMES, needHarm, tally } from "./reign";
import { needChange, needDamage } from "./needs";
import type { DeathCause } from "./model";
import { resolveIncident, tickIncidents } from "./incidents";
import { addMastery, CHEMISTRY, MASTERY_NAMES } from "./residents";
import { ALCOHOL, answerRequest, tickRequests } from "./requests";
import {
  awayIds,
  hasNote,
  EXPEDITION,
  LEVELS,
  returnExpeditions,
  roomLevel,
  upgradeBlocker,
  upgradeQuote,
} from "./progression";
import {
  addConstruction,
  canDig,
  constructionGain,
  constructionLevel,
  DIG_MIN_LEVEL,
  expandRequirement,
  hasForeman,
  startingConstruction,
} from "./construction";
import {
  adjacent,
  bestOldFacility,
  needsRepair,
  complexMain,
  complexMaxLevel,
  complexMembers,
  emptyRoom,
  expandQuote,
  atMaxLevel,
  nextExpandLevel,
  fillRooms,
  buildingDisplayName,
  mergeQuote,
  pendingAnnex,
  restoreQuote,
  roomQuote,
  homeCapacity,
  roomIs,
  roomSlots,
  storageCapacity,
  syncFacility,
} from "./buildings";
import { economy, workerEfficiency } from "./economy";
import {
  crewFactor,
  crewPeople,
  findJob,
  formatDuration,
  jobSpeed,
  listJobs,
  needsSettle,
  settleJobs,
  type JobRef,
} from "./jobs";
export { economy } from "./economy";
export const HOUR_MS = TIME.onlineHourMs;
export const OFFLINE_LIMIT = TIME.offlineLimit;
export const living = (s: GameState) => s.people.filter((p) => p.alive);
export const owned = (s: GameState) =>
  s.buildings.filter((b) => b.owner === "player");
export const operating = (s: GameState) =>
  owned(s).filter((b) => b.status === "operating");
export const stability = (s: GameState) =>
  Math.round(
    living(s).reduce((n, p) => n + p.morale, 0) / Math.max(1, living(s).length),
  );
/** 확보 블록은 수리·병합 여부와 관계없이 한 번씩 센다. 시작 쉘터는 기본 정원에 포함된다. */
export const territoryHousing = (s: GameState) =>
  s.buildings.filter((b) => b.id !== 0 && b.owner === "player").length * ECONOMY.housingPerSecuredBlock;
/** 수용 인원: 쉘터 기본 + 확보 블록 + 운영 중인 주거 칸. 사람 수라 내림한 정수. */
export const capacity = (s: GameState) =>
  Math.floor(
    ECONOMY.housing + territoryHousing(s) +
    operating(s).reduce(
      (n, b) =>
        n +
        b.rooms
          .filter((r) => r.facility === "housing" && !r.build)
          // 주거 칸은 단계마다 수용 +1
          .reduce((k, r) => k + ROOMS.housing + b.effects.housing / ROOMS.base + (roomLevel(r) - 1) * LEVELS.housing, 0),
      0,
    ),
  );
export const storage = storageCapacity;
export const reachable = (s: GameState, b: Building) =>
  owned(s).some((a) => adjacent(a, b));
const clone = (s: GameState): GameState => structuredClone(s);
function log(
  s: GameState,
  text: string,
  category: GameState["logs"][number]["category"] = "system",
  important = false,
) {
  s.logs.unshift({ id: s.nextLog++, hour: s.hour, category, text, important });
  s.logs = s.logs.slice(0, 100);
}
/** 새 방문자: 아직 없는 이름 중에서 시드로 고르고, 역할·숙련·사연을 정한다 */
function makeVisitor(s: GameState): Visitor {
  // 명부에서 이번 판에 아직 나오지 않은 사람(주민·기다리는 방문자와 겹치지 않게)
  const entry = pickRoster(
    { ids: [...s.people.map((p) => p.id), ...s.visitors.map((v) => v.id)], names: [...s.people, ...s.visitors].map((p) => p.name) },
    () => random(s),
  );
  if (entry)
    return {
      id: entry.id,
      name: entry.name,
      gender: entry.gender,
      role: entry.role,
      skill: entry.skill,
      background: entry.background,
      construction: startingConstruction(entry.role, entry.background === "engineer"),
      story: entry.story,
      trait: entry.trait,
      arrived: s.hour,
      leaves: s.hour + VISIT.stay,
      look: { ...entry.look },
      job: entry.job,
      nation: entry.nation,
      ...(entry.android ? { android: true } : {}),
    };
  const used = new Set(s.people.map((p) => p.name)),
    pool = VISITOR_NAMES.filter(
      ([n]) => !used.has(n) && !s.visitors.some((v) => v.name === n),
    ),
    pick = pool.length ? pool[Math.floor(random(s) * pool.length)] : null,
    // 역할·특성·배경·숙련은 부하·지도자와 같은 규칙으로 뽑는다
    rolled = rollTraits(() => random(s)),
    role = rolled.role,
    stories = VISITOR_STORIES[role];
  let id = `v${s.hour}`,
    n = 1;
  while (s.people.some((p) => p.id === id) || s.visitors.some((x) => x.id === id))
    id = `v${s.hour}-${n++}`;
  const arrivals = s.people.filter((p) => !/^p\d+$/.test(p.id)).length;
  return {
    id,
    name: pick?.[0] ?? `떠돌이 ${arrivals + 1}`,
    gender: pick?.[1] ?? (arrivals % 2 ? "male" : "female"),
    role,
    skill: rolled.skill,
    background: rolled.background,
    // 시공 숙련도 같은 규칙(기술자 0.5, 기술자 집안 +1)
    construction: startingConstruction(role, rolled.background === "engineer"),
    story: stories[Math.floor(random(s) * stories.length)],
    trait: rolled.trait,
    arrived: s.hour,
    leaves: s.hour + VISIT.stay,
  };
}
/** 원래 주민의 하루: 신뢰 변화, 신뢰가 차면 한 명이 합류를 청한다(방문자 대기열을 같이 쓴다). */
function tickLocals(s: GameState, offline: boolean) {
  const shortage = s.resources.food <= 0 || s.resources.water <= 0,
    stable = stability(s) >= LIBERATION.stableAt;
  for (const b of s.buildings) {
    const l = b.locals;
    if (!l || l.count <= 0 || b.owner !== "player" || b.id === 0) continue;
    if (b.status !== "operating" && b.status !== "restoring") continue;
    l.trust = Math.min(
      100,
      Math.max(
        0,
        l.trust +
          LIBERATION.trustDaily +
          (stable ? LIBERATION.stableBonus : 0) +
          (needsRepair(b) || b.status === "restoring" ? 0 : LIBERATION.repairedBonus) -
          (shortage ? LIBERATION.shortagePenalty : 0),
      ),
    );
    if (
      offline ||
      l.trust < LIBERATION.joinAt ||
      s.visitors.length >= VISIT.maxQueue ||
      s.visitors.some((v) => v.from === b.id) ||
      living(s).length >= capacity(s)
    )
      continue;
    const v = makeVisitor(s);
    v.from = b.id;
    v.story = `${b.name}에서 갱단 밑에 살아왔다. ${v.story}`;
    v.leaves = s.hour + LIBERATION.stay;
    s.visitors.push(v);
    log(s, `${b.name}의 원래 주민 ${v.name}이(가) 공동체에 합류하고 싶어 합니다.`, "system", true);
  }
}
function random(s: GameState) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
  return s.seed / 4294967296;
}
/** 정복 전투에 나갈 수 있는 사람(외출 중·크게 다친 사람 제외), 강한 순서 */
export function combatants(s: GameState): Person[] {
  const away = awayIds(s);
  return living(s)
    .filter(
      (p) =>
        !away.has(p.id) &&
        p.health >= 40 &&
        p.injury < 50 &&
        (p.id !== s.leader || s.expeditionLeader),
    )
    .sort((a, b) => personPower(s, b) - personPower(s, a));
}
/** 기본 탐사대: 강한 순서로 탐사대 인원(최대 5명)만큼 */
export function party(s: GameState): Person[] {
  return combatants(s).slice(0, Math.min(ACTIONS.maxTeam, s.partySize));
}
/** 장비·방위 칸이 모두에게 곱해 주는 배율 */
function teamMultiplier(s: GameState) {
  const flow = economy(s);
  // 방위 칸 하나(경비 1명)가 이전 방위 초소의 절반 몫을 한다.
  const bonus =
    1 +
    Object.values(flow.facilities)
      .flatMap((f) => f.rooms)
      .filter((r) => r.facility === "barracks" && r.worker)
      .reduce(
        (n, r) =>
          n +
          (ECONOMY.facilityProduction.barracks * r.efficiency) /
            ECONOMY.facilityWorkers,
        0,
      );
  return (1 + (s.equipment - 1) * 0.3) * bonus;
}
const personBase = (p: Person) =>
  (p.role === "guard" ? 15 : 9) *
  p.skill *
  combatFactor(p) *
  (0.5 + p.morale / 200) *
  (p.health / 100);
/** 한 사람의 전투력(장비·방위 칸 배율 포함, 화면 표시용) */
export function personPower(s: GameState, p: Person) {
  return Math.round(personBase(p) * teamMultiplier(s));
}
/** 내보낼 사람 아이디 → 실제 전투원(나갈 수 없는 사람·중복은 빼고 최대 5명). 비었거나 없으면 기본 탐사대 */
export function pickTeam(s: GameState, ids?: string[]): Person[] {
  if (!ids) return party(s);
  const ok = combatants(s);
  return [...new Set(ids)]
    .map((id) => ok.find((p) => p.id === id))
    .filter((p): p is Person => !!p)
    .slice(0, ACTIONS.maxTeam);
}
export function combatPower(s: GameState, team: Person[] = party(s)) {
  return Math.round(team.reduce((n, p) => n + personBase(p), 0) * teamMultiplier(s));
}
export const defense = (b: Building) =>
  Math.round((b.danger + (b.owner ? 12 : 0)) * b.terrain);
/** TRPG식 d20 한 번(1~20) */
const d20 = (s: GameState) => 1 + Math.floor(random(s) * 20);
/**
 * 맞굴림: 우리 d20 + 보정 > 상대 d20 이면 성공(같으면 지키는 쪽 승).
 * 우리 눈 20은 언제나 대성공, 1은 언제나 대실패.
 */
export function opposedChance(mod: number) {
  let win = 0;
  for (let d = 1; d <= 20; d++)
    for (let e = 1; e <= 20; e++) if (d === 20 || (d !== 1 && d + mod > e)) win++;
  return win / 400;
}
/** 전투력 비율 → 보정치(2배면 +10, 절반이면 -10) */
export const battleMod = (ours: number, theirs: number) =>
  ours <= 0 ? -19 : theirs <= 0 ? 19 : Math.max(-19, Math.min(19, Math.round(10 * Math.log2(ours / theirs))));
/** 협상력 차이 → 보정치 */
export const negotiationMod = (ours: number, theirs: number) =>
  Math.max(-19, Math.min(19, ours - theirs + 5));
function rollOpposed(s: GameState, mod: number) {
  const die = d20(s),
    enemyDie = d20(s);
  return { die, enemyDie, won: die === 20 || (die !== 1 && die + mod > enemyDie) };
}
/** 갱단 건물에 선 상대 한 명(갱단원은 건물 방어력에 맞춘 전투력) */
export interface EnemyUnit {
  gang: string;
  member: GangMember;
  power: number;
}
/** 이 건물을 쥔 갱단(우리 것이 되었거나 세력 건물이면 없음) */
export function gangAt(s: GameState, b: Building): GangState | null {
  if (b.owner) return null;
  return s.gangs?.find((g) => g.territory.includes(b.id)) ?? null;
}
/** 이 건물에 있는 행동대장·두목 */
export function gangLeadersAt(s: GameState, b: Building): GangMember[] {
  const g = gangAt(s, b);
  if (!g) return [];
  const out = g.lieutenants
    .filter((l) => l.status === "active" && l.building === b.id)
    .map((l) => gangMember(g.id, l.id))
    .filter((m): m is GangMember => !!m);
  if (b.id === g.hq && g.boss === "active") {
    const boss = GANGS[g.id]?.members.find((m) => m.rank === "boss");
    if (boss) out.push(boss);
  }
  return out;
}
/** 갱단원 몫의 방어력: 다른 곳에서 지휘하는 행동대장 한 명마다 +10%, 두목이 무너지면 절반 */
function gangBase(s: GameState, g: GangState, b: Building) {
  const elsewhere = g.lieutenants.filter((l) => l.status === "active" && l.building !== b.id).length;
  const fallen = g.boss === "defeated" || g.boss === "surrendered";
  return Math.max(1, Math.round(defense(b) * (1 + 0.1 * elsewhere) * (fallen ? 0.5 : 1)));
}
/** 갱단 건물을 지키는 사람들(행동대장·두목 + 방어력에 맞춘 갱단원 1~5명) */
export function enemySquad(s: GameState, b: Building): EnemyUnit[] {
  const g = gangAt(s, b),
    def = g && GANGS[g.id];
  if (!g || !def) return [];
  const leaders = gangLeadersAt(s, b),
    grunts = def.members.filter((m) => m.rank === "grunt"),
    base = gangBase(s, g, b),
    room = ACTIONS.maxTeam - leaders.length,
    count = Math.max(1, Math.min(room, Math.round(base / 8))),
    picked = Array.from({ length: room > 0 ? count : 0 }, (_, i) => grunts[(b.id * 3 + i) % grunts.length]),
    raw = picked.reduce((n, m) => n + m.power, 0);
  let left = base;
  const units = picked.map((m, i) => {
    const power = i === picked.length - 1 ? Math.max(1, left) : Math.max(1, Math.round((m.power * base) / raw));
    left -= power;
    return { gang: g.id, member: m, power };
  });
  return [...leaders.map((m) => ({ gang: g.id, member: m, power: m.power })), ...units];
}
/** 갱단이 아닌 곳(세력 건물·갱단 정의가 없는 구역)을 지키는 수비대: 방어력에 맞춘 1~5명, 초상화 없음 */
const GUARD_STYLES = ["근접", "원거리", "방어", "근접", "투척"];
function guardSquad(s: GameState, b: Building): EnemyInput[] {
  const total = defense(b),
    count = Math.max(1, Math.min(ACTIONS.maxTeam, Math.round(total / 8))),
    faction = s.factions.find((f) => f.id === b.owner);
  return Array.from({ length: count }, (_, i) => ({
    name: faction ? `${faction.name} 수비대` : "갱단원",
    title: GUARD_STYLES[i] === "방어" ? "방패수" : GUARD_STYLES[i] === "원거리" ? "사수" : GUARD_STYLES[i] === "투척" ? "투척수" : "돌격수",
    style: GUARD_STYLES[i],
    rank: "guard" as const,
    power: Math.max(1, Math.round(total / count)),
  }));
}
/** 턴제 전투 양쪽: 우리 출전자(전투력 포함)와 상대(갱단 조직원 또는 수비대) */
export function battleSides(s: GameState, b: Building, teamIds?: string[]): { allies: AllyInput[]; enemies: EnemyInput[] } {
  const team = pickTeam(s, teamIds),
    squad = enemySquad(s, b);
  return {
    allies: team.map((p) => ({ person: p, power: personPower(s, p), jobName: jobName(p.job) })),
    enemies: squad.length
      ? squad.map((u) => ({
          name: u.member.alias ?? u.member.name,
          title: u.member.title,
          style: u.member.style,
          rank: u.member.rank,
          power: u.power,
          gang: u.gang,
          memberId: u.member.id,
        }))
      : guardSquad(s, b),
  };
}
/** 갱단 건물이면 정복·협상을 막는 이유(본거지 잠김) */
export function gangLock(s: GameState, b: Building): string | null {
  const g = gangAt(s, b);
  if (!g || b.id !== g.hq || g.boss !== "sealed") return null;
  return `${GANGS[g.id]?.name ?? "갱단"} 본거지: 행동대장을 모두 쓰러뜨리거나 투항시켜야 열립니다.`;
}
/** 판정 창에 보여 줄 비교표: 양쪽 수치, 보정치, 성공 확률 */
export interface CheckOdds {
  ours: { label: string; value: number }[];
  theirs: { label: string; value: number }[];
  oursTotal: number;
  theirsTotal: number;
  mod: number;
  chance: number;
  /** 정복 전투에 나가는 사람 */
  team: Person[];
  /** 갱단 건물이면 지키는 사람들 */
  squad: EnemyUnit[];
}
export function battleOdds(s: GameState, b: Building, teamIds?: string[]): CheckOdds {
  const team = pickTeam(s, teamIds),
    strength = combatPower(s, team),
    squad = enemySquad(s, b),
    enemy = squad.length ? squad.reduce((n, u) => n + u.power, 0) : defense(b),
    mod = battleMod(strength, enemy);
  return {
    ours: [
      { label: "전투원", value: team.length },
      { label: "경비 대원", value: team.filter((p) => p.role === "guard").length },
      { label: "장비 단계", value: s.equipment },
    ],
    theirs: squad.length
      ? [{ label: "조직원", value: squad.length }]
      : [
          { label: "위험도", value: b.danger },
          { label: "세력 수비", value: b.owner ? 12 : 0 },
        ],
    oursTotal: strength,
    theirsTotal: enemy,
    mod,
    chance: opposedChance(mod),
    team,
    squad,
  };
}
/**
 * 평화 협상: 무력 시위(기본 탐사대 전투력) 대 상대 방어력을 전투와 같은 비율로 견주고,
 * 협상 가산점·공동체 사정(안정도·상인 출신·관계·규모)을 더한다. 같은 건물이면 전투보다 15~20%p쯤 유리하다.
 * 행동대장·두목은 고집(resolve)만큼 어렵다. 대신 갱단 건물은 넘겨받은 뒤 갱단이 무너질 때까지 생산 일부를 바친다.
 */
export function negotiationOdds(s: GameState, b: Building): CheckOdds {
  const f = s.factions.find((f) => f.id === b.owner),
    squad = enemySquad(s, b),
    leaders = gangLeadersAt(s, b),
    threat = combatPower(s),
    enemy = squad.length ? squad.reduce((n, u) => n + u.power, 0) : defense(b),
    stable = Math.floor(stability(s) / 34),
    merchant = living(s).some((p) => p.background === "merchant") ? 2 : 0,
    // 전직 갱단원이 있으면 갱단의 말과 셈법을 안다
    exGang = gangAt(s, b) && living(s).some((p) => p.background === "gang") ? 2 : 0,
    relation = f ? Math.floor(Math.max(0, f.relation) / 20) : 0,
    size = living(s).length >= 6 ? 1 : 0,
    resolve = leaders.reduce((n, m) => n + (m.resolve ?? 0), 0);
  const mod = Math.max(
    -19,
    Math.min(
      19,
      battleMod(threat, enemy) +
        LIBERATION.negotiateBonus +
        stable +
        merchant +
        exGang +
        relation +
        size -
        Math.round(resolve / 2),
    ),
  );
  return {
    ours: [
      { label: "무력 시위", value: threat },
      { label: "안정도", value: stable },
      { label: "상인 출신", value: merchant },
      ...(exGang ? [{ label: "전직 갱단원", value: exGang }] : []),
      { label: f ? "관계" : "공동체 규모", value: f ? relation : size },
    ],
    theirs: [
      { label: "방어력", value: enemy },
      { label: f ? "세력 이해관계" : "간부의 고집", value: f ? 0 : resolve },
    ],
    oursTotal: threat,
    theirsTotal: enemy,
    mod,
    chance: opposedChance(mod),
    team: [],
    squad,
  };
}
/** 갱단 건물 하나가 우리 것이 된 뒤: 행동대장·두목 처리, 비율이 차면 행동대장 등장, 본거지 열기 */
function afterGangClaim(s: GameState, g: GangState, b: Building, battle: boolean) {
  const def = GANGS[g.id];
  if (!def) return;
  for (const l of g.lieutenants)
    if (l.status === "active" && l.building === b.id) {
      l.status = battle ? "defeated" : "surrendered";
      const m = gangMember(g.id, l.id);
      if (m)
        log(
          s,
          `${def.name} 행동대장 ${battle ? `${josa(memberLabel(m), "을", "를")} 쓰러뜨렸습니다` : `${josa(memberLabel(m), "이", "가")} 투항해 도시를 떠났습니다`}.`,
          "combat",
          true,
        );
    }
  if (b.id === g.hq && g.boss === "active") {
    g.boss = battle ? "defeated" : "surrendered";
    // 갱단이 무너지면 협상으로 넘겨받은 건물들의 상납도 끝난다
    const freed = s.buildings.filter((x) => x.tribute?.gang === g.id);
    for (const x of freed) delete x.tribute;
    if (freed.length)
      log(s, `${def.name}에 바치던 상납이 끝났습니다(${freed.map((x) => x.name).join(" · ")}).`, "diplomacy", true);
    const boss = def.members.find((m) => m.rank === "boss");
    log(
      s,
      `${josa(def.name, "이", "가")} 무너졌습니다. 두목 ${boss ? josa(memberLabel(boss), "이", "가") : ""} ${battle ? "쓰러지고" : "항복하고"} 남은 잔당은 흩어집니다.`,
      "combat",
      true,
    );
  }
  syncGangs(s);
}
const nearOurs = (s: GameState, b: Building) =>
  Math.min(
    ...s.buildings.filter((x) => x.owner === "player").map((x) => Math.abs(x.x - b.x) + Math.abs(x.y - b.y)),
  );
/** 되찾은 비율에 맞춰 행동대장을 등장시키고, 행동대장이 모두 끝나면 본거지를 연다 */
export function syncGangs(s: GameState) {
  for (const g of s.gangs ?? []) {
    const def = GANGS[g.id];
    if (!def || g.boss === "defeated" || g.boss === "surrendered") continue;
    const field = g.territory.filter((id) => id !== g.hq),
      taken = field.filter((id) => s.buildings[id]?.owner === "player").length;
    for (const l of g.lieutenants) {
      if (l.status !== "waiting" || taken < Math.ceil(field.length * lieutenantThreshold(s.mapId, g.id, l.id) - 1e-9))
        continue;
      const used = new Set(g.lieutenants.filter((x) => x.status === "active").map((x) => x.building));
      const spot =
        field
          .map((id) => s.buildings[id])
          .filter((x) => x && x.owner !== "player" && !used.has(x.id))
          .sort((a, b) => nearOurs(s, a) - nearOurs(s, b) || a.id - b.id)[0] ?? s.buildings[g.hq];
      l.status = "active";
      l.building = spot.id;
      if (spot.status === "unknown") spot.status = "discovered";
      const m = gangMember(g.id, l.id);
      if (m)
        log(
          s,
          `${def.name} 행동대장 ${josa(memberLabel(m), "이", "가")} ${spot.name}에 나타났습니다. 지휘하는 동안 다른 갱단 구역의 방어가 오릅니다.`,
          "combat",
          true,
        );
    }
    // 본거지에 물러나 있는 행동대장은 두목과 함께 싸운다
    if (
      g.boss === "sealed" &&
      g.lieutenants.every((l) => l.status === "defeated" || l.status === "surrendered" || (l.status === "active" && l.building === g.hq))
    ) {
      g.boss = "active";
      log(s, `${def.name} 본거지 ${s.buildings[g.hq]?.name ?? ""}의 문이 열렸습니다. 두목이 기다립니다.`, "combat", true);
    }
  }
}
export function titleRequirements(s: GameState) {
  return [
    { label: "운영 건물 4곳", current: operating(s).length, target: 4 },
    { label: "생존 주민 8명", current: living(s).length, target: 8 },
    { label: "안정도 60", current: stability(s), target: 60 },
  ];
}
export function requiredRelation(
  allegiance: boolean,
  tax: boolean,
  military: boolean,
) {
  return 65 - (allegiance ? 15 : 0) - (tax ? 10 : 0) - (military ? 10 : 0);
}

/** 체력이 0이 된 주민을 사망 처리한다. battle이 없으면 굶주림·갈증 중 몸을 해친 쪽을 원인으로 적는다. */
function deaths(s: GameState, battle?: { place: string }) {
  for (const p of living(s).filter((p) => p.health <= 0)) {
    const cause: DeathCause = battle ? "battle" : (needHarm(p) ?? "unknown");
    p.alive = false;
    p.assignment = null;
    p.task = "사망";
    p.death = { hour: s.hour, cause, ...(battle ? { place: battle.place } : {}) };
    tally(s, "lost");
    if (s.crisis?.person === p.id) s.crisis = null;
    log(s, `${p.name} 사망(${DEATH_NAMES[cause]}). 공동체가 동료를 잃었습니다.`, "combat", true);
    living(s).forEach((q) => (q.morale = Math.max(0, q.morale - 8)));
  }
  if (!s.people.find((p) => p.id === s.leader)?.alive && !s.pendingSuccession && !s.ended) {
    s.clock.speed = 0;
    s.crisis = null;
    // 이을 사람이 아무도 없으면 계승을 물을 것 없이 공동체가 끝난다
    if (!living(s).length) {
      s.ended = true;
      log(s, "마지막 생존자까지 쓰러졌습니다. 공동체가 전멸했습니다.", "system", true);
      return;
    }
    s.pendingSuccession = true;
    log(
      s,
      "지도자가 사망했습니다. 시간 진행이 중단됩니다. 계승 또는 공동체의 여정 종료를 결정하세요.",
    );
  }
}
/**
 * 사기가 바닥난 채 굶주리거나 목마른 주민은 식량·식수를 조금 챙겨 떠날 수 있다.
 * 지도자와 탐사·파견으로 나가 있는 주민은 떠나지 않는다. 떠난 주민은 alive=false, death 없이 departed로 남는다.
 */
function desert(s: GameState, p: Person, away: Set<string>) {
  if (p.id === s.leader || away.has(p.id) || p.morale > LIFE.desertMorale) return;
  const chance = LIFE.desertChance * (2 - p.morale / LIFE.desertMorale);
  if (random(s) >= chance) return;
  const food = Math.min(LIFE.desertTake, Math.floor(s.resources.food)),
    water = Math.min(LIFE.desertTake, Math.floor(s.resources.water));
  s.resources.food -= food;
  s.resources.water -= water;
  p.alive = false;
  p.assignment = null;
  p.workplace = null;
  p.home = null;
  p.task = "떠남";
  p.departed = { hour: s.hour, food, water };
  if (s.successor === p.id) s.successor = living(s).find((q) => q.id !== s.leader)?.id ?? null;
  tally(s, "departed");
  const took = [food && `식량 ${food}`, water && `식수 ${water}`].filter(Boolean).join("·");
  log(
    s,
    `${p.name}이(가) 굶주림을 견디지 못하고 ${took ? `${took}을 챙겨 ` : ""}공동체를 떠났습니다.`,
    "system",
    true,
  );
  living(s).forEach((q) => (q.morale = Math.max(0, q.morale - LIFE.desertMoraleLoss)));
}
/** 결핍으로 체력이 위험선 아래로 처음 떨어지면 알린다. 지도자면 시간을 멈추고 위독 경고를 띄운다. */
function warnHealth(s: GameState, p: Person, before: number, offline: boolean) {
  const harm = needHarm(p);
  if (!harm || offline || before <= LIFE.dangerHealth || p.health > LIFE.dangerHealth) return;
  const why = DEATH_NAMES[harm];
  if (p.id === s.leader) {
    s.crisis = { person: p.id, cause: harm, hour: s.hour };
    s.clock.speed = 0;
    log(s, `지도자 ${p.name}이(가) ${why}으로 위독합니다(체력 ${Math.round(p.health)}). 시간을 멈췄습니다.`, "system", true);
  } else log(s, `${p.name}이(가) ${why}으로 쓰러지기 직전입니다(체력 ${Math.round(p.health)}).`, "system", true);
}
export function advance(
  source: GameState,
  hours = 1,
  offline = false,
): GameState {
  if (!Number.isFinite(hours) || hours < 0) return source;
  const s = clone(source);
  const limit = Math.max(
    0,
    Math.min(offline ? OFFLINE_LIMIT : TIME.maxAdvanceHours, Math.floor(hours)),
  );
  for (let i = 0; i < limit; i++) {
    if (s.ended || s.pendingSuccession || s.crisis) break;
    s.hour++;
    s.revision++;
    const flow = economy(s);
    const { delta, jobs, builders } = flow;
    for (const warning of flow.warnings)
      if (!s.warnings.includes(warning)) log(s, warning, "system", true);
    if (s.warnings.length && !flow.warnings.length)
      log(s, "운영 중단 원인이 해소되었습니다.", "system", true);
    s.warnings = flow.warnings;
    for (const key of Object.keys(delta) as (keyof Stock)[])
      s.resources[key] = Math.min(
        storage(s),
        Math.max(0, s.resources[key] + delta[key]),
      );
    const shortage = flow.unmet.food > 1e-8 || flow.unmet.water > 1e-8,
      away = awayIds(s);
    for (const p of living(s)) {
      if (!p.alive) continue; // 이번 시간에 먼저 떠난 주민
      p.task = jobs[p.id];
      p.assignment = flow.assignments[p.id];
      // 모자란 식량·식수는 사람마다 나눠 받는다(needs.ts). 덜 받은 사람만 굶주리고 목마르다.
      const fed = flow.fed[p.id] ?? { food: 1, water: 1 },
        hungry = !p.android && (fed.food < 1 - 1e-9 || fed.water < 1 - 1e-9);
      // 안드로이드: hunger 칸이 방전 정도다(전력을 덜 받으면 오르고, 받으면 내려간다). 목마르지 않다.
      p.hunger = Math.max(
        0,
        Math.min(100, p.hunger + needChange(LIFE.hungerGain, LIFE.hungerRecovery, p.android ? fed.power ?? 1 : fed.food)),
      );
      p.thirst = p.android
        ? 0
        : Math.max(
            0,
            Math.min(100, p.thirst + needChange(LIFE.thirstGain, LIFE.thirstRecovery, fed.water)),
          );
      if (p.android) p.morale = ANDROID.morale;
      else p.morale = Math.min(
        100,
        Math.max(
          offline ? LIFE.offlineMoraleFloor : 0,
          p.morale +
            (hungry
              ? -LIFE.shortageMorale
              : s.policy === "ration"
                ? -LIFE.rationMorale
                : s.policy === "salvage"
                  ? -LIFE.salvageMorale
                  : LIFE.moraleRecovery) +
            // 자기 생활실이 있으면 조금 더 회복한다. 옆 칸이 시끄러우면(발전실·작업장) 줄거나 깎이고, 녹지(수경 농장) 옆이면 는다.
            (roomIs(s, p.home, "home")
              ? LIFE.homeMorale * homeComfort(s.buildings[p.home!.building], p.home!.room)
              : 0) +
            (hungry ? 0 : moraleBonus(p)) +
            // 같은 건물에서 일하는 동료와의 궁합
            CHEMISTRY.morale * (flow.chemistry[p.id]?.score ?? 0),
        ),
      );
      // 작업 숙련: 일한 분야의 경험(시설 칸은 온전히, 쉘터 기초 작업은 절반)
      const work = flow.assignments[p.id];
      if (work && work.area !== "repair") {
        const up = addMastery(p, work.area, work.room !== undefined);
        if (up !== null)
          log(s, `${p.name} ${MASTERY_NAMES[work.area as keyof typeof MASTERY_NAMES]} 숙련 ${up} 달성. 이 분야 생산 +${Math.round(up * 8)}%.`, "work", true);
      }
      if (p.android) {
        // 안드로이드는 저절로 낫지 않는다: 자재로 수리한다(자재가 없으면 그대로)
        if (p.injury > 0 && s.resources.materials >= ANDROID.repairMaterials) {
          s.resources.materials -= ANDROID.repairMaterials;
          p.injury = Math.max(0, p.injury - ANDROID.repairRate);
        }
      } else
        p.injury = Math.max(
          0,
          p.injury -
            (hungry
              ? LIFE.injuryRecoveryShortage
              : (LIFE.injuryRecovery +
                  operating(s).reduce((n, b) => n + b.effects.healing, 0)) *
                injuryFactor(p)),
        );
      const before = p.health,
        harm = needDamage(s, p);
      p.health = Math.min(
        100,
        Math.max(
          offline ? LIFE.offlineHealthFloor : 0,
          p.health +
            (harm > 0
              ? -harm
              : p.injury > 0
                ? LIFE.injuredRecovery
                : LIFE.healthRecovery),
        ),
      );
      warnHealth(s, p, before, offline);
      if (!offline && hungry) desert(s, p, away);
    }
    if (s.hour % LIFE.logEvery === 0) {
      const worker =
        living(s).find((p) => p.role === "scavenger") ?? living(s)[0];
      if (worker)
        log(
          s,
          `${worker.name}: ${jobs[worker.id]}. 시간당 식량 ${delta.food >= 0 ? "+" : ""}${delta.food.toFixed(1)}, 식수 ${delta.water >= 0 ? "+" : ""}${delta.water.toFixed(1)}, 자재 ${delta.materials >= 0 ? "+" : ""}${delta.materials.toFixed(1)}.`,
          "work",
        );
      if (shortage)
        log(
          s,
          "식량 또는 식수 고갈. 욕구와 사기가 악화되며 장기 부족 시 주민이 사망합니다.",
        );
    }
    // 방문자: 답하지 않은 채 머무를 시간이 지나면 떠나고, 12시간마다 확률로 새로 찾아온다(부재 중에는 오지 않음).
    // 답을 기다리다 시간이 지난 방문자는 자연히 돌려보낸 것으로 처리한다.
    s.visitors = s.visitors.filter((v) => {
      if (s.hour < v.leaves) return true;
      const home = v.from !== undefined ? s.buildings[v.from] : undefined;
      if (home && v.onSite) {
        log(s, `${josa(v.name, "은", "는")} ${home.name}에 남아 기다리기로 했습니다.`, "system");
      } else if (home?.locals) {
        home.locals.trust = Math.max(0, home.locals.trust - LIBERATION.declinePenalty);
        log(s, `답이 없어 ${v.name}은(는) ${home.name}으로 돌아갔습니다. 원래 주민들의 신뢰가 조금 내려갔습니다.`, "system");
      } else log(s, `답이 없어 ${v.name}을(를) 돌려보냈습니다. 다른 곳을 찾아 떠났습니다.`, "system");
      return false;
    });
    // 되찾은 구역의 원래 주민: 하루마다 신뢰가 오르내리고, 충분히 믿으면 한 명이 합류를 청한다.
    if (s.hour > 0 && s.hour % 24 === 0) tickLocals(s, offline);
    if (
      !offline &&
      s.visitors.length < VISIT.maxQueue &&
      s.hour > 0 &&
      s.hour % VISIT.every === 0 &&
      stability(s) >= VISIT.minStability &&
      random(s) < VISIT.chance
    ) {
      const v = makeVisitor(s);
      s.visitors.push(v);
      log(s, `${v.name}이(가) 찾아와 합류를 청합니다. ${v.story}`, "system", true);
    }
    // 합성 알코올: 화학 창고 생산을 쌓는다(저장 상한)
    s.alcohol = Math.min(ALCOHOL.max, (s.alcohol ?? 0) + flow.alcohol);
    // 술집 의뢰: 파견 귀환·기한(언제나), 매일 아침 게시판 갱신
    for (const text of tickRequests(s, () => random(s), !offline)) log(s, text, "diplomacy", true);
    // 탐사대 귀환(부재 중에도 시간이 흐르면 돌아온다)
    for (const text of returnExpeditions(s, () => random(s))) log(s, text, "work", true);
    // 운영 중 사건(고장·침수): 접속 중일 때만 생기고 번진다
    if (!offline) {
      const short = new Set(
        Object.values(flow.facilities)
          .flatMap((f) => f.rooms)
          .filter((r) => r.reason.startsWith("유지"))
          .map((r) => `${r.building}:${r.room}`),
      );
      for (const text of tickIncidents(s, () => random(s), (b, r) => short.has(`${b}:${r}`)))
        log(s, text, "work", true);
    }
    if (s.contract && s.hour % ACTIONS.obligationsEvery === 0) {
      if (offline)
        log(
          s,
          "부재 중 계약 의무를 유예했습니다. 다음 정산은 접속 중 24시간 주기에 진행됩니다.",
          "diplomacy",
        );
      else {
        const patron = s.factions.find((f) => f.id === s.contract!.patron)!;
        if (s.contract.tax) {
          if (s.resources.food >= ACTIONS.tax) {
            s.resources.food -= ACTIONS.tax;
            log(s, "계약 세금으로 식량 8을 납부했습니다.", "diplomacy");
          } else {
            patron.relation = Math.max(-100, patron.relation - 10);
            log(s, "식량 부족으로 세금 체납. 후원 세력 관계 -10.", "diplomacy");
          }
        }
        if (s.contract.military) {
          if (
            living(s).filter((p) => p.role === "guard" && p.health >= 40)
              .length >= 2
          )
            log(s, "경비 2명이 군사 협력 의무를 이행했습니다.", "diplomacy");
          else {
            patron.relation = Math.max(-100, patron.relation - 8);
            log(s, "경비 2명 부족으로 군사 의무 불이행. 관계 -8.", "diplomacy");
          }
        }
      }
    }
    deaths(s);
  }
  refreshAssignments(s);
  return s;
}

/** 다 된 공사를 마무리한다(칸이면 시설 완공, 건물이면 복구·증축·병합 반영). */
function finishJob(s: GameState, ref: JobRef) {
  tally(s, "built");
  // 마칠 때 붙어 있던 인원은 시공 경험을 얻는다
  for (const p of crewPeople(s, ref.job)) {
    const up = addConstruction(p, ref.kind, ref.building.level + 1);
    if (up !== null)
      log(s, `${p.name} 시공 숙련 ${up} 달성. 더 깊이 파고 더 높이 올리는 공사를 이끌 수 있습니다.`, "work", true);
  }
  if (ref.kind === "room" && ref.room !== undefined) {
    const b = ref.building,
      room = b.rooms[ref.room],
      build = room.build!;
    const before = room.facility,
      prevLevel = room.level ?? 1;
    room.facility = build.target;
    room.build = null;
    if (build.level) {
      // 업그레이드: 시설은 그대로, 단계만 오른다
      room.level = build.level;
      log(
        s,
        `${b.name} ${ref.room + 1}번 칸 ${facilityName(build.target, build.level - 1)} → ${facilityName(build.target, build.level)} 업그레이드 완공(${FACILITY_STAGES[build.target].short} ${build.level}단계).`,
        "work",
        true,
      );
      return;
    }
    // 재개발·개발은 1단계부터
    delete room.level;
    syncFacility(b);
    log(
      s,
      `${b.name} ${ref.room + 1}번 칸 ${before ? `${facilityName(before, prevLevel)} → ` : ""}${facilityName(build.target)} 완공.`,
      "work",
      true,
    );
    return;
  }
  const project = ref.building;
  project.progress = 100;
  const oldName = buildingDisplayName(project);
  {
        const done = project.project,
          kind = done?.kind ?? "restore",
          members = complexMembers(s, project);
        project.project = null;
        project.status = "operating";
        project.structure = 100;
        if (kind === "restore") {
          // 수리가 끝나면 낡은 시설 칸은 그대로 두고(이제 제 효율) 나머지 칸이 빈 칸으로 열린다.
          // 이전 저장에서 시설을 미리 정해 둔 건물은 그 시설로 첫 칸들을 채운다.
          const kept = project.rooms;
          project.rooms = Array.from({ length: roomSlots(project) }, (_, i) => kept[i] ?? emptyRoom());
          delete project.condition;
          // 수리가 끝나면 전투·협상 흔적도 사라진다
          for (const m of members) delete m.scars;
          if (done?.target)
            project.rooms
              .slice(0, ROOMS.base)
              .forEach((r) => (r.facility = done.target));
          syncFacility(project);
        }
        // 이전 저장의 건물 전체 전환: 지은 칸을 모두 새 시설로 바꾼다.
        if (kind === "convert" && done?.target)
          for (const m of members) {
            m.rooms.forEach((r) => {
              if (r.facility) r.facility = done.target;
            });
            syncFacility(m);
          }
        if (kind === "expand" && project.id === 0) {
          // 쉘터 굴착: 한 번에 한 칸. 층의 첫 칸을 열면 층(단계)이 하나 는다.
          project.openRooms = roomSlots(project) + 1;
          project.level = Math.ceil(project.openRooms / ROOMS.base);
          fillRooms(project);
        } else if (kind === "expand") {
          const next = project.level + 1;
          for (const [threshold, bonus, title] of [
            [GROWTH.skyscraperLevel, GROWTH.skyscraperRelation, "마천루"],
            [GROWTH.megaLevel, GROWTH.megaRelation, "메가빌딩"],
          ] as const)
            if (
              next === threshold &&
              !s.buildings.some(
                (x) => x !== project && x.annexOf === null && x.level >= threshold,
              )
            ) {
              s.factions.forEach(
                (f) => (f.relation = Math.min(100, f.relation + bonus)),
              );
              log(
                s,
                `잔해 위로 도시 최초의 ${title}가 솟았습니다. ${project.name}의 스카이라인에 모든 세력이 주목합니다 (관계 +${bonus}).`,
                "diplomacy",
                true,
              );
            }
          members.forEach((m) => {
            m.level = next;
            fillRooms(m);
          });
        }
        if (kind === "merge" && done?.annex !== undefined) {
          const annex = s.buildings[done.annex];
          annex.annexOf = project.id;
          annex.level = project.level;
          fillRooms(annex);
        }
        const newName = buildingDisplayName(project),
          expandedName = oldName === newName ? newName : `${oldName} → ${newName}`;
        const text =
          kind === "expand" && project.id === 0
            ? `${expandedName} 굴착 완료 · 빈 칸 +1.`
            : kind === "expand"
            ? `${expandedName} 증축 완료 · 동마다 빈 칸 +${ROOMS.base}.`
            : kind === "merge"
              ? `${project.name} 단지 병합 완료. ${s.buildings[done!.annex!].name}이(가) 연결동으로 이어져 ${complexMembers(s, project).length}동 단지가 되었습니다.`
              : kind === "convert"
                ? `${project.name} 시설 전환 완료.`
                : `${project.name} 수리 완료. 시설이 제 효율로 돌아갑니다. 빈 칸 ${project.rooms.filter((r) => !r.facility).length}개에 시설을 개발하세요.`;
        log(s, text, "work", true);
  }
}
/**
 * 실제 시각 now까지 공사를 정산하고, 다 된 공사를 마무리한다.
 * 바뀐 것이 없으면 같은 상태를 돌려준다(화면 루프에서 자주 부른다).
 */
export function tickWork(source: GameState, now = Date.now()): GameState {
  if (!needsSettle(source, now)) return source;
  const s = clone(source);
  settleJobs(s, now);
  for (const ref of listJobs(s)) if (ref.progress >= 100) finishJob(s, ref);
  refreshAssignments(s);
  return s;
}
/** 명령에 함께 넘긴 공사 인원을 확인한다. 생략하면 놀고 있는 주민을 자동으로 고른다. */
function pickCrew(
  s: GameState,
  wanted: string[] | undefined,
  max: number,
  /** 현장 책임자에게 필요한 시공 숙련(자동 선택이면 한 명은 갖춘 사람으로 고른다) */
  need = 0,
  /** 이 공사에 참여할 수 있는 주민(굴착은 시공 숙련자만) */
  eligible: (p: Person) => boolean = () => true,
  ineligible = "이 공사에 배정할 수 없는 주민이 있습니다.",
): string[] | string {
  const away = awayIds(s);
  if (wanted === undefined) {
    const busy = new Set(listJobs(s).flatMap((j) => j.job.crew ?? []));
    const free = living(s)
      .filter((p) => !busy.has(p.id) && !away.has(p.id) && workerEfficiency(p) > 0 && eligible(p))
      .sort(
        (a, b) =>
          Number(!!a.assignment) - Number(!!b.assignment) ||
          Number(b.role === "engineer") - Number(a.role === "engineer") ||
          b.skill - a.skill ||
          a.id.localeCompare(b.id),
      );
    const picked = free.slice(0, Math.min(2, max));
    if (need > 0 && !hasForeman(picked, need)) {
      const foreman = free.find((p) => constructionLevel(p) >= need);
      if (foreman) picked.splice(picked.length ? picked.length - 1 : 0, 1, foreman);
    }
    return picked.map((p) => p.id);
  }
  if (!Array.isArray(wanted) || wanted.some((id) => typeof id !== "string"))
    return "작업 인원이 올바르지 않습니다.";
  const ids = [...new Set(wanted)];
  if (ids.length > max) return `이 공사에는 최대 ${max}명까지 배정할 수 있습니다.`;
  if (ids.some((id) => !s.people.some((p) => p.id === id && p.alive)))
    return "배정할 수 없는 주민이 있습니다.";
  if (ids.some((id) => away.has(id))) return "탐사 중인 주민은 배정할 수 없습니다.";
  if (ids.some((id) => !eligible(s.people.find((p) => p.id === id)!)))
    return ineligible;
  return ids;
}
/**
 * 공사에 참여할 수 있는 주민 조건. 조건이 없으면 null.
 * 쉘터 암반 굴착(쉘터 증축)은 시공 숙련 1 이상인 주민만 한다.
 */
export function jobEligibility(
  s: GameState,
  command: Command,
): { test: (p: Person) => boolean; label: string; reason: string } | null {
  if (command.type !== "expand") return null;
  const b = s.buildings[command.building];
  if (!b || complexMain(s, b).id !== 0) return null;
  // 시공 1에 가장 가까운 주민과, 칸 공사를 몇 번 끝내면 1이 되는지 알려 준다
  const best = living(s)
    .filter((p) => !canDig(p))
    .map((p) => ({ p, n: Math.ceil((DIG_MIN_LEVEL - (p.construction ?? 0)) / constructionGain(p, "room")) }))
    .sort((a, c) => a.n - c.n)[0];
  const hint = best
    ? ` 가장 가까운 주민: ${best.p.name}(${ROLE_NAMES[best.p.role]}, 시공 ${(best.p.construction ?? 0).toFixed(2)}) · 칸 공사·복구를 약 ${best.n}번 끝내면 시공 ${DIG_MIN_LEVEL}이 됩니다. 기술자·손재주 주민이 빨리 오릅니다.`
    : "";
  return {
    test: canDig,
    label: `시공 ${DIG_MIN_LEVEL} 이상만`,
    reason: `암반 굴착은 시공 숙련 ${DIG_MIN_LEVEL} 이상인 주민만 할 수 있습니다.${hint}`,
  };
}
/** 다른 공사에 있던 주민을 빼서 이 공사로 옮긴다 */
function claimCrew(s: GameState, ids: string[]) {
  for (const ref of listJobs(s))
    if (ref.job.crew) ref.job.crew = ref.job.crew.filter((id) => !ids.includes(id));
}
function startJob(
  s: GameState,
  job: { crew?: string[]; durationMs?: number; tickedAt?: number },
  crew: string[],
  ms: number,
  now: number,
) {
  claimCrew(s, crew);
  job.crew = crew;
  job.durationMs = ms;
  job.tickedAt = now;
}
const crewNote = (crew: string[], ms: number) =>
  ` ${crew.length}명 배정 · 약 ${formatDuration(ms / crewFactor(crew.length))}.`;

function refreshAssignments(s: GameState) {
  const next = economy(s);
  s.people.forEach((p) => {
    p.assignment = p.alive ? (next.assignments[p.id] ?? null) : null;
    if (p.alive) p.task = next.jobs[p.id];
  });
}

function execute(source: GameState, command: Command): Result {
  const s = clone(source);
  const fail = (error: string): Result => ({ state: source, error });
  const now =
    typeof command.at === "number" && Number.isFinite(command.at) ? command.at : Date.now();
  // 속도·인원이 바뀌기 전에 지금까지의 공사 진행을 먼저 정산한다.
  if (["speed", "crew", "room", "expand", "merge", "restore"].includes(command.type))
    settleJobs(s, now);
  if (s.ended) return fail("종료된 공동체입니다. 새 게임을 시작하세요.");
  if (
    s.pendingSuccession &&
    command.type !== "succeed" &&
    command.type !== "end"
  )
    return fail("먼저 지도자 계승을 결정하세요.");
  if (command.type === "workplace" || command.type === "home") {
    const p = s.people.find((x) => x.id === command.person && x.alive);
    if (!p) return fail("살아 있는 주민이 아닙니다.");
    const t = command.target;
    if (t !== null) {
      if (!Number.isInteger(t.building) || !Number.isInteger(t.room))
        return fail("잘못된 칸입니다.");
      if (!roomIs(s, t, command.type === "home" ? "home" : "work"))
        return fail(
          command.type === "home"
            ? "운영 중인 주거 칸만 생활실로 정할 수 있습니다."
            : "운영 중인 생산 칸만 작업장으로 정할 수 있습니다.",
        );
    }
    const same = (r: { building: number; room: number } | null) =>
      !!r && !!t && r.building === t.building && r.room === t.room;
    if (command.type === "workplace") {
      // 한 칸에는 한 명: 먼저 정해 둔 사람은 자동 배정으로 돌아간다.
      if (t)
        s.people.forEach((x) => {
          if (x !== p && same(x.workplace)) {
            x.workplace = null;
            log(s, `${x.name}의 작업장 지정을 풀었습니다(${p.name}에게 넘김).`, "work");
          }
        });
      p.workplace = t;
      log(
        s,
        t
          ? `${p.name} 작업장 지정: ${s.buildings[t.building].name} ${t.room + 1}번 칸 ${roomName(s.buildings[t.building].rooms[t.room])}.`
          : `${p.name} 작업장을 자동 배정으로 돌렸습니다.`,
        "work",
      );
    } else {
      if (t) {
        const cap = homeCapacity(s.buildings[t.building], t.room),
          taken = s.people.filter((x) => x !== p && x.alive && same(x.home)).length;
        if (taken >= cap) return fail(`이 생활실은 정원(${cap}명)이 찼습니다.`);
      }
      p.home = t;
      log(
        s,
        t
          ? `${p.name} 생활실 배정: ${s.buildings[t.building].name} ${t.room + 1}번 칸.`
          : `${p.name}은(는) 쉘터 공동 생활실에서 지냅니다.`,
        "work",
      );
    }
    return { state: s };
  }
  if (command.type === "expedition") {
    if (s.ended || s.pendingSuccession) return fail("지금은 탐사대를 보낼 수 없습니다.");
    const site = siteById(command.site);
    if (!site) return fail("갈 수 없는 탐사지입니다.");
    if (s.expeditions.some((e) => e.site === site.id)) return fail("이미 탐사대가 가 있는 곳입니다.");
    const ids = [...new Set(command.people ?? [])];
    if (!ids.length) return fail("탐사대 인원을 1명 이상 고르세요.");
    if (ids.length > EXPEDITION.maxPeople)
      return fail(`탐사대는 최대 ${EXPEDITION.maxPeople}명입니다.`);
    const away = awayIds(s),
      busy = new Set(listJobs(s).flatMap((j) => j.job.crew ?? []));
    for (const id of ids) {
      const p = s.people.find((x) => x.id === id && x.alive);
      if (!p) return fail("보낼 수 없는 주민이 있습니다.");
      if (away.has(id)) return fail(`${p.name}은(는) 이미 탐사 중입니다.`);
      if (busy.has(id)) return fail(`${p.name}은(는) 공사 중입니다. 공사 인원에서 빼고 보내세요.`);
      if (id === s.leader && !s.expeditionLeader)
        return fail("지도자는 탐사에 나가지 않도록 설정되어 있습니다(원정 지도자 설정).");
      if (p.health < 40 || p.injury >= 50) return fail(`${p.name}은(는) 몸이 성치 않아 보낼 수 없습니다.`);
    }
    const food = EXPEDITION.food * ids.length,
      water = EXPEDITION.water * ids.length;
    if (s.resources.food < food || s.resources.water < water)
      return fail(`탐사 보급 식량 ${food}·식수 ${water} 필요`);
    s.resources.food -= food;
    s.resources.water -= water;
    s.expeditions.push({
      id: s.nextExpedition++,
      site: site.id,
      people: ids,
      departed: s.hour,
      returns: s.hour + site.hours,
    });
    log(
      s,
      `${site.name}에 탐사대 출발(${ids.map((id) => s.people.find((p) => p.id === id)!.name).join(", ")}). 식량 -${food}, 식수 -${water}. ${site.hours}시간 뒤 귀환.`,
      "work",
      true,
    );
    return { state: s };
  }
  if (command.type === "report") {
    const before = s.reports?.length ?? 0;
    s.reports = (s.reports ?? []).filter((r) => r.id !== command.report);
    if (s.reports.length === before) return fail("이미 확인한 보고서입니다.");
    return { state: s };
  }
  if (command.type === "request") {
    if (s.ended || s.pendingSuccession) return fail("지금은 답할 수 없습니다.");
    const result = answerRequest(
      s,
      command.request,
      command.action,
      command.people,
      new Set(listJobs(s).flatMap((j) => j.job.crew ?? [])),
      awayIds(s),
    );
    if ("error" in result) return fail(result.error);
    log(s, result.log, "diplomacy", true);
    return { state: s };
  }
  if (command.type === "incident") {
    if (s.ended || s.pendingSuccession) return fail("지금은 대응할 수 없습니다.");
    const result = resolveIncident(s, command.incident, command.choice);
    if ("error" in result) return fail(result.error);
    log(s, result.log, "work", true);
    return { state: s };
  }
  if (command.type === "visitor") {
    const v = s.visitors.find((x) => x.id === command.visitor);
    if (!v) return fail("기다리는 방문자가 없습니다.");
    const home = v.from !== undefined ? s.buildings[v.from] : undefined,
      local = !!home?.locals && home.locals.count > 0,
      // 원래 주민은 이미 이 도시 사람이고, 안드로이드는 먹지 않으니 합류 준비 보급이 없다
      free = local || !!v.android;
    if (command.accept) {
      if (living(s).length >= capacity(s))
        return fail(`수용 인원(${capacity(s)}명)이 찼습니다. 블록을 확보하거나 주거 칸을 더 지으세요.`);
      // 원래 주민은 이미 이 도시에 살던 사람이라 합류 준비 보급이 들지 않는다
      if (!free && (s.resources.food < LIFE.migrationCost || s.resources.water < LIFE.migrationCost))
        return fail(`합류 준비에 식량·식수 각 ${LIFE.migrationCost} 필요`);
      if (!free) {
        s.resources.food -= LIFE.migrationCost;
        s.resources.water -= LIFE.migrationCost;
      }
      // 방문자도 다른 주민과 같은 틀로(시공 숙련은 방문자가 갖고 온 값)
      s.people.push(
        personFrom(
          {
            name: v.name,
            gender: v.gender,
            role: v.role,
            trait: v.trait,
            background: v.background ?? null,
            skill: v.skill,
            look: v.look ?? null,
            job: v.job,
            nation: v.nation,
            android: v.android,
          },
          v.id,
          { construction: v.construction, morale: 70, task: "정착" },
        ),
      );
      tally(s, "joined");
      if (local && home?.locals) {
        // 자기가 살던 건물의 낡은 시설에서 계속 일한다(남은 원래 주민이 있으면 그동안은 다른 일)
        s.people[s.people.length - 1].workplace = { building: home.id, room: 0 };
        home.locals.count -= 1;
        home.locals.trust = Math.max(0, home.locals.trust - LIBERATION.joinTrustCost);
      }
      log(s, `${v.name} 합류${local ? `(${home!.name} 원래 주민)` : ""}. 새벽 공동체가 ${living(s).length}명이 되었습니다.`, "work", true);
    } else if (v.onSite) {
      // 그 자리에서 청한 사람은 "다음에"로 미뤄도 원래 주민으로 남고, 신뢰가 쌓이면 다시 찾아온다
      log(s, `${josa(v.name, "은", "는")} ${home?.name ?? "살던 곳"}에 남기로 했습니다. 신뢰가 쌓이면 다시 찾아올 겁니다.`, "system");
    } else {
      if (local && home?.locals) home.locals.trust = Math.max(0, home.locals.trust - LIBERATION.declinePenalty);
      log(s, `${v.name}을(를) 돌려보냈습니다.${local ? " 원래 주민들의 신뢰가 조금 내려갔습니다." : ""}`, "system");
    }
    s.visitors = s.visitors.filter((x) => x.id !== v.id);
    return { state: s };
  }
  if (command.type === "succeed") {
    if (!s.pendingSuccession) return fail("현재 계승이 필요하지 않습니다.");
    const chosen = command.person
      ? living(s).find((p) => p.id === command.person)
      : undefined;
    if (command.person && !chosen) return fail("살아 있는 주민을 고르세요.");
    const heir =
      chosen ??
      living(s).find((p) => p.id === s.successor) ??
      [...living(s)].sort((a, b) => b.morale - a.morale)[0];
    if (!heir) return fail("살아 있는 계승 후보가 없습니다.");
    s.leader = heir.id;
    s.successor = living(s).find((p) => p.id !== heir.id)?.id ?? null;
    s.pendingSuccession = false;
    s.reign = blankReign(s.hour);
    log(
      s,
      `${heir.name} 지도자 계승. 공동체의 영토와 작위, 계약을 이어받습니다.`,
    );
    return { state: s };
  }
  if (command.type === "end") {
    if (!s.pendingSuccession)
      return fail("계승 결정 중에만 종료할 수 있습니다.");
    s.ended = true;
    s.clock.speed = 0;
    s.pendingSuccession = false;
    log(s, "공동체의 여정을 종료했습니다.");
    return { state: s };
  }
  if (command.type === "ack") {
    s.crisis = null;
    return { state: s };
  }
  if (command.type === "scene") {
    if (typeof command.scene !== "string" || !command.scene || command.scene.length > 80)
      return fail("알 수 없는 장면입니다.");
    s.scenes = [...new Set([...(s.scenes ?? []), command.scene])].slice(-100);
    return { state: s };
  }
  if (command.type === "speed") {
    if (![0, 1, 2, 4].includes(command.speed))
      return fail("지원하지 않는 속도입니다.");
    s.clock.speed = command.speed;
    return { state: s };
  }
  if (command.type === "crew") {
    const ref = findJob(s, command.building, command.room);
    if (!ref) return fail("진행 중인 공사가 없습니다.");
    const rule =
      ref.kind === "expand"
        ? jobEligibility(s, { type: "expand", building: ref.building.id })
        : null;
    const crew = pickCrew(s, command.people, jobCrewLimit(s, ref), 0, rule?.test, rule?.reason);
    if (typeof crew === "string") return fail(crew);
    const need = (ref.job as { foreman?: number }).foreman ?? 0;
    if (crew.length && !hasForeman(crewPeople(s, { crew }), need))
      return fail(`이 공사에는 시공 숙련 ${need} 이상인 현장 책임자가 인원에 있어야 합니다.`);
    claimCrew(s, crew);
    ref.job.crew = crew;
    log(
      s,
      `${ref.building.name}${ref.room !== undefined ? ` ${ref.room + 1}번 칸` : ""} 공사 인원 ${crew.length}명으로 변경.${crew.length ? "" : " 인원이 없어 공사가 멈춥니다."}`,
      "work",
    );
    return { state: s };
  }
  if (command.type === "priority") {
    if (
      !Object.hasOwn(s.priorities, command.area) ||
      ![0, 1, 2].includes(command.priority)
    )
      return fail("잘못된 작업 우선순위입니다.");
    s.priorities[command.area] = command.priority;
    const flow = economy(s);
    s.people.forEach((p) => {
      p.assignment = flow.assignments[p.id] ?? null;
      if (p.alive) p.task = flow.jobs[p.id];
    });
    log(
      s,
      `${WORK_NAMES[command.area]} 우선순위 변경. 생산 인력 ${Object.values(flow.assignments).filter((a) => a && a.area === command.area).length}명, 복구 인력 ${flow.builders.length}명으로 재배치했습니다.`,
      "work",
      true,
    );
    return { state: s };
  }
  if (command.type === "party") {
    if (!Number.isFinite(command.size))
      return fail("잘못된 탐사대 인원입니다.");
    s.partySize = Math.max(1, Math.min(ACTIONS.maxTeam, Math.floor(command.size)));
    return { state: s };
  }
  if (command.type === "expeditionLeader") {
    s.expeditionLeader = command.value;
    return { state: s };
  }
  if (command.type === "policy") {
    if (!["balanced", "ration", "salvage"].includes(command.policy))
      return fail("잘못된 운영 정책입니다.");
    s.policy = command.policy;
    log(
      s,
      `운영 정책 변경: ${command.policy === "ration" ? "절약 배급" : command.policy === "salvage" ? "잔해 회수 집중" : "균형 배급"}.`,
    );
    return { state: s };
  }
  if (command.type === "successor") {
    if (!living(s).some((p) => p.id === command.person && p.id !== s.leader))
      return fail("살아 있는 다른 주민을 지정하세요.");
    s.successor = command.person;
    return { state: s };
  }
  if (command.type === "role") {
    const p = living(s).find((p) => p.id === command.person);
    if (!p) return fail("주민을 찾을 수 없습니다.");
    if (!Object.hasOwn(ROLE_NAMES, command.role))
      return fail("잘못된 주민 역할입니다.");
    p.role = command.role;
    p.assignment = null;
    log(s, `${p.name} 역할 변경: ${ROLE_NAMES[p.role]}.`, "work");
    return { state: s };
  }
  if (command.type === "equipment") {
    if (s.equipment >= 4) return fail("장비가 최대 단계입니다.");
    const cost = s.equipment * ACTIONS.equipmentCost;
    if (s.resources.materials < cost) return fail(`자재 ${cost} 필요`);
    s.resources.materials -= cost;
    s.equipment++;
    log(
      s,
      `공용 장비 ${s.equipment}단계. 탐사대 전체에 전투력 보너스를 적용합니다.`,
      "work",
    );
    return { state: s };
  }
  if ("faction" in command) {
    const f = s.factions.find((f) => f.id === command.faction);
    if (!f) return fail("세력을 찾을 수 없습니다.");
    if (command.type === "gift") {
      if (f.relation >= 100)
        return fail("이미 최고 관계입니다. 추가 보급은 필요하지 않습니다.");
      if (s.resources[f.resource] < ACTIONS.gift)
        return fail("선호 자원 15가 필요합니다.");
      s.resources[f.resource] -= ACTIONS.gift;
      const gain = ACTIONS.giftRelation + giftBonus(s.people.find((p) => p.id === s.leader && p.alive));
      f.relation = Math.min(100, f.relation + gain);
      log(s, `${f.name}에 보급품 전달. 관계 +${gain}.`, "diplomacy");
    }
    if (command.type === "trade") {
      if (f.relation < 0) return fail("관계 0 이상에서 교역할 수 있습니다.");
      if (s.resources[f.resource] < ACTIONS.tradeCost)
        return fail("선호 자원 12가 필요합니다.");
      s.resources[f.resource] -= ACTIONS.tradeCost;
      const received = f.resource === "materials" ? "food" : "materials";
      if (storage(s) - s.resources[received] < ACTIONS.tradeReturn)
        return fail("교역품을 받을 저장 공간이 부족합니다.");
      s.resources[received] = Math.min(
        storage(s),
        s.resources[received] + ACTIONS.tradeReturn,
      );
      log(
        s,
        `${f.name}와 교역: ${f.resource === "food" ? "식량" : f.resource === "water" ? "식수" : "자재"} 12 제공, ${received === "food" ? "식량" : "자재"} 10 획득.`,
        "diplomacy",
      );
    }
    if (command.type === "recognition") {
      if (f.relation < 20) return fail("관계 20 이상 필요");
      if (owned(s).every((b) => f.recognized.includes(b.id)))
        return fail(
          "이미 현재 영토를 인정받았습니다. 새로운 건물을 확보하세요.",
        );
      if (s.resources.materials < ACTIONS.recognitionCost)
        return fail("자재 10 필요");
      s.resources.materials -= ACTIONS.recognitionCost;
      f.recognized = owned(s).map((b) => b.id);
      f.relation = Math.min(100, f.relation + ACTIONS.recognitionRelation);
      log(
        s,
        `${f.name}가 현재 ${owned(s).length}곳의 실효 지배를 인정했습니다. 관계 +8. 작위와 봉신 계약은 별도입니다.`,
        "diplomacy",
      );
    }
    if (command.type === "claim") {
      if (s.title === "baron") return fail("이미 남작으로 인정받았습니다.");
      if (titleRequirements(s).some((r) => r.current < r.target))
        return fail("운영 건물 4곳·주민 8명·안정도 60이 필요합니다.");
      const required = requiredRelation(
        command.allegiance,
        command.tax,
        command.military,
      );
      if (f.relation < required)
        return fail(`이 계약의 인정에는 관계 ${required} 이상이 필요합니다.`);
      s.title = "baron";
      s.contract = {
        patron: f.id,
        allegiance: command.allegiance,
        tax: command.tax,
        military: command.military,
      };
      log(
        s,
        `${f.leader} ${f.title}이 당신을 남작으로 인정했습니다! ${command.allegiance ? "충성 서약을 체결했습니다." : "독립 지위를 유지합니다."} 도시는 이제 당신의 이름을 기억합니다.`,
        "diplomacy",
      );
    }
    return { state: s };
  }
  if ("building" in command) {
    const b = s.buildings.find((b) => b.id === command.building);
    if (!b) return fail("건물을 찾을 수 없습니다.");
    if (command.type === "secure" || command.type === "negotiate") {
      if (b.status !== "discovered" || !reachable(s, b))
        return fail("지배 건물과 인접한 발견 건물만 확보할 수 있습니다.");
      const lock = gangLock(s, b);
      if (lock) return fail(lock);
      // 갱단 건물이면 확보한 뒤 행동대장·두목 처리를 위해 미리 잡아 둔다(확보하면 owner가 바뀐다)
      const gang = gangAt(s, b),
        leaderHere = gangLeadersAt(s, b).length > 0;
      if (command.type === "negotiate") {
        const f = s.factions.find((f) => f.id === b.owner);
        // 행동대장·두목이 지키는 곳은 협상 보급이 두 배
        const cost =
          (b.owner ? ACTIONS.factionSupply : ACTIONS.neutralSupply) *
          (gangLeadersAt(s, b).length ? 2 : 1);
        if (f && f.relation < 25)
          return fail("영토 양도 협상에는 관계 25 이상 필요");
        if (s.resources.food < cost || s.resources.water < cost)
          return fail(`식량·식수 각각 ${cost} 필요`);
        const odds = negotiationOdds(s, b),
          { die, enemyDie, won } = rollOpposed(s, odds.mod);
        s.lastCheck = {
          n: (s.lastCheck?.n ?? 0) + 1,
          kind: "negotiate",
          building: b.id,
          die,
          enemyDie,
          mod: odds.mod,
          won,
        };
        if (!won) {
          const spent = Math.ceil(cost / 2);
          s.resources.food -= spent;
          s.resources.water -= spent;
          if (f) f.relation = Math.max(-100, f.relation - 3);
          log(
            s,
            `${b.name} 평화 협상 결렬 · 주사위 ${die}${odds.mod >= 0 ? "+" : ""}${odds.mod} 대 ${enemyDie}. 성의 표시로 식량·식수 각각 ${spent} 지출${f ? `. ${f.name} 관계 -3` : ""}.`,
            "diplomacy",
          );
          return { state: s };
        }
        s.resources.food -= cost;
        s.resources.water -= cost;
        if (f) f.relation = Math.min(100, f.relation + 5);
        log(
          s,
          `${b.name} ${f ? "영토 양도 계약" : "잔류민과 평화 협약"} 체결 · 주사위 ${die}${odds.mod >= 0 ? "+" : ""}${odds.mod} 대 ${enemyDie}. 식량·식수 각각 ${cost} 지출.`,
          "diplomacy",
        );
      } else {
        const team = pickTeam(s, command.type === "secure" ? command.team : undefined);
        if (team.length === 0) return fail("싸울 수 있는 주민이 없습니다.");
        const food = team.length * ACTIONS.battleFoodPerPerson;
        if (s.resources.food < food) return fail(`전투 보급 식량 ${food} 필요`);
        s.resources.food -= food;
        const odds = battleOdds(s, b, team.map((p) => p.id)),
          strength = odds.oursTotal,
          enemy = odds.theirsTotal;
        // 턴제 전투로 정했으면 그 결과를, 아니면 예전처럼 맞굴림. 대성공(20)은 아무도 쓰러지지 않고 체력이 넉넉히 남은 승리
        const fought = command.type === "secure" ? command.result : undefined,
          left = new Map((fought?.units ?? []).map((u) => [u.id, Math.max(0, Math.min(1, Number(u.hp) || 0))])),
          down = team.filter((p) => fought && (left.get(p.id) ?? 0) <= 0).length,
          perfect = !!fought?.won && down === 0 && team.every((p) => (left.get(p.id) ?? 0) >= 0.5),
          { die, enemyDie, won } = fought
            ? { die: perfect ? 20 : fought.won ? 11 : 1, enemyDie: undefined, won: !!fought.won }
            : rollOpposed(s, odds.mod);
        s.lastCheck = {
          n: (s.lastCheck?.n ?? 0) + 1,
          kind: "secure",
          building: b.id,
          die,
          enemyDie,
          mod: odds.mod,
          won,
          ...(fought ? { battle: { rounds: Math.max(1, Math.round(fought.rounds) || 1), down, perfect } } : {}),
        };
        const casualties: string[] = [];
        for (const p of team) {
          // 턴제 전투: 잃은 체력만큼 다친다(쓰러지면 더). 이기면 가볍게, 지면 크게
          const lost = 1 - (left.get(p.id) ?? 0),
            ko = (left.get(p.id) ?? 0) <= 0;
          const damage = fought
            ? Math.round(won ? 2 + lost * 25 + (ko ? 8 : 0) : 8 + lost * 32 + (ko ? 10 : 0))
            : Math.round(
                (won ? 5 : 22) +
                  random(s) * (won ? 12 : 28) +
                  Math.max(0, enemy - strength) * 0.45,
              );
          p.health = Math.max(0, p.health - damage);
          p.injury = Math.min(100, p.injury + damage);
          p.morale = Math.max(0, p.morale + (won ? 4 : -10));
          casualties.push(
            `${p.name} ${p.health <= 0 ? "사망" : `부상 ${damage}`}`,
          );
        }
        const faction = s.factions.find((f) => f.id === b.owner);
        if (faction) faction.relation = Math.max(-100, faction.relation - 20);
        s.battles.unshift({
          hour: s.hour,
          building: b.name,
          strength,
          defense: enemy,
          // 이 기록의 roll은 성공 확률(옛 기록은 0.8~1.2 배율)
          roll: odds.chance,
          die,
          enemyDie,
          won,
          casualties,
        });
        s.battles = s.battles.slice(0, 10);
        tally(s, won ? "battlesWon" : "battlesLost");
        log(
          s,
          `${b.name} ${won ? "확보 성공" : "전투 패배"} · ${fought ? `${s.lastCheck.battle!.rounds}라운드 전투${perfect ? "(대승)" : ""}` : `주사위 ${die}${odds.mod >= 0 ? "+" : ""}${odds.mod} 대 ${enemyDie}`} · 아군 ${strength} / 방어 ${enemy}. ${casualties.join(", ")}${faction ? `. ${faction.name} 관계 -20` : ""}`,
          "combat",
        );
        deaths(s, { place: b.name });
        if (!won) return { state: s };
      }
      b.owner = "player";
      tally(s, "secured");
      // 갱단과 협상해 넘겨받으면 갱단이 무너질 때까지 이 건물 생산의 일부를 바친다(두목과의 협상은 해산이라 없음)
      if (gang && command.type === "negotiate" && b.id !== gang.hq) {
        b.tribute = { gang: gang.id, share: LIBERATION.tributeShare };
        log(
          s,
          `${b.name}: ${josa(GANGS[gang.id]?.name ?? "갱단", "이", "가")} 물러나는 대가로 생산의 ${Math.round(LIBERATION.tributeShare * 100)}%를 상납받습니다. 갱단이 무너지면 끝납니다.`,
          "diplomacy",
          true,
        );
      }
      if (gang) afterGangClaim(s, gang, b, command.type === "secure");
      // 되찾은 구역: 원래 주민이 돌리던 낡은 시설이 바로 낮은 효율로 돈다. 수리하면 제 효율과 칸이 열린다.
      const battle = command.type === "secure",
        old = b.oldFacility ?? bestOldFacility(b),
        locals = b.locals?.count ?? 0,
        loot = battle ? b.loot : Math.floor(b.loot * LIBERATION.negotiateLoot);
      if (old) {
        b.status = "operating";
        b.rooms = [{ facility: old, build: null }];
        b.condition = battle ? LIBERATION.battleCondition : LIBERATION.negotiateCondition;
        syncFacility(b);
      } else b.status = "secured";
      b.scars = battle ? "battle" : "negotiate";
      b.locals = {
        count: locals,
        trust: locals ? (battle ? LIBERATION.battleTrust : LIBERATION.negotiateTrust) : 0,
      };
      const beforeLoot = s.resources.materials;
      s.resources.materials += Math.max(
        0,
        Math.min(loot, storage(s) - s.resources.materials),
      );
      const got = s.resources.materials - beforeLoot;
      log(
        s,
        `${b.name} 확보. 수용 인원 +${ECONOMY.housingPerSecuredBlock}명 · 회수 자재 +${got}${got < loot ? ` (저장 초과 ${loot - got} 손실)` : ""}${battle ? "" : " (절반은 주민 몫으로 남김)"}.${
          old
            ? ` 낡은 ${facilityName(old)} 가동 · 효율 ${Math.round(b.condition! * 100)}%. 수리하면 제 효율로 돌아가고 칸이 열립니다.`
            : " 수리하면 칸이 열립니다."
        }${locals ? ` 원래 주민 ${locals}명이 남아 일합니다.` : ""}`,
        "work",
      );
      // 그 자리에서 원래 주민 한 명이 합류를 청할 수 있다(대성공이면 반드시). 받을지는 대화 창에서 고른다.
      const chance =
        (battle ? LIBERATION.recruitBattle : LIBERATION.recruitNegotiate) +
        (leaderHere ? LIBERATION.recruitLeader : 0);
      if (
        locals > 0 &&
        !s.visitors.some((v) => v.from === b.id) &&
        (s.lastCheck?.die === 20 || random(s) < chance)
      ) {
        const v = makeVisitor(s);
        v.from = b.id;
        v.onSite = battle ? "battle" : "negotiate";
        v.story = `${b.name}에서 갱단 밑에 살아왔다. ${v.story}`.slice(0, 500);
        v.leaves = s.hour + LIBERATION.stay;
        s.visitors.push(v);
        if (s.lastCheck) s.lastCheck.recruit = v.id;
        log(s, `${b.name}의 원래 주민 ${josa(v.name, "이", "가")} 그 자리에서 합류를 청합니다.`, "system", true);
      }
    }
    if (command.type === "room") {
      const index = command.room,
        room = b.rooms[index];
      if (!(command.facility in FACILITIES))
        return fail("알 수 없는 시설입니다.");
      const notReady = roomWorkBlocker(s, b);
      if (notReady) return fail(notReady);
      if (!Number.isInteger(index) || !room)
        return fail("없는 칸입니다.");
      if (!b.allowedFacilities.includes(command.facility))
        return fail("이 건물에 둘 수 없는 시설입니다.");
      if (room.build) return fail("이미 공사 중인 칸입니다.");
      if (room.facility === command.facility)
        return fail("이미 같은 시설입니다.");
      const locked = facilityPrerequisite(s, b.id, index, command.facility);
      if (locked) return fail(locked);
      const quote = roomQuote(b, index, command.facility);
      if (s.resources.materials < quote.materials)
        return fail(`칸 개발 자재 ${quote.materials} 필요`);
      const crew = pickCrew(s, command.crew, quote.crew);
      if (typeof crew === "string") return fail(crew);
      if (!crew.length) return fail("작업 인원을 1명 이상 배정하세요.");
      s.resources.materials -= quote.materials;
      room.build = {
        target: command.facility,
        progress: 0,
        workRequired: quote.work,
        paidMaterials: quote.materials,
      };
      startJob(s, room.build, crew, quote.ms, now);
      log(
        s,
        `${b.name} ${index + 1}번 칸 ${quote.rebuild ? "재개발" : "개발"} 착수: ${facilityName(command.facility)}. 자재 -${quote.materials}.${crewNote(crew, quote.ms)}${quote.rebuild ? " 공사 중 기존 시설은 멈춥니다." : ""}`,
        "work",
      );
    }
    if (command.type === "upgrade") {
      const index = command.room,
        room = b.rooms[index];
      const notReady = roomWorkBlocker(s, b);
      if (notReady) return fail(notReady);
      if (!Number.isInteger(index) || !room) return fail("없는 칸입니다.");
      const blocked = upgradeBlocker(s, b, index);
      if (blocked) return fail(blocked);
      const quote = upgradeQuote(b, index)!;
      if (s.resources.materials < quote.materials)
        return fail(`업그레이드 자재 ${quote.materials} 필요`);
      if (s.parts < quote.parts) return fail(`희귀 부품 ${quote.parts} 필요(지금 ${s.parts})`);
      const crew = pickCrew(s, command.crew, quote.crew);
      if (typeof crew === "string") return fail(crew);
      if (!crew.length) return fail("작업 인원을 1명 이상 배정하세요.");
      s.resources.materials -= quote.materials;
      s.parts -= quote.parts;
      room.build = {
        target: room.facility!,
        progress: 0,
        workRequired: quote.work,
        paidMaterials: quote.materials,
        level: quote.next,
        paidParts: quote.parts,
      };
      startJob(s, room.build, crew, quote.ms, now);
      log(
        s,
        `${b.name} ${index + 1}번 칸 ${roomName(room)} → ${facilityName(room.facility!, quote.next)} 업그레이드 착수. 자재 -${quote.materials}, 부품 -${quote.parts}.${crewNote(crew, quote.ms)} 공사 중 이 칸은 멈춥니다.`,
        "work",
      );
    }
    if (command.type === "expand") {
      const main = complexMain(s, b);
      if (main.owner !== "player")
        return fail("확보한 건물만 증축할 수 있습니다.");
      if (main.status !== "operating")
        return fail("운영 중인 건물만 증축할 수 있습니다.");
      if (needsRepair(main)) return fail("낡은 시설을 먼저 수리하세요.");
      const shelter = main.id === 0;
      if (main.project) return fail("이미 굴착 중입니다.");
      // 쉘터 굴착은 아래층 암반만 파므로 위층 칸 공사·운영과 상관없다
      if (!shelter && complexMembers(s, main).some((m) => m.rooms.some((r) => r.build)))
        return fail("칸 공사를 먼저 마치세요.");
      if (pendingAnnex(s, main))
        return fail("병합 공사가 예약된 건물입니다.");
      if (atMaxLevel(s, main))
        return fail(
          `최대 ${complexMaxLevel(s, main)}단계입니다.${complexMembers(s, main).length < GROWTH.maxComplex ? " 이웃 블록을 병합하면 더 높이 올릴 수 있습니다." : ""}`,
        );
      const quote = expandQuote(s, main),
        next = nextExpandLevel(main),
        need = expandRequirement(next),
        floor = shelter ? `지하 ${next - 1}층 굴착` : `${next}단계 증축`;
      if (need > 0 && !living(s).some((p) => constructionLevel(p) >= need))
        return fail(
          `${floor}에는 시공 숙련 ${need} 이상인 현장 책임자가 필요합니다. 칸 개발·복구·증축에 참여하면 숙련이 오릅니다.`,
        );
      const rule = jobEligibility(s, command);
      if (rule && !living(s).some(rule.test)) return fail(rule.reason);
      if (s.resources.materials < quote.materials)
        return fail(`증축 자재 ${quote.materials} 필요`);
      const crew = pickCrew(s, command.crew, quote.crew, need, rule?.test, rule?.reason);
      if (typeof crew === "string") return fail(crew);
      if (!crew.length) return fail("작업 인원을 1명 이상 배정하세요.");
      if (!hasForeman(crewPeople(s, { crew }), need))
        return fail(`${floor}에는 시공 숙련 ${need} 이상인 주민이 인원에 있어야 합니다.`);
      s.resources.materials -= quote.materials;
      // 쉘터는 굴착 중에도 운영한다(위층 칸 배치·생산·칸 공사 모두 그대로)
      if (!shelter) main.status = "restoring";
      main.progress = 0;
      main.project = {
        kind: "expand",
        target: null,
        workRequired: quote.work,
        paidMaterials: quote.materials,
        ...(need > 0 ? { foreman: need } : {}),
      };
      startJob(s, main.project, crew, quote.ms, now);
      log(
        s,
        shelter
          ? `${main.name} 지하 ${next - 1}층 암반 굴착 착수(칸 1개). 자재 -${quote.materials}.${crewNote(crew, quote.ms)} 굴착 중에도 쉘터 칸은 그대로 운영합니다.`
          : `${main.name} ${main.level + 1}단계 증축 착수. 자재 -${quote.materials}.${crewNote(crew, quote.ms)} 공사 중 단지 생산이 멈춥니다.`,
        "work",
        true,
      );
    }
    if (command.type === "merge") {
      const main = complexMain(s, b),
        t = s.buildings.find((x) => x.id === command.target);
      if (!t) return fail("병합할 건물을 찾을 수 없습니다.");
      const members = complexMembers(s, main);
      if (main.owner !== "player" || main.id === 0 || t.id === 0)
        return fail("쉘터는 병합할 수 없습니다.");
      if (members.includes(t)) return fail("이미 같은 단지입니다.");
      if (t.owner !== "player") return fail("확보한 건물만 병합할 수 있습니다.");
      if (main.status !== "operating" || t.status !== "operating")
        return fail("두 건물 모두 운영 중이어야 합니다.");
      if (needsRepair(main) || needsRepair(t)) return fail("두 건물 모두 수리를 마쳐야 병합할 수 있습니다.");
      if (!members.some((m) => adjacent(m, t)))
        return fail("단지에 맞닿은 건물만 병합할 수 있습니다.");
      if (t.annexOf !== null || s.buildings.some((x) => x.annexOf === t.id))
        return fail("이미 다른 단지에 속한 건물입니다.");
      if (pendingAnnex(s, t) || pendingAnnex(s, main))
        return fail("병합 공사가 예약된 건물입니다.");
      if (t.level > main.level)
        return fail(
          `${t.name}의 단계가 더 높습니다. 그 건물을 본관으로 삼아 병합하세요.`,
        );
      if (members.length >= GROWTH.maxComplex)
        return fail(`단지는 최대 ${GROWTH.maxComplex}동입니다.`);
      const quote = mergeQuote(s, main, t);
      if (s.resources.materials < quote.materials)
        return fail(`병합 자재 ${quote.materials} 필요`);
      const crew = pickCrew(s, command.crew, quote.crew);
      if (typeof crew === "string") return fail(crew);
      if (!crew.length) return fail("작업 인원을 1명 이상 배정하세요.");
      s.resources.materials -= quote.materials;
      main.status = "restoring";
      main.progress = 0;
      main.project = {
        kind: "merge",
        target: null,
        workRequired: quote.work,
        paidMaterials: quote.materials,
        annex: t.id,
      };
      startJob(s, main.project, crew, quote.ms, now);
      log(
        s,
        `${main.name}–${t.name} 연결동 공사 착수. 자재 -${quote.materials}.${crewNote(crew, quote.ms)} 별관의 칸은 시설 그대로 단지에 합쳐집니다. 공사 중 단지 생산이 멈춥니다.`,
        "work",
        true,
      );
    }
    if (command.type === "restore") {
      if (b.owner !== "player" || !(b.status === "secured" || (b.status === "operating" && needsRepair(b))))
        return fail("되찾은 뒤 아직 수리하지 않은 건물만 수리할 수 있습니다.");
      const quote = restoreQuote(b);
      if (s.resources.materials < quote.materials)
        return fail(`수리 자재 ${quote.materials} 필요`);
      const crew = pickCrew(s, command.crew, quote.crew);
      if (typeof crew === "string") return fail(crew);
      if (!crew.length) return fail("작업 인원을 1명 이상 배정하세요.");
      s.resources.materials -= quote.materials;
      b.status = "restoring";
      b.progress = 0;
      b.project = {
        kind: "restore",
        target: null,
        workRequired: quote.work,
        paidMaterials: quote.materials,
      };
      startJob(s, b.project, crew, quote.ms, now);
      log(
        s,
        `${b.name} 수리 착수. 자재 -${quote.materials}. 수리하는 동안 시설이 멈춥니다.${crewNote(crew, quote.ms)}`,
        "work",
        true,
      );
    }
    return { state: s };
  }
  return fail("알 수 없는 명령입니다.");
}

// 같은 요청 ID의 재시도는 비용·전투·외교를 다시 실행하지 않는다.
/**
 * 우리 영토에 맞닿은 미발견 건물은 저절로 드러난다(따로 탐색하지 않는다). 영토가 넓어질수록 안개가 걷힌다.
 * 드러난 건물은 지도에서 "새 구역 발견" 연출이 나온다(cityEvents). 상태를 직접 바꾼다.
 */
export function revealFrontier(s: GameState) {
  const found = s.buildings.filter((b) => b.status === "unknown" && reachable(s, b));
  for (const b of found) b.status = "discovered";
  if (found.length)
    log(
      s,
      `새 구역 발견: ${found
        .map((b) => `${b.name}(${b.owner ? (s.factions.find((f) => f.id === b.owner)?.name ?? "세력") : (gangAt(s, b) ? (GANGS[gangAt(s, b)!.id]?.name ?? "갱단") : "무주지")})`)
        .join(" · ")}`,
      "work",
    );
}
export function dispatch(source: GameState, command: Command): Result {
  if (
    command.id !== undefined &&
    (typeof command.id !== "string" || !command.id || command.id.length > 200)
  )
    return { state: source, error: "명령 ID가 올바르지 않습니다." };
  if (command.id && source.processedCommands.includes(command.id))
    return { state: source };
  const result = execute(source, command);
  if (result.error) return result;
  revealFrontier(result.state);
  result.state.revision = source.revision + 1;
  refreshAssignments(result.state);
  if (command.id)
    result.state.processedCommands = [
      ...source.processedCommands,
      command.id,
    ].slice(-256);
  return result;
}
/** 공사 예상 시간 문구(지금 배속 기준) */
const timeText = (s: GameState, q: { ms: number; crew: number }, crew?: string[]) => {
  const ms = q.ms / jobSpeed(s);
  return crew?.length
    ? `${crew.length}명 약 ${formatDuration(ms / crewFactor(crew.length))}`
    : `1명 ${formatDuration(ms)} ~ ${q.crew}명 ${formatDuration(ms / crewFactor(q.crew))}`;
};
/** 진행 중인 공사의 배정 한도 */
export function jobCrewLimit(s: GameState, ref: JobRef) {
  const b = ref.building;
  if (ref.kind === "room" && ref.room !== undefined)
    return roomQuote(b, ref.room, (ref.job as { target: Facility }).target).crew;
  if (ref.kind === "expand") return expandQuote(s, b).crew;
  if (ref.kind === "merge") return mergeQuote(s, b).crew;
  return restoreQuote(b).crew;
}
/** 공사를 시작하는 명령에 필요한 현장 책임자의 시공 숙련(증축·굴착만, 그 밖에는 0) */
export function jobForemanNeed(s: GameState, command: Command) {
  if (command.type !== "expand") return 0;
  const b = s.buildings[command.building];
  return b ? expandRequirement(nextExpandLevel(complexMain(s, b))) : 0;
}
/** 공사를 시작하는 명령의 1명 기준 시간과 배정 한도(공사 명령이 아니면 null) */
/**
 * 지금 이 건물의 칸을 개발·재개발·업그레이드할 수 없는 이유(할 수 있으면 null).
 * 굴착·증축·병합 공사 중에는 단지 칸 공사를 할 수 없다(공사가 끝나면 다시 된다).
 */
export function roomWorkBlocker(s: GameState, b: Building): string | null {
  if (b.owner !== "player") return "우리 건물의 칸만 개발할 수 있습니다.";
  const main = complexMain(s, b),
    kind = main.project?.kind ?? (b.project?.kind as string | undefined);
  if (main.status === "restoring" || b.status === "restoring") {
    if (kind === "expand")
      return `${main.id === 0 ? "굴착" : "증축"} 공사 중에는 칸을 개발할 수 없습니다. 공사가 끝나면 다시 할 수 있습니다.`;
    if (kind === "merge") return "병합 공사 중에는 칸을 개발할 수 없습니다. 공사가 끝나면 다시 할 수 있습니다.";
    return "건물 수리가 끝나야 칸을 개발할 수 있습니다.";
  }
  if (b.status !== "operating") return "건물을 확보하고 수리해야 칸을 개발할 수 있습니다.";
  if (needsRepair(main)) return "낡은 시설을 수리해야 칸을 개발할 수 있습니다.";
  return null;
}
/**
 * 시설 선행 조건. 지을 수 없으면 이유, 지을 수 있으면 null.
 * 수경 농장은 물을 대야 하므로 우리 건물 어딘가에 완공된 정수 시설이 1개 있어야 한다
 * (지금 이 칸을 바꾸는 경우 이 칸의 정수 시설은 세지 않는다).
 */
export function facilityPrerequisite(
  s: GameState,
  building: number,
  room: number,
  facility: Facility,
): string | null {
  // 화학 창고·술집은 증류 노트(대학 도서관·종합병원 탐사)가 있어야 짓고, 술집은 완공된 화학 창고도 있어야 한다
  if (facility === "chemlab" || facility === "tavern") {
    if (!hasNote(s)) return "증류 노트가 필요합니다. 대학 도서관·종합병원을 탐사하면 찾을 수 있습니다(상단 탐사).";
    if (facility === "chemlab") return null;
    const hasLab = s.buildings.some(
      (b) =>
        b.owner === "player" &&
        b.status === "operating" &&
        b.rooms.some((r, i) => r.facility === "chemlab" && !r.build && !(b.id === building && i === room)),
    );
    return hasLab ? null : "화학 창고를 먼저 1개 지어야 술집을 지을 수 있습니다(술은 거기서 만든다).";
  }
  if (facility !== "farm") return null;
  const hasPump = s.buildings.some(
    (b) =>
      b.owner === "player" &&
      b.status === "operating" &&
      b.rooms.some(
        (r, i) =>
          r.facility === "pump" && !r.build && !(b.id === building && i === room),
      ),
  );
  return hasPump ? null : "정수 시설을 먼저 1개 지어야 수경 농장을 지을 수 있습니다.";
}
export function jobQuote(s: GameState, command: Command) {
  const b = "building" in command ? s.buildings[command.building] : undefined;
  if (!b) return null;
  if (command.type === "restore") return restoreQuote(b);
  if (command.type === "room")
    return b.rooms[command.room] ? roomQuote(b, command.room, command.facility) : null;
  if (command.type === "expand") return expandQuote(s, complexMain(s, b));
  if (command.type === "merge")
    return mergeQuote(s, complexMain(s, b), s.buildings.find((x) => x.id === command.target));
  if (command.type === "upgrade") return upgradeQuote(b, command.room);
  return null;
}
export function actionInfo(s: GameState, command: Command) {
  const result = execute(s, command);
  let cost = "즉시 · 비용 없음";
  if (command.type === "secure")
    cost = `턴제 전투 · 식량 한 명당 ${ACTIONS.battleFoodPerPerson}, 패배해도 보급 소모·부상 위험`;
  if (command.type === "negotiate") {
    const b = s.buildings[command.building];
    const g = b ? gangAt(s, b) : null;
    cost = `맞굴림 · 식량·식수 각각 ${(b?.owner ? ACTIONS.factionSupply : ACTIONS.neutralSupply) * (b && gangLeadersAt(s, b).length ? 2 : 1)}, 결렬 시 절반${g && b && b.id !== g.hq ? ` · 성공하면 생산 ${Math.round(LIBERATION.tributeShare * 100)}% 상납(갱단이 무너질 때까지)` : ""}`;
  }
  if (command.type === "gift") cost = `즉시 · 선호 자원 ${ACTIONS.gift}`;
  if (command.type === "trade")
    cost = `즉시 · 선호 자원 ${ACTIONS.tradeCost}, 교역품 ${ACTIONS.tradeReturn}`;
  if (command.type === "recognition")
    cost = `즉시 · 자재 ${ACTIONS.recognitionCost}`;
  if (command.type === "equipment")
    cost = `즉시 · 자재 ${s.equipment * ACTIONS.equipmentCost}`;
  if (command.type === "restore") {
    const b = s.buildings[command.building];
    if (b) {
      const q = restoreQuote(b);
      const open = roomSlots(b) - b.rooms.filter((r) => r.facility).length;
      cost = `자재 ${q.materials} 선납 · ${timeText(s, q, command.crew)} · ${needsRepair(b) ? "수리 중 시설 멈춤 · 완료 후 효율 100%, " : "완료 후 "}빈 칸 ${open}개`;
    }
  }
  if (command.type === "room") {
    const b = s.buildings[command.building];
    if (b?.rooms[command.room]) {
      const q = roomQuote(b, command.room, command.facility);
      cost = `자재 ${q.materials} 선납 · ${timeText(s, q, command.crew)} · 적합 ×${q.fit.toFixed(2)}`;
    }
  }
  if (command.type === "upgrade") {
    const b = s.buildings[command.building],
      q = b ? upgradeQuote(b, command.room) : null;
    if (q) cost = `자재 ${q.materials} · 부품 ${q.parts} 선납 · ${timeText(s, q, command.crew)} · ${q.next}단계`;
  }
  if (command.type === "expedition") {
    const n = command.people?.length || 1;
    cost = `식량 ${EXPEDITION.food * n} · 식수 ${EXPEDITION.water * n}`;
  }
  if (command.type === "expand" || command.type === "merge") {
    const b = s.buildings[command.building];
    if (b) {
      const main = complexMain(s, b),
        q =
          command.type === "expand"
            ? expandQuote(s, main)
            : mergeQuote(
                s,
                main,
                s.buildings.find(
                  (x) => "target" in command && x.id === command.target,
                ),
              );
      const need = jobForemanNeed(s, command);
      cost = `자재 ${q.materials} 선납 · ${timeText(s, q, command.crew)}${need ? ` · 시공 ${need} 책임자 필요` : ""}${main.id === 0 && command.type === "expand" ? " · 완료 후 빈 칸 +1 · 굴착 중에도 운영" : " · 공사 중 생산 중단"}`;
    }
  }
  return { allowed: !result.error, reason: result.error ?? "", cost };
}
export { serialize, deserialize } from "./save";
export { newGame };
