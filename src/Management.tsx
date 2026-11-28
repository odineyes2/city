// 기존 화면에 붙이는 우선순위·원장·건물 정보. 표시값은 엔진의 동일 예측을 사용한다.
import { useState } from "react";
import type { ReactNode } from "react";
import type {
  Building,
  Command,
  Facility,
  GameState,
  Priority,
  WorkArea,
} from "./model";
import { actionInfo, economy } from "./engine";
import { FACILITIES, RESOURCE_NAMES } from "./data";
import {
  BUILDING_TYPES,
  complexMain,
  complexMaxLevel,
  complexMembers,
  growthOutput,
  growthStage,
  mergeNeighbors,
  roomQuote,
  roomsOf,
} from "./buildings";
import { JobButton, JobProgress } from "./JobControls";
import { ECONOMY, GROWTH, PRIORITY_NAMES, RESOURCES, ROOMS, WORK_NAMES } from "./config";
type Act = (command: Command) => void;
const signed = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;
export function ActionButton({
  game,
  command,
  act,
  children,
  primary = false,
  compact = false,
}: {
  game: GameState;
  command: Command;
  act: Act;
  children: ReactNode;
  primary?: boolean;
  compact?: boolean;
}) {
  const info = actionInfo(game, command);
  return (
    <div className={`action-control ${compact ? "compact" : ""}`}>
      <button
        className={primary ? "primary-button" : "secondary-button"}
        title={info.reason || info.cost}
        disabled={!info.allowed}
        onClick={() => act(command)}
      >
        {children}
      </button>
      {!compact && (
        <small
          className={info.allowed ? "action-help" : "action-help negative"}
        >
          {info.allowed ? info.cost : info.reason}
        </small>
      )}
      {compact && !info.allowed && (
        <small className="action-help negative">{info.reason}</small>
      )}
    </div>
  );
}
export function Priorities({ game, act }: { game: GameState; act: Act }) {
  const flow = economy(game);
  return (
    <section className="priority-panel">
      <h3>공동체 작업 우선순위</h3>
      <p>
        높은 분야부터 배정합니다. 같은 순위는 복구 → 시설 → 쉘터 순이며, 가능한
        기존 작업을 유지합니다. 전력도 같은 분야 순위를 따릅니다.
      </p>
      <div className="priority-grid">
        {(Object.keys(WORK_NAMES) as WorkArea[]).map((area) => (
          <label key={area}>
            <span>
              {WORK_NAMES[area]}{" "}
              <small>
                {
                  Object.values(flow.assignments).filter(
                    (a) => a?.area === area,
                  ).length
                }
                명
              </small>
            </span>
            <select
              aria-label={`${WORK_NAMES[area]} 우선순위`}
              value={game.priorities[area]}
              disabled={game.ended || game.pendingSuccession}
              onChange={(e) =>
                act({
                  type: "priority",
                  area,
                  priority: Number(e.target.value) as Priority,
                })
              }
            >
              {PRIORITY_NAMES.map((name, i) => (
                <option key={i} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </section>
  );
}
export function ResourceLedger({ game }: { game: GameState }) {
  const f = economy(game);
  return (
    <details className="economy-ledger">
      <summary>시간당 자원 원장 · 생산 / 소비 / 손실</summary>
      <div className="ledger-scroll">
        <table>
          <thead>
            <tr>
              <th>자원</th>
              <th>총생산</th>
              <th>생활 소비</th>
              <th>시설 소비</th>
              <th>총 필요량</th>
              <th>수요 기준 수지</th>
              <th>실제 재고 변화</th>
              <th>저장 초과</th>
              <th>부족 예상</th>
            </tr>
          </thead>
          <tbody>
            {RESOURCES.map((k) => (
              <tr key={k}>
                <th>{RESOURCE_NAMES[k]}</th>
                <td>+{f.production[k].toFixed(2)}</td>
                <td>{f.livingConsumption[k].toFixed(2)}</td>
                <td>{f.facilityConsumption[k].toFixed(2)}</td>
                <td>{f.demand[k].toFixed(2)}</td>
                <td>{signed(f.net[k])}</td>
                <td>{signed(f.delta[k])}</td>
                <td>{f.overflow[k].toFixed(2)}</td>
                <td>
                  {f.shortageHours[k] === null
                    ? "안정"
                    : f.shortageHours[k]! < 0.01
                      ? "현재 부족"
                      : `${f.shortageHours[k]!.toFixed(1)}h`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        현재 인원·배정·재고가 유지된다는 가정의 다음 1시간 예측입니다. 소비는
        실제 지급량, 총 필요량은 미지급분 포함입니다. 복구 완료·합류·계약
        정산·다음 시간 재배정은 별도 사건입니다.
      </p>
      {game.buildings
        .filter((b) => f.facilities[b.id])
        .map((b) => (
          <div className="contribution" key={b.id}>
            <strong>{b.name}</strong>
            <span>
              {RESOURCES.filter((k) => f.facilities[b.id].output[k] > 0)
                .map(
                  (k) =>
                    `${RESOURCE_NAMES[k]} +${f.facilities[b.id].output[k].toFixed(1)}`,
                )
                .join(" · ") || "비생산/대기"}{" "}
              · 전력 {f.facilities[b.id].powerUsed.toFixed(2)}/
              {f.facilities[b.id].powerDemand.toFixed(2)} · 유지 자재{" "}
              {f.facilities[b.id].materialUsed.toFixed(2)}
            </span>
          </div>
        ))}
    </details>
  );
}
export function Warnings({ game }: { game: GameState }) {
  const warnings = economy(game).warnings;
  if (!warnings.length) return null;
  return (
    <details className="operating-warnings">
      <summary>
        운영 주의 {warnings.length}건 · {warnings[0]}
      </summary>
      <ul>
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </details>
  );
}
export function BuildingReport({
  game,
  building: b,
}: {
  game: GameState;
  building: Building;
}) {
  if (b.status === "unknown") return null;
  const flow = economy(game),
    info = flow.facilities[b.id],
    crew = flow.builders.filter(
      (p) => flow.assignments[p.id]?.building === b.id,
    );
  return (
    <section className="building-report">
      <h3>{BUILDING_TYPES[b.type].label}</h3>
      <p>{BUILDING_TYPES[b.type].note}</p>
      <dl>
        <div>
          <dt>구조 상태 / 복구 난이도</dt>
          <dd>
            {b.structure}% / ×{b.repairDifficulty.toFixed(2)}
          </dd>
        </div>
        <div>
          <dt>적합 시설</dt>
          <dd>
            {b.allowedFacilities
              .filter((f) => b.suitability[f] > 1.1)
              .map(
                (f) => `${FACILITIES[f].name} ×${b.suitability[f].toFixed(2)}`,
              )
              .join(", ") || "표준 적합"}
          </dd>
        </div>
      </dl>
      {info && (
        <>
          <p>
            배정:{" "}
            {info.workers
              .map((id) => game.people.find((p) => p.id === id)!.name)
              .join(" · ") || "없음"}{" "}
            · 실제 효율 {Math.round(info.efficiency * 100)}%
          </p>
          <p>
            {RESOURCES.filter((k) => info.output[k] > 0)
              .map(
                (k) => `${RESOURCE_NAMES[k]} +${info.output[k].toFixed(2)}/h`,
              )
              .join(" · ") || "자원 생산 없음"}
            <br />
            전력 {info.powerUsed.toFixed(2)}/{info.powerDemand.toFixed(2)}/h ·
            유지 자재 {info.materialUsed.toFixed(2)}/h
          </p>
          {info.reason && <p className="warning">{info.reason}</p>}
        </>
      )}
      {b.project && (
        <p>
          {
            {
              restore: "복구",
              convert: "시설 전환",
              expand: "증축",
              merge: "연결동 공사",
            }[b.project.kind]
          }
          {b.project.target ? ` 대상: ${FACILITIES[b.project.target].name}` : ""}{" "}
          · 자재 {b.project.paidMaterials} 선납 · 작업자{" "}
          {crew.map((p) => p.name).join(" · ") || "없음 (인원을 배정해야 진행)"}
        </p>
      )}
    </section>
  );
}
/** 칸 목록: 빈 칸은 개발, 지은 칸은 재개발. 별관을 골라도 단지 전체 칸을 보여 준다. */
export function RoomControls({
  game,
  building,
  act,
  collapsed = false,
}: {
  game: GameState;
  building: Building;
  act: Act;
  /** 칸 줄을 접어 둔 채로 보여 준다(건물 조작 패널) */
  collapsed?: boolean;
}) {
  if (building.owner !== "player") return null;
  if (building.status === "secured")
    return (
      <p className="action-help">
        복구를 마치면 빈 칸 2개가 생기고, 칸마다 지을 시설을 고릅니다.
      </p>
    );
  const main = complexMain(game, building),
    rooms = roomsOf(game, main);
  if (!rooms.length) return null;
  const flow = economy(game),
    flows = flow.facilities[main.id]?.rooms ?? [];
  return (
    <div className="room-controls">
      <div className="subheading">
        <span>건물 칸</span>
        <strong>
          {rooms.filter((r) => r.room.facility).length}
          <small> / {rooms.length}칸</small>
        </strong>
      </div>
      {rooms.map(({ building: m, room, index }) => (
        <RoomRow
          key={`${m.id}:${index}:${room.facility}:${room.build?.target}`}
          game={game}
          act={act}
          building={m}
          index={index}
          label={`${rooms.length > m.rooms.length ? `${m.name} ` : ""}${index + 1}번 칸`}
          worker={
            flows.find((f) => f.building === m.id && f.room === index)?.worker
          }
          defaultOpen={!collapsed}
        />
      ))}
    </div>
  );
}
export function RoomRow({
  game,
  act,
  building: b,
  index,
  label,
  worker,
  defaultOpen = true,
}: {
  game: GameState;
  act: Act;
  building: Building;
  index: number;
  label: string;
  worker?: string | null;
  /** 빈 칸의 개발 고르기를 처음부터 펼쳐 둘지 */
  defaultOpen?: boolean;
}) {
  const room = b.rooms[index],
    [target, setTarget] = useState<Facility>(
      b.allowedFacilities.find((f) => f !== room.facility) ??
        b.allowedFacilities[0],
    ),
    [open, setOpen] = useState(defaultOpen && !room.facility && !room.build);
  const quote = roomQuote(b, index, target);
  return (
    <div className={`room-row ${room.facility ? "built" : "empty"}`}>
      <div className="room-row-head">
        <b>{label}</b>
        <span>
          {room.build
            ? `${FACILITIES[room.build.target].name} 공사 ${Math.round(room.build.progress)}%`
            : room.facility
              ? `${FACILITIES[room.facility].name}${
                  FACILITIES[room.facility].resource || room.facility === "barracks"
                    ? ` · ${worker ? game.people.find((p) => p.id === worker)?.name : "인력 대기"}`
                    : ""
                }`
              : "개척 가능 공간"}
        </span>
        {!room.build && (
          <button
            className="link-button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "접기 ▴" : room.facility ? "재개발 ▾" : "개발 ▾"}
          </button>
        )}
      </div>
      {room.build && (
        <JobProgress game={game} act={act} building={b.id} room={index} />
      )}
      {!room.build && open && (
        <div className="room-picker">
          <select
            aria-label={`${label} 시설`}
            value={target}
            disabled={game.ended || game.pendingSuccession}
            onChange={(e) => setTarget(e.target.value as Facility)}
          >
            {Object.entries(FACILITIES).map(([key, f]) => (
              <option
                key={key}
                value={key}
                disabled={
                  !b.allowedFacilities.includes(key as Facility) ||
                  key === room.facility
                }
              >
                {f.name}{" "}
                {b.allowedFacilities.includes(key as Facility)
                  ? `· 적합 ×${b.suitability[key as Facility].toFixed(2)}`
                  : "· 설치 불가"}
              </option>
            ))}
          </select>
          <p className="action-help">
            {FACILITIES[target].description}
            {FACILITIES[target].resource &&
              ` · 숙련 1 주민 1명 ${(FACILITIES[target].amount * quote.fit).toFixed(2)}/h`}
          </p>
          <JobButton
            key={target}
            game={game}
            act={act}
            primary={!room.facility}
            command={{
              type: "room",
              building: b.id,
              room: index,
              facility: target,
            }}
          >
            {room.facility ? "재개발 · 인원 정하기" : "잔해 치우고 개발 · 인원 정하기"}
          </JobButton>
        </div>
      )}
    </div>
  );
}

// 증축(층 올리기)과 병합(단지화). 별관을 선택해도 본관 기준으로 보여 준다.
export function GrowthControls({
  game,
  building,
  act,
}: {
  game: GameState;
  building: Building;
  act: Act;
}) {
  if (building.owner !== "player") return null;
  const main = complexMain(game, building),
    members = complexMembers(game, main),
    max = complexMaxLevel(game, main);
  if (!["operating", "restoring"].includes(main.status)) return null;
  if (main.status === "restoring" && main.project?.kind === "restore")
    return <JobProgress game={game} act={act} building={main.id} />;
  const running = main.status === "restoring" && main.project && (
    <JobProgress game={game} act={act} building={main.id} />
  );
  const neighbors = mergeNeighbors(game, main);
  // 쉘터: 지하로 한 층씩 판다(병합 없음).
  if (main.id === 0)
    return (
      <div className="growth-controls">
        <div className="subheading">
          <span>쉘터 굴착 · 지하 {main.level - 1}층까지</span>
          <strong>
            {main.level}
            <small> / {max}단계</small>
          </strong>
        </div>
        <p className="action-help">
          지상 출입층 + 지하 {main.level - 1}층 · 칸 {main.rooms.length}개
          <br />
          칸 밖 기초 작업과 기본 수용 {ECONOMY.housing}명은 굴착과 상관없이
          유지됩니다.
        </p>
        {running}
        {running ? null : main.level < max ? (
          <JobButton
            game={game}
            act={act}
            command={{ type: "expand", building: 0 }}
          >
            지하 {main.level}층 암반 굴착 · 빈 칸 +{ROOMS.base}
          </JobButton>
        ) : (
          <p className="action-help">가장 깊은 지하 {max - 1}층까지 팠습니다.</p>
        )}
      </div>
    );
  return (
    <div className="growth-controls">
      <div className="subheading">
        <span>건물 발전 · {growthStage(main.level)}</span>
        <strong>
          {main.level}
          <small> / {max}단계</small>
        </strong>
      </div>
      <p className="action-help">
        {members.length > 1
          ? `${members.map((m) => m.name).join(" · ")} (${members.length}동 단지)`
          : "독립 건물"}
        <br />
        생산 ×{growthOutput(game, main).toFixed(2)} · 칸{" "}
        {roomsOf(game, main).length}개 · 저장 +
        {GROWTH.storagePerLevel * (main.level - 1) * members.length}
      </p>
      {running}
      {!running && main.level < max && (
        <JobButton
          game={game}
          act={act}
          command={{ type: "expand", building: main.id }}
        >
          {main.level + 1}단계 증축
          {growthStage(main.level + 1) !== growthStage(main.level)
            ? ` → ${growthStage(main.level + 1)}`
            : ""}{" "}
          · 한 층(동마다 빈 칸 +2)
        </JobButton>
      )}
      {main.level >= max && members.length < GROWTH.maxComplex && (
        <p className="action-help">
          {members.length}동 상한 {max}단계. 이웃 블록을 병합할 때마다 상한이{" "}
          {GROWTH.levelsPerAnnex}단계씩 오릅니다 (최대 {GROWTH.maxComplex}동).
          {main.level >= GROWTH.podiumLevels &&
            " 포디움 위로는 단지 전체가 하나의 탑으로 올라갑니다."}
        </p>
      )}
      {!running &&
        members.length < GROWTH.maxComplex &&
        neighbors.map((t) => (
          <JobButton
            key={t.id}
            game={game}
            act={act}
            command={{ type: "merge", building: main.id, target: t.id }}
          >
            {t.name}와(과) 병합 · 칸 +{t.rooms.length}
          </JobButton>
        ))}
      {members.length < GROWTH.maxComplex && !neighbors.length && (
        <p className="action-help">
          맞닿은 블록의 운영 건물을 연결동으로 병합하면 그 건물의 칸이
          시설 그대로 단지에 합쳐집니다. 낮은 단계는 본관 단계로 함께
          재건됩니다.
        </p>
      )}
    </div>
  );
}
