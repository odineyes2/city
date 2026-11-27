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
  Plus,
  Minus,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Building2,
  Settings2,
  Grid3x3,
  Box,
  ChevronDown,
  Move,
  Undo2,
} from "lucide-react";
import type { WorldProps } from "../GameShell";
import type { GamePresentation } from "../presentation/GamePresentation";
import CityScene from "./CityScene";
import CityGridLegend from "./CityGridLegend";
import BuildingPortrait from "./BuildingPortrait";
import ResidentPortrait from "../building/ResidentPortrait";
import { ROLE_NAMES } from "../../data";
import { diffEvents, EVENT_SECONDS } from "./cityEvents";
import type { PlayingEvent } from "./CityEventEffects";
import type { CameraAction, CameraIntent } from "./CityCamera";
import { supportsWebGL } from "./WebGLSupport";
import { ActionButton } from "../../Management";
import {
  complexMain,
  complexMaxLevel,
  complexMembers,
  mergeNeighbors,
} from "../../buildings";
import { GROWTH } from "../../config";
import { visualDiagnostics, type RenderMetrics } from "../performance";
import RendererStats from "../hud/RendererStats";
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
  const [selectionVisible, setSelectionVisible] = useState(true);
  // 같은 건물을 다시 눌러도 카드를 연다. 선택 ID는 카메라·관리 화면에서 계속 쓴다.
  const selectBuilding = useCallback((id: number) => {
    setSelectionVisible(true);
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
  // 화면 조작 막대: 접어 두면 펼치기 버튼만 남는다(세션 동안 기억).
  const [folded, setFolded] = useState(() => session?.cityToolbarFolded ?? false);
  const fold = (next: boolean) => {
    setFolded(next);
    if (session) session.cityToolbarFolded = next;
  };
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
      {folded ? (
        <div className="city-toolbar collapsed" aria-label="도시 카메라 조작">
          <button
            className="toolbar-fold"
            aria-label="화면 조작 펼치기"
            title="화면 조작 펼치기"
            aria-expanded={false}
            onClick={() => fold(false)}
          >
            <Move size={16} />
            <span>화면 조작</span>
          </button>
        </div>
      ) : (
      <div className="city-toolbar" aria-label="도시 카메라 조작">
        <button
          className="grid-toggle"
          aria-pressed={grid}
          aria-label={grid ? "3D 도시 보기 (G)" : "그리드 보기 (G)"}
          title={grid ? "3D 도시 보기 (G)" : "그리드 보기 (G)"}
          onClick={toggleGrid}
        >
          {grid ? <Box size={17} /> : <Grid3x3 size={17} />}
          <span>{grid ? "3D" : "그리드"}</span>
        </button>
        {(
          [
            { id: "overview", label: "도시 전체 보기", icon: Expand },
            { id: "focus", label: "선택 건물 중심", icon: MapPin },
            { id: "rotate-left", label: "왼쪽 회전", icon: RotateCcw },
            { id: "rotate-right", label: "오른쪽 회전", icon: RotateCw },
            { id: "zoom-in", label: "도시 확대", icon: Plus },
            { id: "zoom-out", label: "도시 축소", icon: Minus },
            { id: "left", label: "도시 왼쪽 이동", icon: ArrowLeft },
            { id: "right", label: "도시 오른쪽 이동", icon: ArrowRight },
            { id: "up", label: "도시 위로 이동", icon: ArrowUp },
            { id: "down", label: "도시 아래로 이동", icon: ArrowDown },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            aria-label={item.label}
            title={item.label}
            onClick={() => camera(item.id)}
          >
            <item.icon size={17} />
          </button>
        ))}
        <button
          className="toolbar-reset"
          aria-label="처음 시점으로"
          title="처음 시점으로 (위치·회전·확대)"
          onClick={() => camera("reset")}
        >
          <Undo2 size={16} />
          <span>처음 시점</span>
        </button>
        <button
          className="toolbar-fold"
          aria-label="화면 조작 접기"
          title="화면 조작 접기"
          aria-expanded={true}
          onClick={() => fold(true)}
        >
          <ChevronDown size={17} />
        </button>
      </div>
      )}
      <div className="city-side">
      {game.visitors.length > 0 && (
        // 합류를 기다리는 사람들(누르면 결정 카드). 답하지 않으면 시간이 지나 자연히 돌려보낸다.
        <details className="city-index city-visitors" open>
          <summary>합류 대기 · {game.visitors.length}명</summary>
          <div>
            {game.visitors.map((v) => (
              <button key={v.id} aria-label={`${v.name} 합류 결정`} onClick={() => onOpenVisitor?.(v.id)}>
                <ResidentPortrait id={v.id} name={v.name} gender={v.gender} role={v.role} morale={60} injured={false} size={30} />
                <span className="visitor-row">
                  <b>{v.name}</b>
                  <small>
                    {ROLE_NAMES[v.role]} · 숙련 {v.skill.toFixed(1)}
                  </small>
                </span>
                <small>{Math.max(0, v.leaves - game.hour)}시간</small>
              </button>
            ))}
          </div>
        </details>
      )}
      <details className="city-index">
        <summary>
          구역 건물 · {presentation.city.filter((item) => item.known).length}동
        </summary>
        <div>
          {/* 미발견 건물은 목록에 넣지 않는다(지도에서 탐색해 찾는다) */}
          {presentation.city.filter((item) => item.known).map((item) => (
            <button
              key={item.id}
              aria-label={`${item.name} 선택`}
              aria-pressed={item.id === selected}
              onClick={() => {
                selectBuilding(item.id);
                camera("focus");
              }}
            >
              <span>{String(item.id + 1).padStart(2, "0")}</span>
              {item.name}
              <small>{item.statusName}</small>
            </button>
          ))}
        </div>
      </details>
      </div>
      {selectionVisible && <section className="city-selection" aria-label="선택한 건물">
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
        {b.owned && b.id !== 0 && b.roomsTotal > 0 && (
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
          <button
            onClick={() => {
              onManageBuilding?.();
              onView("management");
            }}
          >
            <Settings2 size={16} />
            건물 관리
          </button>
        </div>
        {b.status === "unknown" && (
          <ActionButton
            game={game}
            act={act}
            command={{ type: "explore", building: b.id }}
            compact
          >
            구역 탐색
          </ActionButton>
        )}
        {b.status === "discovered" && (
          <div className="city-quick-actions">
            <ActionButton
              compact
              game={game}
              act={act}
              command={{ type: "secure", building: b.id }}
            >
              자동 전투
            </ActionButton>
            <ActionButton
              compact
              game={game}
              act={act}
              command={{ type: "negotiate", building: b.id }}
            >
              보급 협상
            </ActionButton>
          </div>
        )}
        {b.status === "secured" && (
          <ActionButton
            compact
            game={game}
            act={act}
            command={{ type: "restore", building: b.id }}
          >
            복구 시작
          </ActionButton>
        )}
        {b.owned &&
          b.id !== 0 &&
          complexMain(game, raw).status === "operating" &&
          (() => {
            const main = complexMain(game, raw),
              room =
                complexMembers(game, main).length < GROWTH.maxComplex;
            return (
              <div className="city-quick-actions">
                {main.level < complexMaxLevel(game, main) && (
                  <ActionButton
                    compact
                    game={game}
                    act={act}
                    command={{ type: "expand", building: main.id }}
                  >
                    {main.level + 1}단계 증축
                  </ActionButton>
                )}
                {room &&
                  mergeNeighbors(game, main).map((t) => (
                    <ActionButton
                      key={t.id}
                      compact
                      game={game}
                      act={act}
                      command={{
                        type: "merge",
                        building: main.id,
                        target: t.id,
                      }}
                    >
                      {t.name} 병합
                    </ActionButton>
                  ))}
              </div>
            );
          })()}
        {b.owned &&
          b.id !== 0 &&
          raw.rooms.some((r) => !r.facility && !r.build) && (
            <p className="selection-note">
              빈 칸 {raw.rooms.filter((r) => !r.facility && !r.build).length}
              개 · 내부 보기에서 칸을 눌러 시설을 개발하세요.
            </p>
          )}
      </section>}
      <div className="city-bottom-note">
        <span>
          좌측 드래그 이동 · 우측 드래그 회전 · 휠 줌 · 더블클릭 건물 보기 ·
          우클릭(길게 누르기) 건물 메뉴 · F 선택 건물 · G 그리드
        </span>
        <b>
          {presentation.paused
            ? "일시정지 · 카메라 조작 가능"
            : "도시의 시간이 흐르고 있습니다"}
        </b>
      </div>
      <RendererStats metrics={metrics} />
    </div>
  );
}
