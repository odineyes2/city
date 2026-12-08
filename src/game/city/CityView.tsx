import {
  Component,
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { Canvas } from "@react-three/fiber";
import {
  MapPin,
  Expand,
  RotateCcw,
  RotateCw,
  Building2,
  Settings2,
  Grid3x3,
  Box,
  Undo2,
} from "lucide-react";
import type { WorldProps } from "../GameShell";
import type { GamePresentation } from "../presentation/GamePresentation";
import CityScene from "./CityScene";
import LandmarkCard from "./LandmarkCard";
import { landmarkById, type LandmarkId } from "./landmarks";
import CityGridLegend from "./CityGridLegend";
import BuildingPortrait from "./BuildingPortrait";
import { diffEvents, EVENT_SECONDS } from "./cityEvents";
import type { PlayingEvent } from "./CityEventEffects";
import type { CameraAction, CameraIntent } from "./CityCamera";
import { supportsWebGL } from "./WebGLSupport";
import { ActionButton } from "../../Management";
import { ClaimButtons } from "./ClaimCheck";
import DistrictInfo from "./DistrictInfo";
import { JobButton, JobProgress, useNow } from "../../JobControls";
import { crewPeople, findJob, formatDuration, liveProgress, remainingMs } from "../../jobs";
import type { Building, GameState } from "../../model";
import { complexMain, needsRepair } from "../../buildings";
import { ECONOMY } from "../../config";
import { visualDiagnostics, type RenderMetrics } from "../performance";
import RendererStats from "../hud/RendererStats";
import { openTavern } from "../hud/Tavern";
import { buildingList } from "../hud/hudEvents";
import "./city.css";
import { PointerGesture } from "./CityInteraction";
const cameraOptions = {
  position: [10, 90, 35] as [number, number, number],
  zoom: 6.1,
  near: 0.5,
  far: 400,
};
const glOptions = {
  antialias: true,
  powerPreference: "high-performance" as const,
};
class SceneBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    visualDiagnostics.errors.push(error.message);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
export default function CityView({
  game,
  act,
  selected,
  onSelect,
  onView,
  onManageBuilding,
  onOpenVisitor,
  session,
  active = true,
  presentation,
}: WorldProps & { presentation: GamePresentation }) {
  const [supported] = useState(() => supportsWebGL()),
    [metrics, setMetrics] = useState<RenderMetrics | null>(null),
    [intent, setIntent] = useState<CameraIntent>({
      action: "overview",
      serial: 0,
    });
  const gesture = useRef(new PointerGesture());
  // 처음 화면에는 건물 카드를 띄우지 않는다(게임 시작 때 첫 블록이 눌린 것처럼 보이지 않게).
  // 관리 화면 등 밖에서 다른 건물을 고르면 그때 연다.
  const [selectionVisible, setSelectionVisible] = useState(false);
  const firstSelected = useRef(selected);
  useEffect(() => {
    if (selected !== firstSelected.current) setSelectionVisible(true);
    firstSelected.current = selected;
  }, [selected]);
  // 외곽 구조물(댐 등)을 고르면 건물 대신 구조물 카드를 띄운다. 건물을 고르면 풀린다.
  const [landmark, setLandmark] = useState<LandmarkId | null>(null);
  const selectLandmark = useCallback((id: LandmarkId) => {
    setSelectionVisible(true);
    setLandmark(id);
  }, []);
  // 같은 건물을 다시 눌러도 카드를 연다. 선택 ID는 카메라·관리 화면에서 계속 쓴다.
  // 구역 건물 목록(하단 "지도" 탭을 다시 누르면 열고 닫는다)
  const [listOpen, setListOpen] = useState(false);
  useEffect(() => buildingList.on(() => setListOpen((v) => !v)), []);
  const selectBuilding = useCallback((id: number) => {
    setSelectionVisible(true);
    setLandmark(null);
    onSelect(id);
  }, [onSelect]);
  // 건물 메뉴: PC는 우클릭(오른쪽 버튼을 끌지 않고 뗌), 휴대폰은 길게 누르기(0.55초, 움직이지 않음).
  const root = useRef<HTMLDivElement>(null),
    [menu, setMenu] = useState<{ id: number; x: number; y: number; at: number } | null>(null),
    pressTimer = useRef<number | undefined>(undefined),
    pressing = useRef(false);
  const showMenu = useCallback(
    (id: number, x: number, y: number) => {
      const r = root.current?.getBoundingClientRect();
      if (!r) return;
      selectBuilding(id);
      setMenu({
        id,
        x: Math.min(Math.max(8, x - r.left), r.width - 220),
        y: Math.min(Math.max(8, y - r.top), r.height - 150),
        at: performance.now(),
      });
    },
    [selectBuilding],
  );
  const cityRef = useRef(presentation.city);
  cityRef.current = presentation.city;
  const contextBuilding = useCallback(
    (id: number, x: number, y: number, kind: "right" | "press" | "open") => {
      if (kind === "open") {
        // 더블클릭: 확보한 건물은 바로 건물 보기, 아니면 선택만
        setMenu(null);
        selectBuilding(id);
        if (cityRef.current[id]?.owned) onView("building");
        return;
      }
      if (kind === "right") {
        if (!gesture.current.dragged) showMenu(id, x, y);
        return;
      }
      window.clearTimeout(pressTimer.current);
      pressTimer.current = window.setTimeout(() => {
        if (pressing.current && !gesture.current.dragged) {
          navigator.vibrate?.(15);
          showMenu(id, x, y);
        }
      }, 550);
    },
    // 도시 목록은 시계마다 새로 오므로 ref로 읽는다(콜백이 바뀌면 건물 전체가 다시 그려진다).
    [showMenu, selectBuilding, onView],
  );
  useEffect(() => {
    const release = () => {
      pressing.current = false;
      window.clearTimeout(pressTimer.current);
    };
    // 메뉴 밖을 누르거나 Esc면 닫는다.
    const outside = (e: PointerEvent) => {
      if (!(e.target as HTMLElement)?.closest?.(".city-menu")) setMenu(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", escape);
      window.clearTimeout(pressTimer.current);
    };
  }, []);
  useEffect(() => {
    if (!active) setMenu(null);
  }, [active]);
  // 길게 누른 손가락을 떼며 생기는 클릭이 바로 메뉴 항목을 누르지 않게 잠깐 막는다.
  const menuAction = (run: () => void) => () => {
    if (!menu || performance.now() - menu.at < 400) return;
    setMenu(null);
    run();
  };
  // 그리드 보기: 같은 3D 도시에서 효과를 끄고 블록 격자·소유·개발 정도를 바닥에 덧그린다.
  const [grid, setGrid] = useState(() => session?.cityGrid ?? false);
  // 순간 사건: 직전 게임 상태와 비교해 찾고, 재생 시간이 끝날 때까지 지도에 연출한다.
  const previousGame = useRef(game),
    eventKey = useRef(0),
    [playing, setPlaying] = useState<PlayingEvent[]>([]);
  useEffect(() => {
    const found = diffEvents(previousGame.current, game);
    previousGame.current = game;
    if (!found.length) return;
    const at = performance.now() / 1000;
    setPlaying((list) =>
      [
        ...list,
        ...found.map((e) => ({ ...e, key: ++eventKey.current, at })),
      ].slice(-12),
    );
  }, [game]);
  useEffect(() => {
    if (!playing.length) return;
    const t = window.setInterval(() => {
      const at = performance.now() / 1000;
      setPlaying((list) => {
        const alive = list.filter((e) => at - e.at < EVENT_SECONDS[e.kind]);
        return alive.length === list.length ? list : alive;
      });
    }, 400);
    return () => window.clearInterval(t);
  }, [playing.length]);
  // 지구 소개 문구는 접속 후 5초만 보인다.
  const [captionFaded, setCaptionFaded] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setCaptionFaded(true), 5000);
    return () => window.clearTimeout(t);
  }, []);
  const toggleGrid = useCallback(() => {
    setGrid((g) => {
      if (session) session.cityGrid = !g;
      return !g;
    });
    setIntent((i) => ({ action: "overview", serial: i.serial + 1 }));
  }, [session]);
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (
        (e.key === "g" || e.key === "G") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(e.target as HTMLElement)?.closest?.(
          'input,textarea,select,[contenteditable="true"]',
        )
      )
        toggleGrid();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, toggleGrid]);
  const report = useCallback((m: RenderMetrics) => setMetrics(m), []),
    b = presentation.city[selected] ?? presentation.city[0],
    raw = game.buildings[b.id];
  const camera = (action: CameraAction) =>
    setIntent((i) => ({ action, serial: i.serial + 1 }));
  const fallback = (
    <div className="world-loading gl-fallback" role="alert">
      <Building2 size={36} />
      <h1>3D 화면을 사용할 수 없습니다.</h1>
      <p>
        WebGL2 또는 그래픽 초기화가 지원되지 않습니다. 저장과 게임 운영은 관리
        화면에서 계속할 수 있습니다.
      </p>
      <button onClick={() => onView("management")}>관리 화면에서 계속</button>
    </div>
  );
  return (
    <div
      ref={root}
      className={`city-view ${grid ? "grid-mode" : ""}`}
      // 도시 화면에서는 브라우저 기본 우클릭 메뉴를 쓰지 않는다(건물 메뉴와 겹치지 않게).
      onContextMenu={(e) => e.preventDefault()}
      data-testid="city-view"
      data-rendering={active}
      data-grid={grid}
      data-events={playing.map((e) => `${e.kind}:${e.label}`).join("|")}
    >
      {supported ? (
        <SceneBoundary fallback={fallback}>
          <div
            className="city-canvas"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDownCapture={(e) => {
              gesture.current.down(e.clientX, e.clientY);
              pressing.current = e.pointerType === "touch";
            }}
            onPointerMoveCapture={(e) => {
              if (e.buttons) gesture.current.move(e.clientX, e.clientY);
            }}
            onPointerUpCapture={(e) =>
              gesture.current.move(e.clientX, e.clientY)
            }
            onClickCapture={(e) => {
              if (gesture.current.dragged) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
            tabIndex={active ? 0 : -1}
            aria-label="3D 도시 · 왼쪽 드래그 이동, 오른쪽 드래그 회전, 휠 줌"
            onKeyDown={(e) => {
              if (
                !active ||
                (e.target as HTMLElement).closest(
                  'input,textarea,select,[contenteditable="true"]',
                )
              )
                return;
              const keys: Record<string, CameraAction> = {
                ArrowLeft: "left",
                ArrowRight: "right",
                ArrowUp: "up",
                ArrowDown: "down",
                "+": "zoom-in",
                "-": "zoom-out",
                f: "focus",
                F: "focus",
                q: "rotate-left",
                Q: "rotate-left",
                e: "rotate-right",
                E: "rotate-right",
              };
              if (keys[e.key]) {
                e.preventDefault();
                camera(keys[e.key]);
              }
            }}
          >
            <Canvas
              frameloop={active ? "always" : "never"}
              shadows="percentage"
              orthographic
              camera={cameraOptions}
              dpr={[1, 1.5]}
              gl={glOptions}
              onPointerMissed={(e) => {
                if (active && e.type === "click" && e.button === 0 && !gesture.current.dragged) {
                  setSelectionVisible(false);
                  setLandmark(null);
                  setMenu(null);
                }
              }}
            >
              <CityScene
                presentation={presentation}
                selected={selected}
                onSelect={selectBuilding}
                onContext={contextBuilding}
                intent={intent}
                onMetrics={report}
                session={session}
                active={active}
                grid={grid}
                events={playing}
                visitors={game.visitors}
                onVisitor={onOpenVisitor}
                landmark={landmark}
                onLandmark={selectLandmark}
              />
            </Canvas>
          </div>
        </SceneBoundary>
      ) : (
        fallback
      )}
      {grid && <CityGridLegend buildings={presentation.city} />}
      {menu && presentation.city[menu.id] && (
        <div
          className="city-menu"
          role="menu"
          aria-label={`${presentation.city[menu.id].name} 메뉴`}
          style={{ left: menu.x, top: menu.y }}
        >
          <div className="city-menu-head">
            <b>{presentation.city[menu.id].name}</b>
            <small>
              {presentation.city[menu.id].known
                ? `${presentation.city[menu.id].owner} · ${presentation.city[menu.id].statusName}`
                : "소유 미확인"}
            </small>
          </div>
          <button
            role="menuitem"
            disabled={!presentation.city[menu.id].owned}
            onClick={menuAction(() => {
              onSelect(menu.id);
              onView("building");
            })}
          >
            <Building2 size={15} />
            건물 보기
            {!presentation.city[menu.id].owned && <small>확보 후 가능</small>}
          </button>
          <button
            role="menuitem"
            onClick={menuAction(() => {
              onSelect(menu.id);
              onManageBuilding?.();
              onView("management");
            })}
          >
            <Settings2 size={15} />
            건물 관리
          </button>
        </div>
      )}
      <div className={`district-caption ${captionFaded ? "faded" : ""}`}>
        <span>THE CITY AFTER THE FALL</span>
        <h1>폐허 위에, 다시.</h1>
        <p>
          새벽 지구 / {presentation.city.filter((b) => b.owned).length}개 거점 ·
          도시 외곽
        </p>
      </div>
      {/* 오른쪽 세로 막대: 자주 쓰는 카메라 조작만. 이동·확대는 드래그·휠·핀치와 방향키·+/-로 한다. */}
      <div className="city-toolbar" aria-label="도시 카메라 조작">
        <button
          className="grid-toggle"
          aria-pressed={grid}
          aria-label={grid ? "3D 도시 보기 (G)" : "그리드 보기 (G)"}
          title={grid ? "3D 도시 보기 (G)" : "그리드 보기 (G)"}
          onClick={toggleGrid}
        >
          {grid ? <Box size={18} /> : <Grid3x3 size={18} />}
        </button>
        {(
          [
            { id: "focus", label: "선택 건물 중심", icon: MapPin },
            { id: "overview", label: "도시 전체 보기", icon: Expand },
            { id: "rotate-left", label: "왼쪽 회전", icon: RotateCcw },
            { id: "rotate-right", label: "오른쪽 회전", icon: RotateCw },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            className={`toolbar-${item.id}`}
            aria-label={item.label}
            title={item.label}
            onClick={() => camera(item.id)}
          >
            <item.icon size={18} />
          </button>
        ))}
        <button
          className="toolbar-reset"
          aria-label="처음 시점으로"
          title="처음 시점으로 (위치·회전·확대)"
          onClick={() => camera("reset")}
        >
          <Undo2 size={17} />
        </button>
      </div>
      {listOpen && (
        // 구역 건물 목록: 하단 "지도" 탭을 다시 누르면 아래에서 올라온다(지도 위에 떠 있던 목록 대신)
        <div className="city-sheet-backdrop" onClick={() => setListOpen(false)}>
          <section className="city-sheet" aria-label="구역 건물 목록" onClick={(e) => e.stopPropagation()}>
            <button className="city-sheet-grab" aria-label="구역 건물 목록 닫기" onClick={() => setListOpen(false)} />
            <h3>
              구역 건물 <small>{presentation.city.filter((item) => item.known).length}동 · 미발견 건물은 지도에서 탐색</small>
            </h3>
            <div className="city-sheet-list">
              {presentation.city.filter((item) => item.known).map((item) => (
                <button
                  key={item.id}
                  aria-label={`${item.name} 선택`}
                  aria-pressed={item.id === selected}
                  onClick={() => {
                    selectBuilding(item.id);
                    camera("focus");
                    setListOpen(false);
                  }}
                >
                  <span>{String(item.id + 1).padStart(2, "0")}</span>
                  <b>{item.name}</b>
                  <small className={item.owned ? "ours" : item.gangMark || !item.owned ? "theirs" : ""}>
                    {item.gangMark ?? item.statusName}
                  </small>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
      {selectionVisible && landmarkById(landmark) && <LandmarkCard landmark={landmarkById(landmark)!} game={game} act={act} />}
      {selectionVisible && !landmark && <section className="city-selection" aria-label="선택한 건물">
        <div className="selection-hero">
          {/* WebGL이 없으면 초상 없이 하늘색 배경만 둔다. */}
          {supported ? (
            <BuildingPortrait
              building={b}
              dayTime={Math.round(presentation.dayTime * 2) / 2}
            />
          ) : (
            <div className="building-portrait" aria-hidden />
          )}
          <div className="selection-heading">
            <span>BLOCK {String(b.id + 1).padStart(2, "0")}</span>
            <small>{b.statusName}</small>
          </div>
        </div>
        <h2>{b.name}</h2>
        <p>
          {b.known
            ? `${b.owner} · ${b.workerCount}명 배정`
            : "내부와 소유권을 아직 확인하지 못했습니다."}
        </p>
        {raw && <DistrictInfo game={game} building={raw} />}
        {b.owned && b.roomsTotal > 0 && (
          <div className="selection-stats">
            <b>{b.level}층</b>
            <span>{b.stage}</span>
            <span className="selection-rooms" aria-label={`칸 ${b.roomsBuilt}/${b.roomsTotal}`}>
              {Array.from({ length: b.roomsTotal }, (_, i) => (
                <i
                  key={i}
                  className={
                    i < b.roomsBuilt
                      ? "built"
                      : i < b.roomsBuilt + b.roomsBuilding
                        ? "building"
                        : ""
                  }
                />
              ))}
              <em>
                칸 {b.roomsBuilt}/{b.roomsTotal}
              </em>
            </span>
          </div>
        )}
        {!b.owned && b.danger !== null && (
          <div className="selection-stats">
            <span>예상 방어</span>
            <b>{b.danger}</b>
            {b.reachable && <span>확보 시 수용 +{ECONOMY.housingPerSecuredBlock}명</span>}
          </div>
        )}
        {b.status === "restoring" && (
          <div className="world-progress">
            <span style={{ width: `${b.progress}%` }} />
          </div>
        )}
        {b.warning && <p className="warning">{b.warning}</p>}
        <div className="selection-actions">
          <button
            disabled={!b.owned}
            title={
              b.owned
                ? "건물 내부 관찰"
                : "확보한 건물만 내부를 관찰할 수 있습니다."
            }
            onClick={() => onView("building")}
          >
            <Building2 size={16} />
            내부 보기
          </button>
        </div>
        {b.status === "unknown" && (
          <p className="selection-note">우리 영토에 맞닿으면 정체가 드러나요.</p>
        )}
        <ClaimButtons
          key={b.id}
          compact
          game={game}
          act={act}
          building={b.id}
          className="city-quick-actions"
        />
        {/* 수리는 내부 보기의 '건물 조작'에서 한다. 블록 창에는 상태 한 줄과 안내만 */}
        {raw && b.owned && <RepairNote game={game} building={raw} onOpen={() => onView("building")} />}
        {b.owned && complexMain(game, raw).project?.kind === "expand" && (
          <JobProgress game={game} act={act} building={complexMain(game, raw).id} compact />
        )}
        {/* 시장 건물을 확보·복구하면 그 안의 선술집에 들어갈 수 있다 */}
        {b.owned && raw?.type === "market" && raw.status === "operating" && (
          <button className="secondary-button city-tavern" onClick={openTavern}>
            선술집 들어가기 · 픽서의 의뢰
          </button>
        )}
        {/* 굴착·증축·병합은 건물 내부 보기의 '건물 조작'에서 한다(블록 창은 내부 보기 하나만) */}
        {b.owned &&
          raw.rooms.some((r) => !r.facility && !r.build) && (
            <p className="selection-note">
              빈 칸 {raw.rooms.filter((r) => !r.facility && !r.build).length}
              개 · 내부 보기에서 칸을 눌러 시설을 개발하세요.
            </p>
          )}
      </section>}
      <RendererStats metrics={metrics} />
    </div>
  );
}

/** 블록 창의 수리 상태: 수리 전이면 안내, 수리 중이면 진행 한 줄. 누르면 내부 보기(수리 칸이 펼쳐진 채)로 */
function RepairNote({ game, building, onOpen }: { game: GameState; building: Building; onOpen: () => void }) {
  useNow(1000);
  const main = complexMain(game, building),
    working = main.status === "restoring" && (main.project?.kind ?? "restore") === "restore",
    needed = main.status === "secured" || (main.status === "operating" && needsRepair(main));
  if (!working && !needed) return null;
  const ref = working ? findJob(game, main.id) : undefined,
    now = Date.now(),
    pct = ref ? Math.floor(liveProgress(game, ref, now)) : 0,
    crew = ref ? crewPeople(game, ref.job).length : 0,
    left = ref ? remainingMs(game, ref, now) : Infinity;
  return (
    <button className={`repair-note ${working ? "working" : ""}`} onClick={onOpen}>
      <span>
        🔧{" "}
        {working
          ? `수리 중 ${pct}% · ${crew ? `${crew}명 · 남은 ${formatDuration(left)}` : "인원 없음 · 멈춤"}`
          : main.scars === "battle"
            ? "전투 피해 · 수리 필요"
            : "수리 필요"}
      </span>
      {working && (
        <i className="repair-note-bar">
          <i style={{ width: `${pct}%` }} />
        </i>
      )}
      <small>내부 보기에서 {working ? "인원 조정" : "수리"}</small>
    </button>
  );
}
