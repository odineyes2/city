// 1시간의 작업·전력 배분과 경제 원장. 예측 화면과 실제 틱이 이 결과를 공유한다.
import { rationOut, type Fed } from "./needs";
import { FACILITIES, facilityName } from "./data";
import { expeditionPlace } from "./sites";
import { adjacencyFactor } from "./adjacency";
import { guardSeats, levelOutput, roomLevel } from "./progression";
import { INCIDENT_NAMES, incidentAt, incidentFactor, roomDown } from "./incidents";
import { foodFactor, outputFactor } from "./origins";
import { listJobs } from "./jobs";
import { clockHour, lightingFactor } from "./daytime";
import {
  ANDROID,
  ECONOMY,
  RESOURCES,
  ROLE_MISMATCH,
  WORK,
  WORK_NAMES,
  WORK_ROLES,
} from "./config";
import { chemistryFactor, chemistryOf, masteryFactor, type Chemistry } from "./residents";
import {
  buildingDisplayName,
  complexMain,
  complexMembers,
  growthOutput,
  isOperating,
  maintenanceFactor,
  storageCapacity,
} from "./buildings";
import type {
  Assignment,
  Building,
  Facility,
  GameState,
  Person,
  Resource,
  Stock,
  WorkArea,
} from "./model";
export const emptyStock = (): Stock => ({
  food: 0,
  water: 0,
  power: 0,
  materials: 0,
});
/** 되찾은 구역의 첫 칸(낡은 시설)은 원래 주민이 남아 있는 동안 그들이 돌린다. 전력·유지 자재 없이 손으로. */
export function localsWork(b: Building, room: number) {
  const facility = b.rooms[room]?.facility;
  return (
    room === 0 &&
    b.id !== 0 &&
    b.owner === "player" &&
    (b.locals?.count ?? 0) > 0 &&
    !!facility &&
    !!FACILITIES[facility].resource
  );
}
export function workerEfficiency(p: Person) {
  if (!p.alive || p.health < WORK.minHealth || p.injury >= WORK.maxInjury)
    return 0;
  // 안드로이드는 방전(hunger 칸을 쓴다)만큼 느려진다
  const charge = p.android ? 1 - (p.hunger / 100) * (1 - ANDROID.dischargedEfficiency) : 1;
  return charge * (
    Math.min(1, Math.max(WORK.minEfficiency, p.health / WORK.fullHealth)) *
    Math.min(
      1,
      Math.max(WORK.minEfficiency, 1 - (p.injury - WORK.fullInjury) / 100),
    )
  );
}
interface Task {
  area: WorkArea;
  building: number | null;
  room?: number;
  slots: number;
  rank: number;
  role: Person["role"];
}
/** 칸 하나의 한 시간 흐름 */
export interface RoomFlow {
  building: number;
  room: number;
  facility: Facility;
  worker: string | null;
  /** 첫 근무자 말고 더 선 사람(방위 초소는 단계만큼 경비가 선다) */
  extra: string[];
  /** 이 칸의 시간당 유지 자재(받지 못한 몫 포함) */
  materialDemand?: number;
  /** 화학 창고의 시간당 합성 알코올 */
  alcohol?: number;
  /** 우리 일꾼 대신 원래 주민이 돌리는 칸이면 그 건물 원래 주민 수 */
  locals?: number;
  output: Stock;
  efficiency: number;
  powerDemand: number;
  powerUsed: number;
  materialUsed: number;
  reason: string;
}
/** 단지(본관 id 기준) 전체 칸의 합계 */
export interface FacilityFlow {
  rooms: RoomFlow[];
  workers: string[];
  output: Stock;
  efficiency: number;
  powerDemand: number;
  powerUsed: number;
  materialUsed: number;
  reason: string;
}
export interface EconomyFlow {
  production: Stock;
  consumption: Stock;
  livingConsumption: Stock;
  facilityConsumption: Stock;
  demand: Stock;
  net: Stock;
  delta: Stock;
  overflow: Stock;
  unmet: Stock;
  jobs: Record<string, string>;
  assignments: Record<string, Assignment | null>;
  builders: Person[];
  facilities: Record<number, FacilityFlow>;
  warnings: string[];
  /** 갱단에 상납한 시간당 생산(협상으로 넘겨받은 건물) */
  tribute: Stock;
  /** 생활 전력 + 밤 조명 수요(쉘터·시설 없는 건물의 불빛 기준) */
  livingPowerDemand: number;
  powerDemand: number;
  powerUsed: number;
  shortageHours: Record<Resource, number | null>;
  /** 주민마다 같은 건물에서 일하는 동료와의 궁합 */
  chemistry: Record<string, Chemistry>;
  /** 시간당 합성 알코올 생산(화학 창고) */
  alcohol: number;
  /** 주민마다 이번 시간에 받은 식량·식수 비율(0~1) */
  fed: Fed;
}
export function economy(s: GameState): EconomyFlow {
  const alive = s.people.filter((p) => p.alive),
    ready = alive.filter((p) => workerEfficiency(p) > 0),
    jobs: Record<string, string> = {},
    assignments: EconomyFlow["assignments"] = {};
  const production = emptyStock(),
    livingConsumption = emptyStock(),
    facilityConsumption = emptyStock(),
    demand = emptyStock(),
    facilities: EconomyFlow["facilities"] = {},
    warnings: string[] = [];
  // 칸이 생산 단위다. 단지(본관+별관)의 칸은 본관 id 아래 하나의 흐름으로 합친다.
  // 본관이 증축·병합 공사 중이면 단지 칸은 멈춘다.
  const mains = s.buildings.filter(
      (b) => isOperating(b) && b.annexOf === null,
    ),
    roomFlows: RoomFlow[] = [],
    roomKey = (building: number, room: number) => `${building}:${room}`,
    roomByKey: Record<string, RoomFlow> = {},
    mainOf: Record<number, Building> = {},
    tasks: Task[] = [];
  for (const main of mains) {
    const info: FacilityFlow = {
      rooms: [],
      workers: [],
      output: emptyStock(),
      efficiency: 0,
      powerDemand: 0,
      powerUsed: 0,
      materialUsed: 0,
      reason: "",
    };
    facilities[main.id] = info;
    for (const m of complexMembers(s, main))
      m.rooms.forEach((room, index) => {
        if (!room.facility || room.build) return;
        const flow: RoomFlow = {
          building: m.id,
          room: index,
          facility: room.facility,
          worker: null,
          extra: [],
          output: emptyStock(),
          efficiency: 0,
          powerDemand: 0,
          powerUsed: 0,
          materialUsed: 0,
          reason: "",
        };
        info.rooms.push(flow);
        roomFlows.push(flow);
        roomByKey[roomKey(m.id, index)] = flow;
        mainOf[m.id] = main;
        const f = FACILITIES[room.facility];
        // 되찾은 구역의 첫 칸은 원래 주민이 합류하기 전까지 그들이 돌린다(우리 일꾼 자리 없음)
        if (localsWork(m, index)) {
          flow.locals = m.locals!.count;
          return;
        }
        // 생산 칸은 1명, 방위 초소는 칸 단계만큼 경비 자리(1·2·3명)
        const seats = room.facility === "barracks" ? guardSeats(room) : 1;
        if (f.resource || room.facility === "barracks" || room.facility === "chemlab")
          for (let k = 0; k < seats; k++)
            tasks.push({
              area: facilityArea(room.facility),
              building: m.id,
              room: index,
              slots: 1,
              rank: 1 + k,
              role: f.role,
            });
      });
  }
  for (const ref of listJobs(s))
    if (!(ref.job.crew ?? []).some((id) => alive.some((p) => p.id === id)))
      warnings.push(
        `${buildingDisplayName(ref.building)}${ref.room !== undefined ? ` ${ref.room + 1}번 칸` : ""}: 공사 인원 없음 · 멈춤`,
      );
  for (const area of ["power", "food", "water", "materials", "guard"] as const)
    tasks.push({
      area,
      building: null,
      slots: ECONOMY.baseSlots[area],
      rank: 2,
      role: WORK_ROLES[area],
    });
  const builders: Person[] = [];
  const same = (p: Person, t: Task) =>
    p.assignment?.area === t.area &&
    p.assignment.building === t.building &&
    (p.assignment.room ?? null) === (t.room ?? null);
  tasks.sort(
    (a, b) =>
      s.priorities[b.area] - s.priorities[a.area] ||
      a.rank - b.rank ||
      Number(ready.some((p) => same(p, b))) -
        Number(ready.some((p) => same(p, a))) ||
      (a.building ?? 100) - (b.building ?? 100) ||
      (a.room ?? 0) - (b.room ?? 0),
  );
  /** 주민 한 명을 작업 하나에 앉힌다(직접 지정·자동 배정이 함께 쓴다) */
  function take(task: Task, p: Person) {
    assignments[p.id] =
      task.room === undefined
        ? { area: task.area, building: task.building }
        : { area: task.area, building: task.building, room: task.room };
    if (task.building !== null && task.room !== undefined) {
      const flow = roomByKey[roomKey(task.building, task.room)];
      if (flow.worker) flow.extra.push(p.id);
      else flow.worker = p.id;
      facilities[mainOf[task.building].id].workers.push(p.id);
      jobs[p.id] =
        `${buildingDisplayName(s.buildings[task.building])} · ${flow.facility === "chemlab" ? "합성 알코올 제조" : WORK_NAMES[task.area]}${p.workplace ? " (지정)" : ""}`;
    } else {
      jobs[p.id] = `쉘터 · ${WORK_NAMES[task.area]}`;
      if (task.area !== "guard" && task.area !== "repair")
        production[task.area] +=
          ECONOMY.baseProduction[task.area] *
          p.skill *
          workerEfficiency(p) *
          masteryFactor(p, task.area) *
          (task.area === "materials" && s.policy === "salvage"
            ? ECONOMY.salvageMultiplier
            : 1);
    }
  }
  // 탐사 나간 주민은 돌아올 때까지 일하지 않는다.
  for (const e of s.expeditions ?? [])
    for (const id of e.people)
      if (alive.some((p) => p.id === id) && !(id in assignments)) {
        assignments[id] = null;
        jobs[id] = `탐사 중 · ${expeditionPlace(s, e)}`;
      }
  // 술집 파견 의뢰로 나간 주민도 돌아올 때까지 일하지 않는다.
  for (const r of s.requests ?? [])
    if (r.kind === "dispatch")
      for (const id of r.people ?? [])
        if (alive.some((p) => p.id === id) && !(id in assignments)) {
          assignments[id] = null;
          jobs[id] = `파견 중 · ${s.factions.find((f) => f.id === r.faction)?.name ?? "의뢰"}`;
        }
  // 공사에 배정한 주민은 그 공사만 한다(부상 중이어도 현장을 지킨다).
  for (const ref of listJobs(s)) {
    const b = ref.building;
    for (const id of ref.job.crew ?? []) {
      const p = alive.find((x) => x.id === id);
      if (!p || p.id in assignments) continue;
      assignments[p.id] =
        ref.room === undefined
          ? { area: "repair", building: b.id }
          : { area: "repair", building: b.id, room: ref.room };
      builders.push(p);
      jobs[p.id] =
        ref.room !== undefined && b.rooms[ref.room].build
          ? `${buildingDisplayName(b)} · ${facilityName(b.rooms[ref.room].build!.target, b.rooms[ref.room].build!.level ?? 1)} 공사`
          : `${buildingDisplayName(b)} · ${
              b.id === 0 && ref.kind === "expand"
                ? "굴착"
                : {
                    room: "칸 공사",
                    restore: "건물 수리",
                    convert: "시설 전환",
                    expand: "증축",
                    merge: "연결동 공사",
                  }[ref.kind]
            }`;
    }
  }
  // 작업장을 직접 정한 주민이 먼저 그 칸에 들어간다(역할이 달라도, 대신 생산이 줄어든다).
  const filled = new Set<Task>();
  for (const p of ready) {
    const w = p.workplace;
    if (!w || p.id in assignments) continue;
    const task = tasks.find(
      (t) => t.building === w.building && t.room === w.room && !filled.has(t),
    );
    if (!task) continue;
    take(task, p);
    filled.add(task);
  }
  for (const task of tasks) {
    if (filled.has(task)) continue;
    const candidates = ready
      .filter(
        (p) =>
          !(p.id in assignments) &&
          (task.area === "repair"
            ? p.role !== "guard" || s.priorities.repair > s.priorities.guard
            : task.area === "guard"
              ? p.role === "guard" || s.priorities.guard === 2
              : p.role === task.role),
      )
      .sort(
        (a, b) =>
          Number(same(b, task)) - Number(same(a, task)) ||
          Number(b.role === task.role) - Number(a.role === task.role) ||
          // 그 분야 숙련이 높은 주민을 먼저
          b.skill * workerEfficiency(b) * masteryFactor(b, task.area) -
            a.skill * workerEfficiency(a) * masteryFactor(a, task.area) ||
          a.id.localeCompare(b.id),
      );
    const chosen = candidates.slice(0, task.slots);
    for (const p of chosen) take(task, p);
  }
  for (const p of alive.filter((p) => !(p.id in assignments))) {
    assignments[p.id] = null;
    jobs[p.id] = workerEfficiency(p) > 0 ? "수요 없음 · 대기" : "의무실 회복";
  }
  // 궁합: 같은 건물(단지 본관 기준, 쉘터 기초 작업은 쉘터)에서 일하는 동료끼리
  const workplaceOf: Record<string, number | undefined> = {};
  for (const [id, a] of Object.entries(assignments))
    if (a) workplaceOf[id] = complexMain(s, s.buildings[a.building ?? 0]).id;
  const chemistry = chemistryOf(s, workplaceOf);
  // 안드로이드는 먹고 마시지 않고 생활 전력을 더 쓴다
  const humans = alive.filter((p) => !p.android),
    androids = alive.length - humans.length;
  demand.food =
    humans.reduce((n, p) => n + foodFactor(p), 0) *
    ECONOMY.consumption.food *
    (s.policy === "ration" ? ECONOMY.rationMultiplier : 1);
  demand.water = humans.length * ECONOMY.consumption.water;
  // 기본 생활 전력 + 밤 조명. 조명은 운영 중인 우리 건물 수에 비례한다.
  const lighting =
    ECONOMY.nightLightingPerBuilding *
    lightingFactor(clockHour(s.hour)) *
    s.buildings.filter(isOperating).length;
  const livingPower = ECONOMY.consumption.power + lighting + androids * ANDROID.power;
  demand.power = livingPower;
  // 칸 단위로 우선순위가 높은 시설부터 유지 자재·전력을 나눈다.
  const areaOf = (f: Facility) => FACILITIES[f].resource ?? "guard";
  const ordered = [...roomFlows].sort(
    (a, b) =>
      s.priorities[areaOf(b.facility)] - s.priorities[areaOf(a.facility)] ||
      a.building - b.building ||
      a.room - b.room,
  );
  let materialBudget = s.resources.materials + production.materials;
  const funded = new Map<RoomFlow, number>();
  for (const r of ordered) {
    const main = mainOf[r.building],
      cost =
        (r.worker || r.facility === "housing") && !roomDown(s, r.building, r.room)
          ? (ECONOMY.maintenance[r.facility] / ECONOMY.facilityWorkers) *
            maintenanceFactor(s, main)
          : 0;
    demand.materials += cost;
    r.materialDemand = cost;
    r.materialUsed = Math.min(materialBudget, cost);
    materialBudget -= r.materialUsed;
    facilityConsumption.materials += r.materialUsed;
    funded.set(
      r,
      cost
        ? ECONOMY.unfundedEfficiency +
            ((1 - ECONOMY.unfundedEfficiency) * r.materialUsed) / cost
        : 1,
    );
  }
  let alcohol = 0;
  // 갱단에 바친 몫(표시용)
  const tribute = emptyStock();
  function produce(r: RoomFlow, powerFactor: number) {
    const f = FACILITIES[r.facility],
      building = s.buildings[r.building],
      // 이 건물 적합도 × 칸 배치 효과(옆·위아래 칸의 시설). 생활실은 사기에서 따로 반영한다.
      // 생산 시설은 칸 단계(업그레이드)만큼 효율이 오른다(방위 초소는 단계만큼 경비 자리가 는다)
      fit =
        building.suitability[r.facility] *
        (r.facility === "housing"
          ? 1
          : adjacencyFactor(building, r.room) *
            (r.facility === "barracks" ? 1 : levelOutput(roomLevel(building.rooms[r.room])))),
      growth = growthOutput(s, mainOf[r.building]),
      worker = r.worker ? s.people.find((p) => p.id === r.worker)! : null,
      // 수리 전 낡은 시설 효율(수리했거나 처음부터 온전하면 1)
      condition = building.condition ?? 1,
      // 운영 중 사건: 고장·침수면 0, 임시 수리면 70%
      trouble = incidentFactor(s, r.building, r.room),
      // 갱단과 협상해 넘겨받은 건물은 생산 일부를 상납한다(갱단이 무너지면 사라짐)
      kept = 1 - (building.tribute?.share ?? 0),
      // 한 사람의 몫: 건강 × 역할(다르면 줄어듦) × 그 분야 작업 숙련 × 같은 건물 동료와의 궁합
      share = (p: Person) =>
        workerEfficiency(p) *
        (p.role !== f.role ? ROLE_MISMATCH : 1) *
        trouble *
        masteryFactor(p, facilityArea(r.facility)) *
        (p.android
          ? 1 + (chemistryFactor(chemistry[p.id]) - 1) * ANDROID.chemistry
          : chemistryFactor(chemistry[p.id])),
      // 방위 초소는 선 경비 모두의 몫을 더한다
      health = worker
        ? share(worker) +
          r.extra.reduce((n, id) => {
            const q = s.people.find((x) => x.id === id);
            return n + (q ? share(q) : 0);
          }, 0)
        : 0;
    // 원래 주민 칸: 한 사람 몫(숙련 1)으로 돌고, 낡은 시설 효율(condition)을 받는다
    const locals = r.locals ? trouble : 0;
    r.efficiency =
      fit *
      condition *
      growth *
      funded.get(r)! *
      powerFactor *
      (r.facility === "housing" ? trouble : worker ? health : locals);
    if (f.resource && !worker && locals) {
      const gross = f.amount * locals * fit * condition * growth * funded.get(r)! * powerFactor,
        output = gross * kept;
      tribute[f.resource] += gross - output;
      production[f.resource] += output;
      r.output[f.resource] += output;
    }
    if (f.resource && worker) {
      const output =
        f.amount *
        worker.skill *
        outputFactor(worker, f.resource === "food") *
        health *
        fit *
        condition *
        growth *
        funded.get(r)! *
        powerFactor *
        (r.facility === "workshop" && s.policy === "salvage"
          ? ECONOMY.salvageMultiplier
          : 1) *
        kept;
      tribute[f.resource] += kept < 1 ? (output / kept) * (1 - kept) : 0;
      production[f.resource] += output;
      r.output[f.resource] = output;
    }
    // 화학 창고: 기술 주민이 합성 알코올을 만든다(자재는 유지비로 쓴다)
    if (r.facility === "chemlab" && worker) {
      r.alcohol = f.amount * worker.skill * health * fit * growth * funded.get(r)! * powerFactor;
      alcohol += r.alcohol;
    }
    const incident = incidentAt(s, r.building, r.room);
    if (incident && incident.kind !== "patched")
      r.reason = `${INCIDENT_NAMES[incident.kind]} · ${r.facility === "housing" ? "사용 불가" : "생산 중단"}`;
    else if (!worker && r.locals) r.reason = condition < 1 ? `원래 주민이 낡은 시설로 돌림 · 효율 ${Math.round(condition * 100)}%` : "원래 주민이 돌림";
    else if (!worker && (f.resource || r.facility === "chemlab")) r.reason = "인력 부족 · 생산 중단";
    else if (funded.get(r)! < 1) r.reason = "유지 자재 부족 · 효율 저하";
  }
  for (const r of ordered.filter((r) => r.facility === "generator"))
    produce(r, 1);
  let powerBudget = s.resources.power + production.power;
  livingConsumption.power = Math.min(powerBudget, livingPower);
  powerBudget -= livingConsumption.power;
  for (const r of ordered.filter((r) => r.facility !== "generator")) {
    // 멈춘 칸(고장·침수)은 전력을 쓰지 않는다
    r.powerDemand =
      r.worker && !roomDown(s, r.building, r.room) ? ECONOMY.facilityPower[r.facility] : 0;
    demand.power += r.powerDemand;
    r.powerUsed = Math.min(powerBudget, r.powerDemand);
    powerBudget -= r.powerUsed;
    facilityConsumption.power += r.powerUsed;
    const factor = r.powerDemand
      ? ECONOMY.unpoweredEfficiency +
        ((1 - ECONOMY.unpoweredEfficiency) * r.powerUsed) / r.powerDemand
      : 1;
    produce(r, factor);
    if (r.powerUsed + 1e-8 < r.powerDemand)
      r.reason = `전력 부족 · 공급 ${Math.round((r.powerUsed / r.powerDemand) * 100)}%`;
  }
  // 단지 합계: 산출·자재·전력은 더하고, 효율은 일하는 칸(주거는 항상)의 평균.
  for (const main of mains) {
    const info = facilities[main.id],
      counted = info.rooms.filter((r) => r.worker || r.locals || r.facility === "housing");
    for (const r of info.rooms) {
      for (const k of RESOURCES) info.output[k] += r.output[k];
      info.powerDemand += r.powerDemand;
      info.powerUsed += r.powerUsed;
      info.materialUsed += r.materialUsed;
    }
    info.efficiency = counted.length
      ? counted.reduce((n, r) => n + r.efficiency, 0) / counted.length
      : 0;
    const reasons = info.rooms.map((r) => r.reason).filter(Boolean);
    const power = reasons.find((r) => r.startsWith("전력")),
      material = reasons.find((r) => r.startsWith("유지")),
      trouble = reasons.find((r) => /^(고장|침수)/.test(r)),
      idle = reasons.filter((r) => r.startsWith("인력")).length;
    info.reason =
      trouble ?? power ?? material ?? (idle ? `인력 부족 · ${idle}칸 생산 중단` : "");
    if (info.reason) warnings.push(`${buildingDisplayName(main)}: ${info.reason}`);
  }
  for (const key of ["food", "water"] as const)
    livingConsumption[key] = Math.min(
      s.resources[key] + production[key],
      demand[key],
    );
  const fed = rationOut(s, alive, livingConsumption);
  // 안드로이드 충전: 생활 전력을 받은 비율만큼(전력이 모자라면 방전된다)
  const charge = livingPower > 0 ? Math.min(1, livingConsumption.power / livingPower) : 1;
  for (const p of alive) if (p.android) fed[p.id].power = charge;
  const consumption = emptyStock(),
    net = emptyStock(),
    delta = emptyStock(),
    overflow = emptyStock(),
    unmet = emptyStock();
  const shortageHours: EconomyFlow["shortageHours"] = {
    food: null,
    water: null,
    power: null,
    materials: null,
  };
  for (const key of RESOURCES) {
    consumption[key] = livingConsumption[key] + facilityConsumption[key];
    net[key] = production[key] - demand[key]; // Required full-demand balance, not artificially positive after rationing.
    unmet[key] = Math.max(0, demand[key] - consumption[key]);
    const next = s.resources[key] + production[key] - consumption[key];
    overflow[key] = Math.max(0, next - storageCapacity(s));
    delta[key] =
      Math.max(0, Math.min(storageCapacity(s), next)) - s.resources[key];
    shortageHours[key] = net[key] < 0 ? s.resources[key] / -net[key] : null;
    if (unmet[key] > 1e-8)
      warnings.push(
        `${key === "food" ? "식량" : key === "water" ? "식수" : key === "power" ? "전력" : "유지 자재"} 공급 부족 ${unmet[key].toFixed(2)}/h`,
      );
  }
  return {
    production,
    consumption,
    livingConsumption,
    facilityConsumption,
    demand,
    net,
    delta,
    overflow,
    unmet,
    jobs,
    assignments,
    builders,
    facilities,
    warnings,
    livingPowerDemand: livingPower,
    powerDemand: demand.power,
    powerUsed: consumption.power,
    shortageHours,
    chemistry,
    alcohol,
    fed,
    tribute,
  };
}
/** 시설 칸의 작업 분야(화학 창고는 재활용·자재 분야로 친다) */
export const facilityArea = (f: Facility): WorkArea =>
  f === "chemlab" ? "materials" : (FACILITIES[f].resource ?? "guard");
