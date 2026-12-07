// v1 이관과 저장 경계 검증. 브라우저 I/O는 storage.ts에만 둔다.
import { advance, syncGangs, tickWork } from "./engine";
import { initGangs } from "./gangs";
import {
  adjacent,
  buildingTraits,
  BUILDING_TYPES,
  complexMaxLevel,
  atMaxLevel,
  expandQuote,
  mergeQuote,
  restoreQuote,
  roomQuote,
  roomSlots,
  bestOldFacility,
  originalDistrict,
  syncFacility,
} from "./buildings";
import { CONSTRUCTION, GROWTH, LIBERATION, ROOMS } from "./config";
import { JOBS, rosterById } from "./roster";
import { SITES } from "./sites";
import { genderFor } from "./data";
import { BACKGROUNDS, MAPS, TRAITS } from "./origins";
import { DEFAULT_PRIORITIES, RESOURCES, TIME } from "./config";
import { offlineElapsed } from "./time";
import { settleOffline } from "./jobs";
import { blankReign, needHarm, REIGN_COUNTS } from "./reign";
import type { Assignment, GameState, JobCrew, ResidentLookChoice, Resource, Stock } from "./model";
const roles = ["farmer", "engineer", "scavenger", "guard"],
  facilities = ["farm", "pump", "generator", "workshop", "housing", "barracks", "tavern", "chemlab"],
  statuses = ["unknown", "discovered", "secured", "restoring", "operating"],
  categories = ["system", "work", "combat", "diplomacy"];
function valid(
  condition: unknown,
  message = "저장 데이터가 손상되었습니다.",
): asserts condition {
  if (!condition) throw new Error(message);
}
function num(n: unknown, min = 0, max = 1e9) {
  return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
}
function integer(n: unknown, min = 0, max = 1e9) {
  return num(n, min, max) && Number.isInteger(n);
}
function text(s: unknown, max = 2000) {
  return typeof s === "string" && s.length <= max;
}
const bool = (v: unknown) => typeof v === "boolean";
export function hashText(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}
export function serialize(s: GameState, now = Date.now()) {
  valid(num(now, 0, 1e15), "저장 시각이 올바르지 않습니다.");
  return JSON.stringify({ ...s, lastSavedAt: now });
}
export function decodeSave(raw: string): GameState {
  valid(
    typeof raw === "string" && raw.length <= 2_000_000,
    "저장 파일 크기 또는 형식이 올바르지 않습니다.",
  );
  const candidate: unknown = JSON.parse(raw);
  valid(candidate && typeof candidate === "object");
  // 아래 모든 필드를 검증하기 전에는 이 객체를 시뮬레이션에 전달하지 않는다.
  const s = candidate as GameState;
  const version = (candidate as { version: unknown }).version;
  valid(version === 1 || version === 2, "지원하지 않는 저장 버전입니다.");
  valid(
    Array.isArray(s.people) &&
      s.people.length > 0 &&
      s.people.length <= 5000 &&
      s.people.every((p) => p && typeof p === "object"),
  );
  valid(
    Array.isArray(s.buildings) &&
      s.buildings.length === 20 &&
      s.buildings.every((b) => b && typeof b === "object"),
  );
  valid(
    Array.isArray(s.factions) &&
      s.factions.length === 3 &&
      s.factions.every((f) => f && typeof f === "object"),
  );
  valid(
    s.resources &&
      typeof s.resources === "object" &&
      RESOURCES.every((k) => num(s.resources[k], 0, 1e6)),
  );
  valid(
    integer(s.hour) &&
      integer(s.seed, 0, 0xffffffff) &&
      num(s.lastSavedAt, 0, 1e15) &&
      integer(s.nextLog),
  );
  valid(
    [s.pendingSuccession, s.ended, s.expeditionLeader].every(bool) &&
      !(s.ended && s.pendingSuccession),
  );
  valid(
    integer(s.partySize, 1, 6) &&
      integer(s.equipment, 1, 4) &&
      ["balanced", "ration", "salvage"].includes(s.policy) &&
      ["commoner", "baron"].includes(s.title),
  );
  // 성별 이전의 저장: 처음 주민은 정해 둔 목록, 이주민은 번갈아. 작업장·생활실 지정이 없던 저장은 비워 둔다.
  s.people.forEach((p, i) => {
    if (!p || typeof p !== "object") return;
    if (p.gender === undefined) p.gender = genderFor(String(p.id), i);
    if (p.workplace === undefined) p.workplace = null;
    if (p.home === undefined) p.home = null;
    if (p.trait === undefined) p.trait = null;
    if (p.look === undefined) p.look = null;
    // 시공 숙련 이전의 저장: 기술자는 0.5, 그 밖은 0에서 시작
    if (p.construction === undefined)
      p.construction = p.role === "engineer" ? 0.5 : 0;
  });
  // 없어진 직업(예: 2026-12-07 지하 격투사 삭제): 명부 사람은 지금 명부의 직업으로, 아니면 직업 없음(게임 역할로 대신)
  const fixJob = (x: { id?: unknown; job?: unknown }) => {
    if (!x || typeof x !== "object" || typeof x.job !== "string" || x.job in JOBS) return;
    const now = rosterById(String(x.id))?.job;
    if (now) x.job = now;
    else delete x.job;
  };
  s.people.forEach(fixJob);
  if (Array.isArray(s.visitors)) s.visitors.forEach(fixJob);
  // 시작 화면 이전의 저장: 기본맵 1, 출신 배경 없음. 방문자 특성은 없음으로 둔다.
  if (s.mapId === undefined) s.mapId = "basic-1";
  if (s.background === undefined) s.background = null;
  valid(s.mapId in MAPS && (s.background === null || s.background in BACKGROUNDS));
  // 출신 배경은 주민 개인 항목이다. 옛 저장의 공동체 배경은 그때 지도자(첫 지도자)의 배경으로 옮긴다.
  s.people.forEach((p) => {
    if (p && typeof p === "object" && p.background === undefined) p.background = null;
  });
  if (s.background) {
    const leader = s.people.find((p) => p.id === s.leader) ?? s.people.find((p) => p.id === "p0");
    if (leader && !leader.background) leader.background = s.background;
    s.background = null;
  }
  if (Array.isArray(s.visitors))
    s.visitors.forEach((v) => {
      if (v && typeof v === "object" && v.background === undefined) v.background = null;
    });
  const backgroundOk = (b: unknown) => b === null || (typeof b === "string" && b in BACKGROUNDS);
  valid(
    s.people.every((p) => backgroundOk(p.background)) &&
      (!Array.isArray(s.visitors) || s.visitors.every((v) => backgroundOk(v?.background ?? null))),
  );
  // 방문자 한 명(visitor)만 받던 저장은 대기열(visitors)로 옮긴다.
  const legacy = s as GameState & { visitor?: GameState["visitors"][number] | null };
  if (s.visitors === undefined)
    s.visitors = legacy.visitor ? [legacy.visitor] : [];
  delete legacy.visitor;
  if (Array.isArray(s.visitors))
    s.visitors.forEach((v) => {
      if (v && typeof v === "object" && v.trait === undefined) v.trait = null;
      if (v && typeof v === "object" && v.construction === undefined)
        v.construction = v.role === "engineer" ? 0.5 : 0;
    });
  // 운영 중 사건 이전의 저장: 사건 없음
  if (s.incidents === undefined) s.incidents = [];
  if (s.nextIncident === undefined) s.nextIncident = 1;
  valid(
    integer(s.nextIncident, 1) &&
      Array.isArray(s.incidents) &&
      s.incidents.length <= 50 &&
      s.incidents.every(
        (i) =>
          i &&
          typeof i === "object" &&
          integer(i.id, 1) &&
          i.id < s.nextIncident &&
          ["breakdown", "patched", "flood", "sealed"].includes(i.kind) &&
          integer(i.building, 0, 19) &&
          integer(i.room, 0, 200) &&
          num(i.since, 0, 1e9) &&
          (i.until === undefined || num(i.until, 0, 1e9)),
      ),
  );
  // 업그레이드·탐사 이전의 저장: 부품·설계도·탐사 없음
  if (s.parts === undefined) s.parts = 0;
  if (s.blueprints === undefined) s.blueprints = [];
  if (s.expeditions === undefined) s.expeditions = [];
  if (s.nextExpedition === undefined) s.nextExpedition = 1;
  if (s.scavenged === undefined) s.scavenged = Array(20).fill(0);
  valid(
    num(s.parts, 0, 1e6) &&
      Array.isArray(s.blueprints) &&
      new Set(s.blueprints).size === s.blueprints.length &&
      s.blueprints.every((f) => facilities.includes(f)) &&
      integer(s.nextExpedition, 1) &&
      Array.isArray(s.scavenged) &&
      s.scavenged.length === 20 &&
      s.scavenged.every((n) => integer(n, 0, 1e6)) &&
      Array.isArray(s.expeditions) &&
      s.expeditions.length <= 20 &&
      s.expeditions.every(
        (e) =>
          e &&
          typeof e === "object" &&
          integer(e.id, 1) &&
          e.id < s.nextExpedition &&
          ((typeof e.site === "string" && SITES.some((x) => x.id === e.site)) ||
            (e.site === undefined && integer(e.building, 0, 19))) &&
          Array.isArray(e.people) &&
          e.people.length >= 1 &&
          e.people.length <= 6 &&
          e.people.every((id) => typeof id === "string" && s.people.some((p) => p.id === id)) &&
          num(e.departed, 0, 1e9) &&
          num(e.returns, 0, 1e9),
      ),
  );
  // 세력 의뢰 이전의 저장: 의뢰 없음. 술집 게시판 이전의 저장: 세력이 직접 보낸 '아직 안 받은' 의뢰는 버리고, 받은 것만 이어 간다.
  if (s.requests === undefined) s.requests = [];
  if (s.nextRequest === undefined) s.nextRequest = 1;
  if (s.board === undefined) {
    s.board = [];
    if (Array.isArray(s.requests)) s.requests = s.requests.filter((r) => r && r.accepted);
  }
  if (s.boardDay === undefined) s.boardDay = -1;
  if (s.fixerRep === undefined) s.fixerRep = 0;
  // 업적·사망 원인 기록 이전의 저장: 지금부터 센다(그 전 업적은 기록 없음), 위독 경고 없음
  if (s.reign === undefined) s.reign = { ...blankReign(0), trackedFrom: num(s.hour, 0, 1e9) ? s.hour : 0 };
  if (s.crisis === undefined) s.crisis = null;
  if (s.reign && typeof s.reign === "object" && s.reign.departed === undefined) s.reign.departed = 0;
  // 기록 이전에 죽은 주민: 남은 굶주림·갈증 수치로 원인만 추정한다(시각은 모름)
  if (Array.isArray(s.people))
    for (const p of s.people)
      if (p && p.alive === false && p.death === undefined && p.departed === undefined)
        p.death = { cause: needHarm(p) ?? "unknown" };
  // 예전에는 전원이 죽어도 계승을 기다렸다: 이을 사람이 없으면 전멸로 끝낸다
  if (s.pendingSuccession && Array.isArray(s.people) && !s.people.some((p) => p?.alive)) {
    s.pendingSuccession = false;
    s.ended = true;
  }
  // 증류 노트·합성 알코올 이전의 저장: 물건 없음, 알코올 0. 술집 설계도를 얻어 두었으면 증류 노트로 바꿔 준다
  if (s.items === undefined) s.items = [];
  if (s.reports === undefined) s.reports = [];
  if (s.siteVisits === undefined) s.siteVisits = {};
  valid(
    !!s.siteVisits &&
      typeof s.siteVisits === "object" &&
      !Array.isArray(s.siteVisits) &&
      Object.entries(s.siteVisits).every(
        ([id, v]) => SITES.some((x) => x.id === id) && !!v && integer(v.n, 0, 1e6) && num(v.at, 0, 1e9),
      ),
  );
  const short = (t: unknown) => typeof t === "string" && t.length <= 300;
  valid(
    Array.isArray(s.reports) &&
      s.reports.length <= 20 &&
      s.reports.every(
        (r) =>
          r &&
          typeof r === "object" &&
          integer(r.id, 1) &&
          (r.kind === "expedition" || r.kind === "dispatch") &&
          num(r.hour, 0, 1e9) &&
          short(r.place) &&
          (r.site === undefined || short(r.site)) &&
          Array.isArray(r.people) &&
          r.people.length <= 10 &&
          r.people.every(short) &&
          Array.isArray(r.found) &&
          r.found.length <= 10 &&
          r.found.every(short) &&
          Array.isArray(r.hurt) &&
          r.hurt.length <= 10 &&
          r.hurt.every(short) &&
          (r.note === undefined || short(r.note)),
      ),
  );
  if (s.alcohol === undefined) s.alcohol = 0;
  if (Array.isArray(s.blueprints) && (s.blueprints as string[]).includes("tavern")) {
    s.blueprints = s.blueprints.filter((f) => f !== "tavern");
    if (Array.isArray(s.items) && !s.items.includes("distill-note")) s.items.push("distill-note");
  }
  valid(
    Array.isArray(s.items) &&
      s.items.length <= 50 &&
      s.items.every((i) => typeof i === "string" && i.length > 0 && i.length <= 50) &&
      num(s.alcohol, 0, 1e6),
  );
  const contractOk = (r: GameState["requests"][number]) =>
    r &&
    typeof r === "object" &&
    integer(r.id, 1) &&
    r.id < s.nextRequest &&
    s.factions.some((f) => f.id === r.faction) &&
    (r.kind === undefined || r.kind === "deliver" || r.kind === "dispatch") &&
    RESOURCES.includes(r.resource) &&
    num(r.amount, 1, 1e6) &&
    (r.kind !== "dispatch" ||
      (roles.includes(r.role as string) &&
        integer(r.count, 1, 6) &&
        num(r.hours, 1, 1000) &&
        (r.people === undefined ||
          (Array.isArray(r.people) && r.people.every((id) => s.people.some((p) => p.id === id)))) &&
        (r.returns === undefined || num(r.returns, 0, 1e9)))) &&
    !!r.reward &&
    ["parts", "blueprint", "materials", "relation"].includes(r.reward.kind) &&
    num(r.reward.amount, 0, 1e6) &&
    (r.reward.facility === undefined || facilities.includes(r.reward.facility)) &&
    num(r.posted, 0, 1e9) &&
    num(r.expires, 0, 1e9) &&
    bool(r.accepted) &&
    (r.deadline === undefined || num(r.deadline, 0, 1e9)) &&
    (r.warned === undefined || bool(r.warned));
  valid(
    integer(s.nextRequest, 1) &&
      Array.isArray(s.requests) &&
      s.requests.length <= 10 &&
      s.requests.every(contractOk) &&
      Array.isArray(s.board) &&
      s.board.length <= 10 &&
      s.board.every((r) => contractOk(r) && !r.accepted) &&
      Number.isInteger(s.boardDay) &&
      s.boardDay >= -1 &&
      num(s.fixerRep, 0, 1e6),
  );
  const traitOk = (t: unknown) => t === null || (typeof t === "string" && t in TRAITS);
  const lookOk = (l: unknown) =>
    l === null ||
    (!!l &&
      typeof l === "object" &&
      integer((l as ResidentLookChoice).skin, 0, 3) &&
      integer((l as ResidentLookChoice).hair, 0, 6) &&
      ["long", "ponytail", "bob", "short", "crop", "swept"].includes((l as ResidentLookChoice).style));
  valid(s.people.every((p) => traitOk(p.trait) && lookOk(p.look)));
  // 명부 정보(직업·나라·안드로이드)는 없어도 된다
  const rosterOk = (x: { job?: unknown; nation?: unknown; android?: unknown }) =>
    (x.job === undefined || (typeof x.job === "string" && x.job in JOBS)) &&
    (x.nation === undefined || text(x.nation, 30)) &&
    (x.android === undefined || bool(x.android));
  valid(s.people.every(rosterOk));
  valid(!Array.isArray(s.visitors) || s.visitors.every((v) => !v || (rosterOk(v) && (v.look === undefined || v.look === null || lookOk(v.look)))));
  // 작업 숙련(없으면 0): 분야 이름과 0~5 값만
  valid(
    s.people.every(
      (p) =>
        p.mastery === undefined ||
        (!!p.mastery &&
          typeof p.mastery === "object" &&
          Object.entries(p.mastery).every(
            ([k, v]) => ["food", "water", "power", "materials", "guard"].includes(k) && num(v, 0, 5),
          )),
    ),
  );
  const roomRef = (r: unknown) =>
    r === null ||
    (!!r &&
      typeof r === "object" &&
      integer((r as { building: unknown }).building, 0, 19) &&
      integer((r as { room: unknown }).room, 0, 200));
  valid(s.people.every((p) => roomRef(p.workplace) && roomRef(p.home)));
  valid(
    Array.isArray(s.visitors) &&
      s.visitors.length <= 10 &&
      new Set(s.visitors.map((v) => v?.id)).size === s.visitors.length &&
      s.visitors.every(
        (v) =>
          v &&
          typeof v === "object" &&
          text(v.id, 100) &&
          v.id.length > 0 &&
          !s.people.some((p) => p.id === v.id) &&
          text(v.name, 100) &&
          (v.gender === "female" || v.gender === "male") &&
          roles.includes(v.role) &&
          num(v.skill, 0.1, 10) &&
          num(v.construction, 0, CONSTRUCTION.maxLevel) &&
          traitOk(v.trait) &&
          text(v.story, 500) &&
          num(v.arrived, 0, 1e9) &&
          num(v.leaves, 0, 1e9) &&
          (v.from === undefined || integer(v.from, 1, 19)) &&
          (v.onSite === undefined || v.onSite === "battle" || v.onSite === "negotiate"),
      ),
  );
  valid(
    s.people.every(
      (p) =>
        text(p.id, 100) &&
        p.id.length > 0 &&
        text(p.name, 100) &&
        roles.includes(p.role) &&
        (p.gender === "female" || p.gender === "male") &&
        num(p.skill, 0.1, 10) &&
        num(p.construction, 0, CONSTRUCTION.maxLevel) &&
        [p.morale, p.health, p.hunger, p.thirst, p.injury].every((v) =>
          num(v, 0, 100),
        ) &&
        bool(p.alive) &&
        text(p.task) &&
        (!p.alive ? p.health === 0 || p.departed !== undefined : true),
    ),
  );
  valid(new Set(s.people.map((p) => p.id)).size === s.people.length);
  const causes = ["hunger", "thirst", "battle", "unknown"];
  valid(
    s.people.every(
      (p) =>
        p.death === undefined ||
        (!p.alive &&
          !!p.death &&
          typeof p.death === "object" &&
          (p.death.hour === undefined || num(p.death.hour, 0, 1e9)) &&
          causes.includes(p.death.cause) &&
          (p.death.place === undefined || text(p.death.place, 100))),
    ),
  );
  valid(
    s.people.every(
      (p) =>
        p.departed === undefined ||
        (!p.alive &&
          p.death === undefined &&
          !!p.departed &&
          typeof p.departed === "object" &&
          num(p.departed.hour, 0, 1e9) &&
          num(p.departed.food, 0, 1e6) &&
          num(p.departed.water, 0, 1e6)),
    ),
  );
  valid(
    !!s.reign &&
      typeof s.reign === "object" &&
      num(s.reign.since, 0, 1e9) &&
      (s.reign.trackedFrom === undefined || num(s.reign.trackedFrom, 0, 1e9)) &&
      REIGN_COUNTS.every((k) => integer(s.reign[k], 0, 1e9)),
  );
  valid(
    s.crisis === null ||
      (!!s.crisis &&
        typeof s.crisis === "object" &&
        s.people.some((p) => p.id === s.crisis!.person) &&
        causes.includes(s.crisis.cause) &&
        num(s.crisis.hour, 0, 1e9)),
  );
  const leader = s.people.find((p) => p.id === s.leader);
  valid(leader && (leader.alive || s.pendingSuccession || s.ended));
  valid(!s.pendingSuccession || !leader.alive);
  valid(
    s.successor === null ||
      s.people.some((p) => p.id === s.successor && p.id !== s.leader),
  );
  valid(
    s.factions.every(
      (f) =>
        ["bridge", "tower", "iron"].includes(f.id) &&
        text(f.name, 100) &&
        text(f.leader, 100) &&
        text(f.title, 100) &&
        /^#[a-fA-F0-9]{6}$/.test(f.color) &&
        num(f.relation, -100, 100) &&
        RESOURCES.includes(f.resource) &&
        text(f.interest),
    ),
  );
  valid(new Set(s.factions.map((f) => f.id)).size === 3);
  valid(
    s.contract === null ||
      (s.contract &&
        s.title === "baron" &&
        s.factions.some((f) => f.id === s.contract!.patron) &&
        [s.contract.allegiance, s.contract.tax, s.contract.military].every(
          bool,
        )),
  );
  valid(s.title !== "baron" || s.contract !== null);
  for (const f of s.factions) {
    if (version === 1 && f.recognized === undefined) f.recognized = [];
    valid(
      Array.isArray(f.recognized) &&
        f.recognized.every((id) => integer(id, 0, 19)),
    );
  }
  valid(
    s.buildings.every(
      (b, i) =>
        b.id === i &&
        b.x === i % 5 &&
        b.y === Math.floor(i / 5) &&
        text(b.name, 100) &&
        statuses.includes(b.status) &&
        (b.owner === null ||
          b.owner === "player" ||
          s.factions.some((f) => f.id === b.owner)) &&
        (b.facility === null || facilities.includes(b.facility)) &&
        num(b.danger, 0, 1e6) &&
        num(b.terrain, 0.1, 10) &&
        num(b.cost, 0, 1e6) &&
        num(b.loot, 0, 1e6) &&
        num(b.progress, 0, 100) &&
        (b.locals === undefined ||
          (!!b.locals && integer(b.locals.count, 0, 20) && num(b.locals.trust, 0, 100))) &&
        (b.condition === undefined || num(b.condition, 0, 1)) &&
        (b.scars === undefined || b.scars === "battle" || b.scars === "negotiate") &&
        (b.tribute === undefined ||
          (!!b.tribute && text(b.tribute.gang, 60) && num(b.tribute.share, 0, 1))) &&
        (b.oldFacility === undefined || b.oldFacility === null || facilities.includes(b.oldFacility)),
    ),
  );
  valid(
    s.buildings.every(
      (b) =>
        (!["secured", "restoring", "operating"].includes(b.status) ||
          b.owner === "player") &&
        (b.owner !== "player" ||
          !["unknown", "discovered"].includes(b.status)) &&
        true,
    ),
  );
  valid(
    s.buildings[0].owner === "player" &&
      (s.buildings[0].status === "operating" ||
        (s.buildings[0].status === "restoring" &&
          s.buildings[0].project?.kind === "expand")) &&
      s.buildings[0].facility === "housing",
  );
  valid(
    Array.isArray(s.logs) &&
      s.logs.length <= 100 &&
      s.logs.every(
        (l) =>
          l &&
          integer(l.id) &&
          l.id < s.nextLog &&
          integer(l.hour, 0, s.hour) &&
          categories.includes(l.category) &&
          text(l.text) &&
          (l.important === undefined || bool(l.important)),
      ),
  );
  valid(new Set(s.logs.map((l) => l.id)).size === s.logs.length);
  valid(
    Array.isArray(s.battles) &&
      s.battles.length <= 10 &&
      s.battles.every(
        (b) =>
          b &&
          integer(b.hour, 0, s.hour) &&
          text(b.building, 100) &&
          num(b.strength, 0, 1e9) &&
          num(b.defense, 0, 1e9) &&
          num(b.roll, 0, 10) &&
          bool(b.won) &&
          Array.isArray(b.casualties) &&
          b.casualties.length <= 6 &&
          b.casualties.every((c) => text(c, 200)),
      ),
  );
  valid(s.offlineSummary === null || text(s.offlineSummary, 5000));
  if (version === 1) {
    s.version = 2;
    s.campaignId = `legacy-${s.seed}-${Math.trunc(s.lastSavedAt)}`;
    s.revision = 0;
    s.clock = { speed: 0, onlineRemainderMs: 0, offlineRemainderMs: 0 };
    s.priorities = { ...DEFAULT_PRIORITIES };
    s.processedCommands = [];
    s.warnings = [];
    s.people.forEach((p) => (p.assignment = null));
    s.buildings = s.buildings.map((b) => {
      const traits = buildingTraits(b.id);
      if (b.facility && !traits.allowedFacilities.includes(b.facility))
        traits.allowedFacilities.push(b.facility);
      return {
        ...b,
        ...traits,
        project:
          b.status === "restoring"
            ? {
                kind: "restore",
                target: b.facility!,
                workRequired: 100,
                paidMaterials: b.cost,
              }
            : null,
      };
    });
    // 칸은 아래 칸 이관이 v1 시설에서 채운다.
    s.buildings.forEach((b) => delete (b as { rooms?: unknown }).rooms);
    s.offlineSummary =
      "v1 저장을 v2로 이관했습니다. 기존 주민·영토·작위·복구 진행을 보존했습니다. 이전 속도 정보가 없어 안전하게 일시정지합니다.";
  }
  // 증축·병합 이전의 v2 저장은 1단계 독립 건물로 채운다.
  for (const b of s.buildings) {
    if (b.level === undefined) b.level = 1;
    if (b.annexOf === undefined) b.annexOf = null;
  }
  // 층마다 2칸으로 바뀌기 전의 저장(2 + 단계당 1칸)은 모자란 칸을 빈 칸으로 채운다.
  for (const b of s.buildings)
    if (
      Array.isArray(b.rooms) &&
      integer(b.level, 2, 50) &&
      b.rooms.length === 2 + (b.level - 1)
    )
      while (b.rooms.length < roomSlots(b))
        b.rooms.push({ facility: null, build: null });
  // 칸 이전의 저장: 운영 중이던 시설 건물은 그 시설 2칸 + 증축 단계만큼 빈 칸.
  if (s.buildings.some((b) => b.rooms === undefined)) {
    for (const b of s.buildings) {
      if (b.rooms !== undefined) continue;
      const restored =
        b.id !== 0 &&
        b.owner === "player" &&
        (b.status === "operating" ||
          (b.status === "restoring" && b.project?.kind !== "restore"));
      b.rooms = restored
        ? Array.from({ length: roomSlots(b) }, (_, i) => ({
            facility: i < 2 ? b.facility : null,
            build: null,
          }))
        : [];
      if (b.project && b.project.kind !== "convert" && b.project.kind !== "restore")
        b.project.target = null;
    }
    // 건물 단위 배정은 칸 단위로 다시 계산한다.
    s.people.forEach((p) => {
      if (p.assignment && p.assignment.building !== null && p.assignment.area !== "repair")
        p.assignment = null;
    });
  }
  // 되찾은 구역(원래 주민·낡은 시설) 이전의 저장: 발견 전·발견만 한 건물은 원래 주민과 낡은 시설을 정해 넣고,
  // 확보만 하고 복구 전이던 건물은 낡은 시설(협상 효율)로 돌린다. 원래 주민은 이미 지나간 일로 보고 0명.
  for (const b of s.buildings) {
    if (b.id === 0 || b.locals !== undefined) continue;
    if (b.status === "unknown" || b.status === "discovered") Object.assign(b, originalDistrict(b.id, b));
    else {
      if (b.status === "secured" && b.owner === "player" && Array.isArray(b.rooms) && !b.rooms.length) {
        const old = bestOldFacility(b);
        if (old) {
          b.status = "operating";
          b.rooms = [{ facility: old, build: null }];
          b.condition = LIBERATION.negotiateCondition;
          syncFacility(b);
        }
      }
      b.locals = { count: 0, trust: 0 };
    }
  }
  valid(
    s.scenes === undefined ||
      (Array.isArray(s.scenes) && s.scenes.length <= 100 && s.scenes.every((x) => text(x, 80))),
  );
  // 갱단 이전의 저장: 맵 정의로 갱단을 만들고, 이미 되찾은 비율만큼 행동대장을 등장시킨다.
  if (s.gangs === undefined) {
    s.gangs = initGangs(typeof s.mapId === "string" ? s.mapId : "basic-1");
    syncGangs(s);
  }
  valid(
    Array.isArray(s.gangs) &&
      s.gangs.length <= 10 &&
      s.gangs.every(
        (g) =>
          g &&
          text(g.id, 60) &&
          Array.isArray(g.territory) &&
          g.territory.every((id) => integer(id, 0, s.buildings.length - 1)) &&
          integer(g.hq, 0, s.buildings.length - 1) &&
          ["sealed", "active", "defeated", "surrendered"].includes(g.boss) &&
          Array.isArray(g.lieutenants) &&
          g.lieutenants.every(
            (l) =>
              l &&
              text(l.id, 60) &&
              ["waiting", "active", "defeated", "surrendered"].includes(l.status) &&
              (l.building === null || integer(l.building, 0, s.buildings.length - 1)),
          ),
      ),
  );
  // 구역 탐색 명령이 없어진 뒤: 우리 영토에 맞닿은 미발견 건물은 불러올 때 드러난다
  for (const b of s.buildings)
    if (b.status === "unknown" && s.buildings.some((o) => o.owner === "player" && Math.abs(o.x - b.x) + Math.abs(o.y - b.y) === 1))
      b.status = "discovered";
  // 쉘터가 고정 내부(칸 없음)이던 저장: 지금 단계만큼 빈 칸을 준다. 기존 기초 작업은 그대로다.
  const shelter = s.buildings[0];
  if (shelter && Array.isArray(shelter.rooms) && integer(shelter.level, 1, 50))
    while (shelter.rooms.length < roomSlots(shelter))
      shelter.rooms.push({ facility: null, build: null });
  valid(
    text(s.campaignId, 100) &&
      s.campaignId.length > 0 &&
      /^[a-zA-Z0-9_-]+$/.test(s.campaignId) &&
      integer(s.revision),
  );
  valid(
    s.clock &&
      [0, 1, 2, 4].includes(s.clock.speed) &&
      num(s.clock.onlineRemainderMs, 0, TIME.onlineHourMs - Number.EPSILON) &&
      num(s.clock.offlineRemainderMs, 0, TIME.offlineHourMs - Number.EPSILON),
  );
  valid(
    s.clock.onlineRemainderMs < TIME.onlineHourMs &&
      s.clock.offlineRemainderMs < TIME.offlineHourMs,
  );
  valid(!(s.ended || s.pendingSuccession) || s.clock.speed === 0);
  valid(
    s.priorities &&
      Object.keys(s.priorities).length === 6 &&
      Object.keys(DEFAULT_PRIORITIES).every((k) =>
        [0, 1, 2].includes(s.priorities[k as keyof typeof s.priorities]),
      ),
  );
  valid(
    Array.isArray(s.processedCommands) &&
      s.processedCommands.length <= 256 &&
      s.processedCommands.every((id) => text(id, 200) && id.length > 0) &&
      new Set(s.processedCommands).size === s.processedCommands.length,
  );
  valid(
    Array.isArray(s.warnings) &&
      s.warnings.length <= 100 &&
      s.warnings.every((w) => text(w)),
  );
  const assignmentValid = (a: Assignment | null) =>
    a === null ||
    (a &&
      Object.hasOwn(DEFAULT_PRIORITIES, a.area) &&
      (a.building === null || integer(a.building, 0, 19)) &&
      (a.building === null
        ? a.area !== "repair"
        : a.area === "repair"
          ? s.buildings[a.building].owner === "player" &&
            (s.buildings[a.building].status === "restoring" ||
              !!s.buildings[a.building].project ||
              (Array.isArray(s.buildings[a.building].rooms) &&
                s.buildings[a.building].rooms.some((r) => r?.build)))
          : s.buildings[a.building].owner === "player" &&
            s.buildings[a.building].status === "operating" &&
            integer(a.room, 0, 200) &&
            !!s.buildings[a.building].rooms?.[a.room!] &&
            !s.buildings[a.building].rooms[a.room!].build &&
            (
              {
                farm: "food",
                pump: "water",
                generator: "power",
                workshop: "materials",
                barracks: "guard",
              } as Record<string, string>
            )[s.buildings[a.building].rooms[a.room!].facility ?? ""] ===
              a.area));
  valid(
    s.people.every(
      (p) => assignmentValid(p.assignment) && (!p.assignment || p.alive),
    ),
  );
  // 술집 시설 이전의 저장: 모든 건물에 술집을 지을 수 있게(적합도 1)
  for (const b of s.buildings) {
    if (Array.isArray(b.allowedFacilities) && !b.allowedFacilities.includes("tavern"))
      b.allowedFacilities.push("tavern");
    if (b.suitability && typeof b.suitability === "object" && b.suitability.tavern === undefined)
      b.suitability.tavern = 1;
  }
  // 이전 저장: 쉘터 굴착 중이면 운영 중지 상태였다 → 굴착 중에도 운영한다
  if (s.buildings[0]?.status === "restoring" && s.buildings[0].project?.kind === "expand")
    s.buildings[0].status = "operating";
  for (const b of s.buildings) {
    valid(
      b.openRooms === undefined ||
        (b.id === 0 &&
          integer(b.openRooms, 1, 1000) &&
          Math.ceil(b.openRooms / ROOMS.base) === b.level),
    );
    valid(
      Object.hasOwn(BUILDING_TYPES, b.type) &&
        num(b.structure, 0, 100) &&
        num(b.repairDifficulty, 0.1, 10),
    );
    valid(
      Array.isArray(b.allowedFacilities) &&
        b.allowedFacilities.length > 0 &&
        b.allowedFacilities.every((f) => facilities.includes(f)) &&
        new Set(b.allowedFacilities).size === b.allowedFacilities.length,
    );
    valid(
      b.suitability &&
        facilities.every((f) =>
          num(b.suitability[f as keyof typeof b.suitability], 0.25, 2.5),
        ),
    );
    valid(
      b.effects &&
        num(b.effects.storage, 0, 500) &&
        num(b.effects.housing, 0, 10) &&
        num(b.effects.healing, 0, 5),
    );
    valid(!b.facility || b.allowedFacilities.includes(b.facility));
    // 칸: 복구를 마친 우리 건물만 단계만큼의 칸을 가진다.
    const hasRooms =
      b.owner === "player" &&
      (b.status === "operating" ||
        (b.status === "restoring" && b.project?.kind !== "restore"));
    // 되찾고 아직 수리하지 않은 건물(수리 중 포함)은 낡은 시설 칸 하나만 가진다.
    const oldOnly = b.owner === "player" && b.condition !== undefined && b.condition < 1 &&
      (b.status === "operating" || (b.status === "restoring" && b.project?.kind === "restore"));
    valid(
      Array.isArray(b.rooms) &&
        b.rooms.length === (oldOnly ? 1 : hasRooms ? roomSlots(b) : 0) &&
        b.rooms.every(
          (r) =>
            r &&
            (r.facility === null || b.allowedFacilities.includes(r.facility)) &&
            (r.level === undefined || (integer(r.level, 1, 3) && r.facility !== null)) &&
            (r.build === null ||
              (b.status === "operating" &&
                r.build &&
                b.allowedFacilities.includes(r.build.target) &&
                // 재개발은 다른 시설로, 업그레이드는 같은 시설의 다음 단계로
                (r.build.level === undefined
                  ? r.build.target !== r.facility
                  : r.build.target === r.facility && integer(r.build.level, 2, 3)) &&
                (r.build.paidParts === undefined || num(r.build.paidParts, 0, 1e6)) &&
                num(r.build.progress, 0, 100 - Number.EPSILON) &&
                num(r.build.workRequired, 1, 1e5) &&
                num(r.build.paidMaterials, 0, 1e6) &&
                jobFields(r.build))),
        ),
    );
    valid(
      integer(b.level, 1, 50) &&
        (b.annexOf !== null || b.level <= complexMaxLevel(s, b)),
    );
    if (b.annexOf !== null) {
      const main = s.buildings[b.annexOf];
      valid(
        integer(b.annexOf, 1, 19) &&
          b.id !== 0 &&
          b.annexOf !== b.id &&
          main.annexOf === null &&
          main.owner === "player" &&
          ["operating", "restoring"].includes(main.status) &&
          b.owner === "player" &&
          b.status === "operating" &&
          b.level === main.level,
      );
    }
    const annexes = s.buildings.filter((x) => x.annexOf === b.id);
    if (annexes.length) {
      // 단지는 본관에서 시작해 맞닿은 동으로 이어져야 한다.
      const linked = [b];
      for (let grew = true; grew; ) {
        grew = false;
        for (const a of annexes)
          if (!linked.includes(a) && linked.some((m) => adjacent(m, a))) {
            linked.push(a);
            grew = true;
          }
      }
      valid(
        linked.length === annexes.length + 1 &&
          linked.length <= GROWTH.maxComplex,
      );
    }
    if (b.status === "restoring" && b.project?.kind === "merge") {
      const t = s.buildings[b.project.annex as number];
      valid(
        integer(b.project.annex, 1, 19) &&
          b.annexOf === null &&
          t.owner === "player" &&
          t.status === "operating" &&
          t.annexOf === null &&
          t.id !== b.id &&
          t.level <= b.level &&
          [b, ...annexes].some((m) => adjacent(m, t)),
      );
    }
    if (b.status === "restoring" || (b.id === 0 && b.project?.kind === "expand"))
      valid(
        b.project &&
          ["restore", "convert", "expand", "merge"].includes(b.project.kind) &&
          (b.project.kind === "convert"
            ? b.project.target !== null
            : true) &&
          (b.project.target === null ||
            b.allowedFacilities.includes(b.project.target)) &&
          (b.project.kind === "merge" || b.project.annex === undefined) &&
          (b.project.foreman === undefined ||
            (b.project.kind === "expand" &&
              integer(b.project.foreman, 0, CONSTRUCTION.maxLevel))) &&
          (b.project.kind !== "expand" || !atMaxLevel(s, b)) &&
          num(b.project.workRequired, 1, 1e5) &&
          num(b.project.paidMaterials, 0, 1e6) &&
          jobFields(b.project) &&
          b.progress < 100,
      );
    else valid(b.project === null);
  }
  normalizeJobs(s);
  return s;
}
/** 실제 시간 공사의 인원·시간 필드(이전 저장에는 없다) */
function jobFields(job: Partial<JobCrew>) {
  return (
    (job.crew === undefined ||
      (Array.isArray(job.crew) &&
        job.crew.length <= 50 &&
        job.crew.every((id) => typeof id === "string" && id.length <= 200))) &&
    (job.durationMs === undefined || num(job.durationMs, 1, 1e11)) &&
    (job.tickedAt === undefined || num(job.tickedAt, 0, 1e15))
  );
}
/** 실제 시간 공사 이전의 저장: 진행률은 두고 인원 없이(배정하면 다시 시작) 시간만 채운다. */
function normalizeJobs(s: GameState) {
  for (const b of s.buildings) {
    if (b.project) {
      const q =
        b.project.kind === "expand"
          ? expandQuote(s, b)
          : b.project.kind === "merge"
            ? mergeQuote(s, b, s.buildings[b.project.annex as number])
            : restoreQuote(b);
      b.project.crew ??= [];
      b.project.durationMs ??= q.ms;
      b.project.tickedAt ??= s.lastSavedAt;
    }
    b.rooms.forEach((r, i) => {
      if (!r.build) return;
      r.build.crew ??= [];
      r.build.durationMs ??= roomQuote(b, i, r.build.target).ms;
      r.build.tickedAt ??= s.lastSavedAt;
    });
  }
}
export function deserialize(
  raw: string,
  now = Date.now(),
  options: { offline?: boolean; consumedThrough?: number } = {},
): GameState {
  valid(num(now, 0, 1e15));
  const s = decodeSave(raw);
  // 부재 중 공사는 배속과 상관없이 실제 시간(1배속)으로 진행한다(접속 중에만 배속을 따른다)
  if (options.offline !== false) settleOffline(s, now);
  if ((options.consumedThrough ?? 0) > s.lastSavedAt)
    s.clock.offlineRemainderMs = 0;
  const elapsed =
    options.offline === false
      ? { hours: 0, remainder: s.clock.offlineRemainderMs }
      : offlineElapsed(s, now, options.consumedThrough);
  // 공사는 실제 시간으로 진행하므로 부재 시간 상한 없이 지금까지 정산한다.
  const result = tickWork(elapsed.hours ? advance(s, elapsed.hours, true) : s, now);
  result.clock.offlineRemainderMs = elapsed.remainder;
  result.lastSavedAt = Math.max(s.lastSavedAt, now);
  if (elapsed.hours) {
    const change = RESOURCES.map(
      (k) =>
        `${({ food: "식량", water: "식수", power: "전력", materials: "자재" } as Record<Resource, string>)[k]} ${result.resources[k] - s.resources[k] >= 0 ? "+" : ""}${(result.resources[k] - s.resources[k]).toFixed(1)}`,
    ).join(", ");
    const complete = result.buildings
      .filter(
        (b, i) =>
          s.buildings[i].status === "restoring" && b.status === "operating",
      )
      .map((b) => b.name);
    result.offlineSummary = `부재 중 ${result.hour - s.hour}시간 진행 (상한 ${TIME.offlineLimit}시간). ${change}. 주민 ${result.people.filter((p) => p.alive).length - s.people.filter((p) => p.alive).length >= 0 ? "+" : ""}${result.people.filter((p) => p.alive).length - s.people.filter((p) => p.alive).length}명. 완료: ${complete.join(" · ") || "없음"}. 사망 방지·계약 정산 유예, 정치·계승 자동 결정 없음.`;
    result.logs.unshift({
      id: result.nextLog++,
      hour: result.hour,
      category: "system",
      text: result.offlineSummary,
      important: true,
    });
    result.logs = result.logs.slice(0, 100);
  }
  return result;
}
