import { useEffect, useRef, useState, type ReactNode } from "react";
import { nameWithTitles } from "../../titles";
import PersonName from "../../PersonName";
import { Application } from "pixi.js";
import { loadDistrictRooms, roomArtUrl } from "./DistrictRoomArt";
import {
  ChevronsUp,
  ChevronLeft,
  ChevronRight,
  Hammer,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { WorldProps } from "../GameShell";
import type { GamePresentation } from "../presentation/GamePresentation";
import { BuildingScene } from "./BuildingScene";
import RendererStats from "../hud/RendererStats";
import { GrowthControls, RoomControls } from "../../Management";
import ResidentProfile from "./ResidentProfile";
import FloatingPanel, { type Point } from "../FloatingPanel";
import { visualDiagnostics, type RenderMetrics } from "../performance";
import FacilityPicker, { CrewDialog } from "./FacilityPicker";
import RoomPeople from "./RoomPeople";
import { openTavern } from "../hud/Tavern";
import { JobButton, JobProgress } from "../../JobControls";
import { actionInfo, roomWorkBlocker } from "../../engine";
import { adjacencyEffects, effectText } from "../../adjacency";
import { LEVELS, levelOutput, roomLevel, upgradeBlocker, upgradeQuote } from "../../progression";
import { buildingDisplayName, complexMain, needsRepair, nextExpandLevel, roomSlots } from "../../buildings";
import { FACILITIES, facilityName, stageLabel } from "../../data";
import { MASTERY_NAMES, masteryLevel, type MasteryArea } from "../../residents";
import {
  CHOICE_NAMES,
  INCIDENT_NAMES,
  incidentAt,
  incidentChoices,
  incidentCost,
  incidentText,
} from "../../incidents";
import type { Building, Command, GameState } from "../../model";
import "./building.css";

/**
 * 칸 정보 창의 행동 블록(시안 A+C): 위 얇은 구분선 → 작은 제목(왼쪽)·한 줄 설명(오른쪽) → 버튼 → 비용 칩.
 * 개척·굴착·업그레이드·공사 중이 모두 이 모양을 쓴다.
 */
function ActionBlock({
  label,
  sub,
  chips,
  negative = false,
  children,
}: {
  label: string;
  sub?: string;
  /** 버튼 아래 비용·조건 칩(negative면 붉은 칩: 할 수 없는 이유) */
  chips?: string[];
  negative?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="room-action">
      <div className="room-action-head">
        <b>{label}</b>
        {sub && <span>{sub}</span>}
      </div>
      {children}
      {chips && chips.length > 0 && (
        <div className={`room-action-chips ${negative ? "negative" : ""}`}>
          {chips.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}
    </div>
  );
}
/** "자재 13 선납 · 1명 4분 ~ 4명 1분 18초 · …" 같은 안내를 칩으로 */
const toChips = (text: string) => text.split(" · ").filter(Boolean);

/** 건물 칸(슬롯)의 행동: 빈 칸은 개척, 지은 칸은 업그레이드(+재개발), 공사 중이면 진행 */
function RoomActions({
  game,
  act,
  building: b,
  index,
}: {
  game: GameState;
  act: (c: Command) => void;
  building: Building;
  index: number;
}) {
  const [picking, setPicking] = useState(false),
    [upgrading, setUpgrading] = useState(false),
    room = b.rooms[index],
    // 굴착·증축·병합 공사 중이면 칸 공사를 할 수 없다(이유를 붉은 칩으로)
    notReady = roomWorkBlocker(game, b),
    locked = game.ended || game.pendingSuccession || !!notReady;
  const picker = picking && (
    <FacilityPicker
      game={game}
      act={act}
      building={b}
      index={index}
      label={`${index + 1}번 칸`}
      onClose={() => setPicking(false)}
    />
  );
  if (room.build) {
    const target = facilityName(room.build.target, room.build.level ?? 1);
    return (
      <ActionBlock
        label="공사 중"
        sub={`${target} ${room.build.level ? `${room.build.level}단계 업그레이드` : room.facility ? "재개발" : "개발"}`}
      >
        <JobProgress game={game} act={act} building={b.id} room={index} />
      </ActionBlock>
    );
  }
  if (!room.facility)
    return (
      <ActionBlock
        label="개척"
        sub={`${index + 1}번 칸 · 잔해를 치우고 시설을 짓습니다`}
        negative={!!notReady}
        chips={[notReady ?? "비용은 시설을 고를 때"]}
      >
        <button className="primary-button room-develop" disabled={locked} onClick={() => setPicking(true)}>
          개척
        </button>
        {picker}
      </ActionBlock>
    );
  const level = roomLevel(room),
    facility = room.facility,
    quote = upgradeQuote(b, index),
    blocked = upgradeBlocker(game, b, index),
    short = quote
      ? game.resources.materials < quote.materials
        ? `자재 ${quote.materials} 필요`
        : game.parts < quote.parts
          ? `부품 ${quote.parts} 필요 · 보유 ${game.parts}`
          : ""
      : "",
    gain =
      facility === "housing"
        ? `수용 +${LEVELS.housing}`
        : facility === "barracks"
          ? "경비 자리 +1"
          : facility === "tavern"
            ? "동시 의뢰 +1"
          : `효율 ×${levelOutput(level + 1).toFixed(1)}`;
  return (
    <ActionBlock
      label="시설"
      sub={`${stageLabel(facility, level)} / ${LEVELS.max}`}
      negative={!!notReady || (!!quote && (!!blocked || !!short))}
      chips={
        notReady
          ? [notReady]
          : !quote
          ? ["최고 단계"]
          : blocked
            ? [blocked]
            : short
              ? [short]
              : [`자재 ${quote.materials}`, `부품 ${quote.parts} · 보유 ${game.parts}`, gain]
      }
    >
      {facility === "tavern" && (
        <button className="primary-button room-develop tavern-enter" onClick={openTavern}>
          술집 들어가기
        </button>
      )}
      {quote && (
        <button
          className={`${facility === "tavern" ? "secondary-button" : "primary-button"} room-develop`}
          disabled={!!blocked || !!short || locked}
          onClick={() => setUpgrading(true)}
        >
          {quote.next}단계 업그레이드 → {facilityName(facility, quote.next)}
        </button>
      )}
      <button className="link-button room-action-link" disabled={locked} onClick={() => setPicking(true)}>
        다른 시설로 재개발
      </button>
      {picker}
      {upgrading && quote && (
        <CrewDialog
          game={game}
          act={act}
          command={{ type: "upgrade", building: b.id, room: index }}
          kicker={`${buildingDisplayName(b)} · ${index + 1}번 칸`}
          title={`${facilityName(facility, level)} → ${facilityName(facility, quote.next)}`}
          detail={`끝나면 ${gain}. 공사 중에는 이 칸이 멈춥니다. 재개발하면 1단계로 돌아갑니다.`}
          onClose={() => setUpgrading(false)}
        />
      )}
    </ActionBlock>
  );
}

/** 칸에 생긴 운영 중 사건과 대응 버튼 */
function IncidentPanel({
  game,
  act,
  building,
  room,
}: {
  game: GameState;
  act: (c: Command) => void;
  building: number;
  room: number;
}) {
  const i = incidentAt(game, building, room);
  if (!i) return null;
  const { title, body } = incidentText(game, i),
    locked = game.ended || game.pendingSuccession;
  return (
    <div className={`incident-panel ${i.kind}`} role="alert">
      <b>
        <AlertTriangle size={14} /> {title}
      </b>
      <p>{body}</p>
      <div className="incident-actions">
        {incidentChoices(i).map((choice) => {
          const cost = incidentCost(game, i, choice),
            short =
              game.resources.materials < cost.materials
                ? `자재 ${cost.materials} 부족`
                : game.resources.power < cost.power
                  ? `전력 ${cost.power} 부족`
                  : "",
            price =
              [cost.materials ? `자재 ${cost.materials}` : "", cost.power ? `전력 ${cost.power}` : ""]
                .filter(Boolean)
                .join(" · ") || "비용 없음";
          return (
            <button
              key={choice}
              className={choice === "repair" || choice === "drain" ? "primary-button" : "secondary-button"}
              disabled={locked || !!short}
              title={short || price}
              onClick={() => act({ type: "incident", incident: i.id, choice })}
            >
              {CHOICE_NAMES[choice]}
              <span>{short || price}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 이 칸이 받는 칸 배치 효과(옆·위아래 칸 시설) */
function AdjacencyList({ building, index }: { building: Building; index: number }) {
  const facility = building.rooms[index]?.facility;
  if (!facility) return null;
  const effects = adjacencyEffects(building, index),
    housing = facility === "housing";
  return (
    <div className="room-adjacency">
      <span>칸 배치</span>
      {effects.length ? (
        <ul>
          {effects.map((e, i) => (
            <li key={i} className={e.value > 0 ? "good" : "bad"}>
              {e.label} {effectText(e, housing)} <small>· {e.detail}</small>
            </li>
          ))}
        </ul>
      ) : (
        <small>
          {housing
            ? "주변 영향 없음 · 수경 농장 옆이면 휴식이 늘고, 발전·작업장 옆은 시끄럽습니다"
            : "주변 영향 없음"}
        </small>
      )}
    </div>
  );
}

/** 수리가 필요한가: 확보만 한 폐허, 낡은 시설이 낮은 효율로 도는 건물, 수리 공사 중 */
function repairState(game: GameState, building: Building): "needed" | "working" | null {
  const main = complexMain(game, building);
  if (main.owner !== "player") return null;
  if (main.status === "restoring" && (main.project?.kind ?? "restore") === "restore") return "working";
  if (main.status === "secured" || (main.status === "operating" && needsRepair(main))) return "needed";
  return null;
}
/** 건물 수리(건물 조작 패널 맨 위): 수리 전이면 효율·비용과 수리 시작(인원 고르기), 수리 중이면 진행 막대·인원 조정 */
function RepairControl({
  game,
  act,
  building,
}: {
  game: GameState;
  act: (c: Command) => void;
  building: Building;
}) {
  const main = complexMain(game, building),
    state = repairState(game, building);
  if (!state) return null;
  const old = main.rooms[0]?.facility ?? null,
    pct = Math.round((main.condition ?? 1) * 100),
    open = roomSlots(main),
    sub = old
      ? `낡은 ${facilityName(old)} · 효율 ${pct}% → 수리하면 100% · 빈 칸 ${open}개`
      : `폐허 · 수리하면 빈 칸 ${open}개`;
  if (state === "working")
    return (
      <ActionBlock label="수리 중" sub={sub}>
        <JobProgress game={game} act={act} building={main.id} />
      </ActionBlock>
    );
  return (
    <ActionBlock label={main.scars === "battle" ? "전투 피해 수리" : "건물 수리"} sub={sub}>
      <JobButton primary game={game} act={act} command={{ type: "restore", building: main.id }}>
        수리 시작
      </JobButton>
    </ActionBlock>
  );
}

/**
 * 막힌 칸: 쉘터는 암반 굴착(한 번에 한 칸), 다른 건물은 증축(한 번에 한 층 · 단지 동마다 칸 +2).
 * 누르면 바로 인원 고르기, 공사 중이면 진행 막대.
 */
function GrowControl({
  game,
  act,
  building,
}: {
  game: GameState;
  act: (c: Command) => void;
  building: Building;
}) {
  const [open, setOpen] = useState(false);
  const main = complexMain(game, building),
    shelter = main.id === 0,
    next = nextExpandLevel(main),
    verb = shelter ? "굴착" : "증축",
    sub = shelter ? `지하 ${next - 1}층 · 빈 칸 +1` : `${next}단계 · ${next}층 · 동마다 빈 칸 +2`;
  if (main.project?.kind === "expand")
    return (
      <ActionBlock label={`${verb} 중`} sub={sub}>
        <JobProgress game={game} act={act} building={main.id} />
      </ActionBlock>
    );
  const command: Command = { type: "expand", building: main.id },
    info = actionInfo(game, command),
    // 인원 문제는 인원 고르기에서 정한다
    blocked = !info.allowed && !info.reason.includes("인원"),
    title = shelter ? `지하 ${next - 1}층 암반 굴착` : `${next}단계 증축`;
  return (
    <ActionBlock
      label={verb}
      sub={sub}
      negative={blocked}
      chips={blocked ? [info.reason] : toChips(info.cost.replace(" 선납", ""))}
    >
      <button
        className="primary-button room-develop"
        disabled={blocked || game.ended || game.pendingSuccession}
        onClick={() => setOpen(true)}
      >
        {verb}
      </button>
      {open && (
        <CrewDialog
          game={game}
          act={act}
          command={command}
          kicker={`${buildingDisplayName(main)} · ${verb}`}
          title={title}
          detail={
            shelter
              ? "굴착이 끝나면 이 칸이 빈 칸으로 열립니다. 굴착 중에도 쉘터 칸은 그대로 운영합니다."
              : `완공 후 이름: ${buildingDisplayName(main, next)}. 단지의 동마다 빈 칸 2개가 열리고, 공사 중에는 단지 생산이 멈춥니다.`
          }
          onClose={() => setOpen(false)}
        />
      )}
    </ActionBlock>
  );
}
export default function BuildingView({
  presentation,
  game,
  act,
  onView,
  onManageBuilding,
  session,
}: WorldProps & { presentation: GamePresentation }) {
  const b = presentation.interior,
    host = useRef<HTMLDivElement>(null),
    scene = useRef<BuildingScene | null>(null),
    latest = useRef(b),
    [room, setRoom] = useState(session?.interiors[b.id]?.room ?? ""),
    [person, setPerson] = useState(session?.interiors[b.id]?.person ?? ""),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [metrics, setMetrics] = useState<RenderMetrics | null>(null),
    [motion, setMotion] = useState(0),
    // 오른쪽 건물 조작 패널. 기본은 접힘, 오른쪽 손잡이(휴대폰은 '조작' 버튼도)로 접고 편다.
    // 수리가 필요한 건물이면 들어오자마자 펼쳐 둔다
    [panel, setPanel] = useState(() => !!game.buildings[b.id] && repairState(game, game.buildings[b.id]) === "needed"),
    // 오른쪽 조작 패널의 접고 펴는 구역
    [sections, setSections] = useState({ repair: true, growth: true, rooms: true }),
    // 칸·주민 정보 창의 마지막 위치(끌어서 옮긴 자리)
    inspectorPos = useRef<Point | null>(null),
    // 고른 방의 단면 이미지(주민 포함). 열려 있는 동안 몇 초마다 다시 찍어 움직임을 반영한다.
    [roomImage, setRoomImage] = useState<string | null>(null);
  const raw = game.buildings[b.id],
    controls = b.accessible && !!raw;
  latest.current = b;
  const selection = useRef({ room, person });
  selection.current = { room, person };
  const selectInterior = (nextRoom: string, nextPerson: string) => {
    setRoom(nextRoom);
    setPerson(nextPerson);
    if (session) {
      const entry = (session.interiors[b.id] ??= { room: "", person: "" });
      entry.room = nextRoom;
      entry.person = nextPerson;
    }
  };

  useEffect(() => {
    setRoom(session?.interiors[b.id]?.room ?? "");
    setPerson(session?.interiors[b.id]?.person ?? "");
    setReady(false);
    setError("");
    if (!b.accessible) return;
    let cancelled = false,
      created: BuildingScene | null = null;
    const app = new Application();
    void app
      .init({
        width: host.current?.clientWidth ?? 1000,
        height: host.current?.clientHeight ?? 700,
        preference: "webgl",
        background: 0x16272c,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 1.5),
        autoDensity: true,
      })
      .then(async () => {
        const roomArt = await loadDistrictRooms(
          b.layout.floors.flatMap((floor) => floor.rooms.map((room) => room.kind)),
        );
        if (cancelled || !host.current) {
          app.destroy(true, { children: true });
          return;
        }
        host.current.appendChild(app.canvas);
        created = new BuildingScene(
          app,
          host.current,
          latest.current,
          {
            room: (id) => {
              selectInterior(id, "");
            },
            resident: (id) => {
              selectInterior("", id);
            },
            empty: () => {
              const cur = selection.current;
              if (cur.room || cur.person) selectInterior("", "");
            },
            metrics: setMetrics,
            motion: setMotion,
          },
          session
            ? (session.interiors[b.id] ??= { room: "", person: "" })
            : undefined,
          roomArt,
        );
        created.update(
          latest.current,
          selection.current.room,
          selection.current.person,
        );
        scene.current = created;
        setReady(true);
      })
      .catch((e) => {
        if (!cancelled) {
          setError("건물 그래픽을 초기화하지 못했습니다.");
          visualDiagnostics.errors.push(String(e));
        }
      });
    return () => {
      cancelled = true;
      created?.destroy();
      scene.current = null;
    };
    // 칸을 짓거나 증축하면 칸 구성이 바뀌므로 단면을 다시 그린다.
  }, [b.id, b.accessible, b.layoutKey]);
  useEffect(() => {
    scene.current?.update(b, room, person);
  }, [b, room, person]);
  // 칸 정보 창 위쪽 그림: 칸 그림이 있으면 고정 그림, 없는 칸(선술집·화학 창고·빈 칸 등)만 단면을 한 번 찍는다
  // (예전엔 3초마다 단면을 다시 찍었다)
  const heroKind = b.rooms.find((r) => r.id === room)?.kind;
  useEffect(() => {
    setRoomImage(null);
    if (!room || !ready || !heroKind || roomArtUrl(heroKind)) return;
    let alive = true;
    void scene.current?.snapshot(room).then((src) => {
      if (alive && src) setRoomImage(src);
    });
    return () => {
      alive = false;
    };
  }, [room, ready, b.layoutKey, heroKind]);
  const selectedRoom = b.rooms.find((r) => r.id === room),
    selectedPerson = b.residents.find((r) => r.id === person),
    visible = b.residents.filter((r) => r.present),
    troubles = game.incidents.filter((i) => i.building === b.id);
  return (
    <div
      className={`building-view ${controls ? "with-panel" : ""} ${panel ? "panel-open" : ""}`}
      data-testid="building-view"
      data-building-id={b.id}
      data-ready={ready}
      data-motion-ticks={motion}
      data-paused={b.paused}
    >
      <div
        className="building-canvas"
        ref={host}
        tabIndex={0}
        aria-label="건물 단면 · 위아래로 스크롤, Ctrl+휠로 확대"
        onKeyDown={(e) => {
          // 화살표·PageUp/Down은 브라우저 기본 스크롤. F는 맨 위로(배율 초기화), +/-는 확대·축소.
          const k = e.key.toLowerCase();
          if (k === "f") scene.current?.fit();
          else if (k === "+" || k === "=") scene.current?.zoomBy(1);
          else if (k === "-") scene.current?.zoomBy(-1);
        }}
      />
      <header className="building-title">
        <span>
          {b.representative
            ? "REFUGE / UNDERGROUND"
            : "OUTPOST / FACILITY SECTION"}
        </span>
        <h1>{b.name}</h1>
        <p>
          {b.statusName} · {b.facility} · 현장 {visible.length}명
          {b.offsite > 0 ? ` / 외근 ${b.offsite}명` : ""}
        </p>
      </header>
      {(!b.accessible || error) && (
        <div className="world-loading interior-fallback" role="alert">
          <h2>{error || "아직 확보하지 않은 건물입니다."}</h2>
          <p>점령과 복구는 기존 게임 규칙에 따라 진행합니다.</p>
          <button onClick={() => onView("management")}>
            관리 화면에서 계속
          </button>
        </div>
      )}
      <div className="interior-controls" aria-label="건물 카메라 조작">
        <button aria-label="맨 위로" title="맨 위로 · 원래 크기" onClick={() => scene.current?.fit()}>
          <ChevronsUp size={16} />
        </button>
        <button
          aria-label="내부 위로 스크롤"
          title="위로"
          onClick={() => scene.current?.scrollBy(-1)}
        >
          <ArrowUp size={16} />
        </button>
        <button
          aria-label="내부 아래로 스크롤"
          title="아래로"
          onClick={() => scene.current?.scrollBy(1)}
        >
          <ArrowDown size={16} />
        </button>
        <button
          aria-label="확대"
          title="확대 (Ctrl+휠)"
          onClick={() => scene.current?.zoomBy(1)}
        >
          <ZoomIn size={16} />
        </button>
        <button
          aria-label="축소"
          title="축소 (Ctrl+휠)"
          onClick={() => scene.current?.zoomBy(-1)}
        >
          <ZoomOut size={16} />
        </button>
        {controls && (
          <button
            className="panel-toggle"
            aria-pressed={panel}
            onClick={() => setPanel((v) => !v)}
          >
            <Hammer size={16} />
            조작
          </button>
        )}
      </div>
      {controls && (
        <button
          className="panel-edge"
          aria-expanded={panel}
          aria-label={panel ? "건물 조작 접기" : "건물 조작 펴기"}
          title={panel ? "건물 조작 접기" : "건물 조작 펴기"}
          onClick={() => setPanel((v) => !v)}
        >
          {panel ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          건물 조작
        </button>
      )}
      {controls && (
        <aside className="building-panel" aria-label="건물 조작">
          <div className="building-panel-head">
            <b>건물 조작</b>
            <button
              className="building-panel-close"
              aria-label="건물 조작 닫기"
              onClick={() => setPanel(false)}
            >
              ×
            </button>
          </div>
          {repairState(game, raw) && (
            <details
              className="panel-section panel-repair"
              open={sections.repair}
              onToggle={(e) => {
                const open = e.currentTarget.open;
                setSections((s) => (s.repair === open ? s : { ...s, repair: open }));
              }}
            >
              <summary>건물 수리</summary>
              <RepairControl game={game} act={act} building={raw} />
            </details>
          )}
          <details
            className="panel-section"
            open={sections.growth}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setSections((s) => (s.growth === open ? s : { ...s, growth: open }));
            }}
          >
            <summary>{raw.id === 0 ? "쉘터 굴착" : "증축·병합"}</summary>
            <GrowthControls game={game} building={raw} act={act} />
          </details>
          <details
            className="panel-section"
            open={sections.rooms}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setSections((s) => (s.rooms === open ? s : { ...s, rooms: open }));
            }}
          >
            <summary>
              건물 칸
              <small>
                {raw.rooms.filter((r) => r.facility).length}/{raw.rooms.length}
              </small>
            </summary>
            <RoomControls game={game} building={raw} act={act} collapsed />
          </details>
        </aside>
      )}
      {controls && repairState(game, raw) === "needed" && !panel && (
        // 수리가 필요하다는 띠: 누르면 건물 조작 패널의 수리 칸을 펼친다
        <button
          className="repair-banner"
          onClick={() => {
            setPanel(true);
            setSections((s) => ({ ...s, repair: true }));
          }}
        >
          🔧 {raw.scars === "battle" ? "전투 피해 · 수리 필요" : "수리 필요"}
          <small>눌러서 수리</small>
        </button>
      )}
      <div className="interior-lists">
        {troubles.length > 0 && (
          <details className="incident-list" open>
            <summary>
              <AlertTriangle size={13} /> 사건 · {troubles.length}건
            </summary>
            {troubles.map((i) => {
              const r = b.layout.floors.flatMap((f) => f.rooms).find((x) => x.slot === i.room);
              return (
                <button
                  key={i.id}
                  aria-pressed={r?.id === room}
                  onClick={() => {
                    if (!r) return;
                    selectInterior(r.id, "");
                    scene.current?.focusFloor(r.floor);
                  }}
                >
                  {i.room + 1}번 칸 {INCIDENT_NAMES[i.kind]}
                  <small>{incidentText(game, i).where.replace(/^.*?\d+번 칸 ?/, "") || " "}</small>
                </button>
              );
            })}
          </details>
        )}
        <details>
          <summary>현장 주민 · {visible.length}명</summary>
          {visible.map((p) => (
            <button
              key={p.id}
              aria-pressed={p.id === person}
              onClick={() => {
                selectInterior("", p.id);
                const r = b.layout.floors
                  .flatMap((f) => f.rooms)
                  .find((r) => r.id === p.roomId);
                if (r) scene.current?.focusFloor(r.floor);
              }}
            >
              <PersonName game={game} person={p} />
              <small>{p.task}</small>
            </button>
          ))}
        </details>
      </div>
      {(selectedRoom || selectedPerson) && (
        <FloatingPanel
          className="interior-inspector"
          label="내부 선택 정보"
          memory={inspectorPos}
        >
          <button
            className="inspector-close"
            aria-label="선택 정보 닫기"
            onClick={() => {
              selectInterior("", "");
            }}
          >
            ×
          </button>
          {selectedPerson ? (
            <>
              <ResidentProfile
                game={game}
                act={act}
                person={selectedPerson.id}
                liveState={scene.current?.residentState(selectedPerson.id)}
              />
              <small>표시 이동은 생산 계산을 지연시키지 않습니다.</small>
            </>
          ) : (
            selectedRoom && (
              <>
                <div className="room-hero">
                  {(roomArtUrl(selectedRoom.kind) ?? roomImage) ? (
                    <img src={roomArtUrl(selectedRoom.kind) ?? roomImage!} alt={`${selectedRoom.label} 모습`} />
                  ) : (
                    <div className="room-hero-empty" aria-hidden />
                  )}
                  <div className="room-hero-heading">
                    <span>ROOM / {selectedRoom.kind.toUpperCase()}</span>
                    <small>{selectedRoom.active ? "운영 중" : "비가동"}</small>
                  </div>
                </div>
                <h2>{selectedRoom.label}</h2>
                {selectedRoom.slot !== null && controls && (
                  <IncidentPanel game={game} act={act} building={b.id} room={selectedRoom.slot} />
                )}
                <p>
                  {selectedRoom.active ? "운영 중" : "비가동 공간"} · 배정{" "}
                  {selectedRoom.workers.length}명
                </p>
                <p>
                  {selectedRoom.output || "현재 실제 생산 시설이 없습니다."}
                </p>
                {selectedRoom.warning && (
                  <p className="warning">{selectedRoom.warning}</p>
                )}
                {selectedRoom.slot !== null && raw?.rooms[selectedRoom.slot]?.facility && (
                  <AdjacencyList building={raw} index={selectedRoom.slot} />
                )}
                {selectedRoom.progress !== null && !(selectedRoom.slot !== null && raw?.rooms[selectedRoom.slot]?.build) && (
                  <progress max={100} value={selectedRoom.progress} />
                )}
                {selectedRoom.kind === "locked" && raw && controls && (
                  <GrowControl game={game} act={act} building={raw} />
                )}
                {selectedRoom.slot !== null && raw?.rooms[selectedRoom.slot] && controls && (
                  <RoomPeople game={game} act={act} building={raw} index={selectedRoom.slot} />
                )}
                {selectedRoom.slot !== null && raw?.rooms[selectedRoom.slot] && controls && (
                  <RoomActions
                    key={`${b.id}:${selectedRoom.slot}`}
                    game={game}
                    act={act}
                    building={raw}
                    index={selectedRoom.slot}
                  />
                )}
                {/* 시설 칸은 위 '칸 인원' 블록이 보여 주므로, 그 밖(출입구·공사 현장 등)만 이름 줄 */}
                {!(selectedRoom.slot !== null && raw?.rooms[selectedRoom.slot]?.facility && !raw.rooms[selectedRoom.slot].build) && (
                <small>
                  {selectedRoom.workers
                    .map((id) => {
                      // 일하는 주민과 그 분야 작업 숙련
                      const p = game.people.find((x) => x.id === id),
                        f = selectedRoom.slot !== null ? raw?.rooms[selectedRoom.slot]?.facility : null,
                        area = f ? (FACILITIES[f].resource ?? (f === "barracks" ? "guard" : null)) : null,
                        level = p && area ? masteryLevel(p, area) : 0;
                      return p ? `${nameWithTitles(game, p)}${level ? ` (${MASTERY_NAMES[area as MasteryArea]} ${level})` : ""}` : "";
                    })
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                )}
              </>
            )
          )}
        </FloatingPanel>
      )}
      {b.warning && (
        <div className="interior-caption">
          <b>{b.warning}</b>
        </div>
      )}
      <RendererStats metrics={metrics} />
    </div>
  );
}
