// 운영 중 사건: 지어 둔 칸에 문제가 생기고, 대응을 고르게 한다.
// - 고장(breakdown): 생산 시설 칸이 멈춘다. 유지 자재가 모자라 효율이 떨어진 칸일수록 잘 고장난다.
//   수리(자재 많이) / 임시 수리(자재 조금, 하루 동안 효율 70% 뒤 절반 확률로 다시 고장) / 그대로 둠.
// - 침수(flood): 쉘터 지하층 칸에 물이 차 멈추고, 그대로 두면 몇 시간마다 이웃 칸으로 번진다.
//   배수(전력·자재) / 봉쇄(비용 없이 번지지 않게 막지만 칸은 계속 멈춤, 나중에 배수).
// 사건은 접속 중일 때만 생기고(부재 중 없음), 동시에 최대 INCIDENTS.max개.
import { roomNeighbors } from "./adjacency";
import { FACILITIES, roomName } from "./data";
import { ROOMS } from "./config";
import type { Building, Facility, GameState, Incident, IncidentChoice, IncidentKind } from "./model";

export const INCIDENTS = {
  /** 동시에 열려 있는 사건 수 상한 */
  max: 3,
  /** 생산 시설 칸 하나가 한 시간에 고장날 확률 */
  breakdown: 0.004,
  /** 유지 자재가 모자란 칸의 고장 배수 */
  underfunded: 3,
  /** 쉘터 지하층 칸 하나가 한 시간에 침수될 확률 */
  flood: 0.003,
  /** 침수를 그대로 두면 이 시간마다 이웃 칸으로 번진다 */
  floodSpread: 6,
  /** 임시 수리: 버티는 시간과 그동안의 효율, 끝나면 다시 고장날 확률 */
  patchHours: 24,
  patchEfficiency: 0.7,
  patchRelapse: 0.5,
  /** 대응 비용 */
  repairMaterials: 6,
  patchMaterials: 2,
  drainPower: 6,
  drainMaterials: 3,
};

/** 고장날 수 있는 시설(생산 시설) */
export const BREAKABLE: Facility[] = ["farm", "pump", "generator", "workshop"];

export const INCIDENT_NAMES: Record<IncidentKind, string> = {
  breakdown: "고장",
  patched: "임시 수리",
  flood: "침수",
  sealed: "침수 봉쇄",
};

export const incidentAt = (s: GameState, building: number, room: number) =>
  s.incidents.find((i) => i.building === building && i.room === room) ?? null;

/** 칸이 멈췄는가(고장·침수·봉쇄) */
export const roomDown = (s: GameState, building: number, room: number) => {
  const i = incidentAt(s, building, room);
  return !!i && i.kind !== "patched";
};

/** 사건이 칸 효율에 주는 배수(1 = 영향 없음) */
export function incidentFactor(s: GameState, building: number, room: number) {
  const i = incidentAt(s, building, room);
  if (!i) return 1;
  return i.kind === "patched" ? INCIDENTS.patchEfficiency : 0;
}

/** 대응 비용(건물 복구 난도만큼 수리 자재가 는다) */
export function incidentCost(s: GameState, i: Incident, choice: IncidentChoice) {
  const b = s.buildings[i.building];
  switch (choice) {
    case "repair":
      return { materials: Math.ceil(INCIDENTS.repairMaterials * (b?.repairDifficulty ?? 1)), power: 0 };
    case "patch":
      return { materials: INCIDENTS.patchMaterials, power: 0 };
    case "drain":
      return { materials: INCIDENTS.drainMaterials, power: INCIDENTS.drainPower };
    case "seal":
      return { materials: 0, power: 0 };
  }
}

/** 이 사건에 고를 수 있는 대응 */
export const incidentChoices = (i: Incident): IncidentChoice[] =>
  i.kind === "breakdown"
    ? ["repair", "patch"]
    : i.kind === "patched"
      ? ["repair"]
      : i.kind === "flood"
        ? ["drain", "seal"]
        : ["drain"];

export const CHOICE_NAMES: Record<IncidentChoice, string> = {
  repair: "수리",
  patch: "임시 수리",
  drain: "배수",
  seal: "봉쇄",
};

export function incidentText(s: GameState, i: Incident) {
  const b = s.buildings[i.building],
    room = b?.rooms[i.room],
    where = `${b?.name ?? "건물"} ${i.room + 1}번 칸${room?.facility ? ` ${roomName(room)}` : ""}`;
  switch (i.kind) {
    case "breakdown":
      return { where, title: `${where} 고장`, body: "설비가 멈췄습니다. 고치기 전까지 이 칸은 생산하지 않습니다." };
    case "patched":
      return {
        where,
        title: `${where} 임시 수리 중`,
        body: `효율 ${Math.round(INCIDENTS.patchEfficiency * 100)}%로 버티는 중입니다. ${Math.max(0, (i.until ?? s.hour) - s.hour)}시간 뒤 다시 고장날 수 있습니다.`,
      };
    case "flood":
      return {
        where,
        title: `${where} 침수`,
        body: `지하수가 차올라 칸이 멈췄습니다. 그대로 두면 ${INCIDENTS.floodSpread}시간마다 이웃 칸으로 번집니다.`,
      };
    case "sealed":
      return { where, title: `${where} 침수 봉쇄`, body: "물이 번지지 않게 막아 두었습니다. 배수하기 전까지 칸은 멈춰 있습니다." };
  }
}

const usable = (b: Building) => b.owner === "player" && b.status === "operating";

/**
 * 한 시간마다: 사건이 생기거나 번지고, 임시 수리가 끝난다. 남긴 기록 문장을 돌려준다.
 * random은 게임 시드 난수, underfunded는 유지 자재가 모자란 칸인지.
 */
export function tickIncidents(
  s: GameState,
  random: () => number,
  underfunded: (building: number, room: number) => boolean,
): string[] {
  const out: string[] = [];
  // 없어진 칸·우리 것이 아닌 건물·빈 칸·공사 중 칸의 사건은 정리한다
  s.incidents = s.incidents.filter((i) => {
    const b = s.buildings[i.building],
      r = b?.rooms[i.room];
    return !!b && usable(b) && !!r && !!r.facility && !r.build;
  });
  const add = (kind: IncidentKind, building: number, room: number, until?: number) => {
    s.incidents.push({
      id: s.nextIncident++,
      kind,
      building,
      room,
      since: s.hour,
      ...(until !== undefined ? { until } : {}),
    });
  };
  // 임시 수리가 끝나면 절반 확률로 다시 고장
  for (const i of [...s.incidents])
    if (i.kind === "patched" && s.hour >= (i.until ?? 0)) {
      s.incidents = s.incidents.filter((x) => x !== i);
      if (random() < INCIDENTS.patchRelapse) {
        add("breakdown", i.building, i.room);
        out.push(`${incidentText(s, s.incidents.at(-1)!).where} 임시 수리가 버티지 못하고 다시 고장났습니다.`);
      } else out.push(`${incidentText(s, i).where} 임시 수리로 버텼습니다. 설비가 정상으로 돌아왔습니다.`);
    }
  // 침수 번짐
  for (const i of s.incidents.filter((x) => x.kind === "flood"))
    if (s.hour - i.since >= INCIDENTS.floodSpread) {
      i.since = s.hour;
      const b = s.buildings[i.building],
        // 아래층 먼저, 그다음 옆 칸
        targets = roomNeighbors(b, i.room)
          .filter((n) => n >= ROOMS.base && b.rooms[n]?.facility && !b.rooms[n].build && !incidentAt(s, b.id, n))
          .sort((a, c) => c - a);
      if (targets.length && s.incidents.length < INCIDENTS.max + 2) {
        add("flood", b.id, targets[0]);
        out.push(`${incidentText(s, i).where}의 물이 ${targets[0] + 1}번 칸까지 번졌습니다.`);
      }
    }
  // 새 사건
  for (const b of s.buildings) {
    if (!usable(b)) continue;
    b.rooms.forEach((r, index) => {
      if (s.incidents.length >= INCIDENTS.max) return;
      if (!r.facility || r.build || incidentAt(s, b.id, index)) return;
      if (b.id === 0 && index >= ROOMS.base && random() < INCIDENTS.flood) {
        add("flood", b.id, index);
        out.push(`${incidentText(s, s.incidents.at(-1)!).title}. 그대로 두면 이웃 칸으로 번집니다.`);
        return;
      }
      if (
        BREAKABLE.includes(r.facility) &&
        random() < INCIDENTS.breakdown * (underfunded(b.id, index) ? INCIDENTS.underfunded : 1)
      ) {
        add("breakdown", b.id, index);
        out.push(`${incidentText(s, s.incidents.at(-1)!).title}. 고치기 전까지 생산이 멈춥니다.`);
      }
    });
  }
  return out;
}

/** 대응을 적용한다. 실패하면 이유 문장, 성공하면 기록 문장 */
export function resolveIncident(
  s: GameState,
  id: number,
  choice: IncidentChoice,
): { error: string } | { log: string } {
  const i = s.incidents.find((x) => x.id === id);
  if (!i) return { error: "이미 해결된 사건입니다." };
  if (!incidentChoices(i).includes(choice)) return { error: "이 사건에 쓸 수 없는 대응입니다." };
  const cost = incidentCost(s, i, choice);
  if (s.resources.materials < cost.materials) return { error: `자재 ${cost.materials} 필요` };
  if (s.resources.power < cost.power) return { error: `전력 ${cost.power} 필요` };
  s.resources.materials -= cost.materials;
  s.resources.power -= cost.power;
  const { where } = incidentText(s, i);
  const spent = [cost.materials ? `자재 -${cost.materials}` : "", cost.power ? `전력 -${cost.power}` : ""]
    .filter(Boolean)
    .join(", ");
  if (choice === "patch") {
    i.kind = "patched";
    i.since = s.hour;
    i.until = s.hour + INCIDENTS.patchHours;
    return { log: `${where} 임시 수리. ${spent}. ${INCIDENTS.patchHours}시간 동안 효율 ${Math.round(INCIDENTS.patchEfficiency * 100)}%.` };
  }
  if (choice === "seal") {
    i.kind = "sealed";
    i.since = s.hour;
    return { log: `${where} 침수 구역 봉쇄. 물이 더 번지지 않지만 배수 전까지 칸이 멈춥니다.` };
  }
  s.incidents = s.incidents.filter((x) => x !== i);
  return { log: `${where} ${choice === "drain" ? "배수 완료" : "수리 완료"}. ${spent}. 다시 가동합니다.` };
}
