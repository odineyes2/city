import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useState,
  type ReactNode,
} from "react";
import ResidentProfile from "./building/ResidentProfile";
import VisitorCard from "./hud/VisitorCard";
import type { Command, GameState } from "../model";
import type { GameView } from "./GameNavigation";
import GameHUD from "./hud/GameHUD";
import ManagementView from "../management/ManagementView";
import { presentGame } from "./presentation/GamePresentation";
import VisualLifecycle from "./VisualLifecycle";
import { createViewSession, type ViewSession } from "./ViewSession";
import OverlayHost from "./OverlayHost";
import OverlayHeader from "./OverlayHeader";
import { useOverlayNavigation } from "./useOverlayNavigation";
import "./world.css";
import "./glass.css";
import { Compass, Flag, House, Map as MapIcon, Users } from "lucide-react";
import { outingCount } from "./hud/Outings";
import GuideDialogue from "./guide/GuideDialogue";
import { buildingList, visitorCard } from "./hud/hudEvents";
import IncidentReport from "./hud/IncidentReport";
import MessageDialog from "../MessageDialog";
import { CrisisDialog } from "../LeaderDialogs";
const CityView = lazy(() => import("./city/CityView"));
const BuildingView = lazy(() => import("./building/BuildingView"));
export interface WorldProps {
  game: GameState;
  act: (c: Command) => void;
  selected: number;
  onSelect: (id: number) => void;
  onView: (view: GameView) => void;
  onManageBuilding?: () => void;
  /** 방문자 결정 카드 열기(지도 위 방문자·합류 대기 목록에서) */
  onOpenVisitor?: (id: string) => void;
  session?: ViewSession;
  active?: boolean;
}
export default function GameShell({
  game,
  act,
  step,
  selected,
  onSelect,
  onManageBuilding,
  onOpenTab,
  onOpenGuide,
  onDismissDialog,
  onExit,
  onSave,
  onLoad,
  notice,
  saveError,
  children,
}: {
  game: GameState;
  act: (c: Command) => void;
  step: () => void;
  selected: number;
  onSelect: (id: number) => void;
  onManageBuilding?: () => void;
  /** 하단 도크에서 운영실의 특정 탭을 연다 */
  onOpenTab?: (tab: "map" | "shelter" | "people" | "diplomacy") => void;
  onOpenGuide?: () => void;
  onDismissDialog?: () => boolean;
  onExit?: () => void;
  onSave?: () => void;
  onLoad?: () => void;
  notice: string;
  saveError: boolean;
  children: ReactNode;
}) {
  // 탐사 창(하단 바의 탐사 버튼). 창은 현황판 층(GameHUD)에 그린다
  const [outings, setOutings] = useState(false),
    out = outingCount(game);
  const { overlay, previousOverlay, go } = useOverlayNavigation();
  const view: GameView = overlay === "none" ? "city" : overlay,
    active = overlay === "none";
  const safeSelected = game.buildings.some((b) => b.id === selected)
    ? selected
    : game.buildings[0].id;
  // 주소의 ?time=0~24 로 화면 시각만 고정해 해돋이·해넘이 연출을 미리 본다(게임 진행과 무관).
  const [previewTime] = useState(() => {
    const query = new URLSearchParams(window.location.search),
      t = Number(query.get("time"));
    return query.has("time") && t >= 0 && t < 24 ? t : null;
  });
  const presentation = useMemo(() => {
    const p = presentGame(game, safeSelected);
    return previewTime === null ? p : { ...p, dayTime: previewTime };
  }, [game, safeSelected, previewTime]);
  const ui = useRef({
    campaign: game.campaignId,
    session: createViewSession(),
  });
  if (ui.current.campaign !== game.campaignId)
    ui.current = { campaign: game.campaignId, session: createViewSession() };
  useEffect(() => {
    go("none");
  }, [game.campaignId, go]);
  const onView = useCallback(
    (next: GameView) => go(next === "city" ? "none" : next),
    [go],
  );
  const close = useCallback(() => go("none"), [go]);
  const selectBuilding = useCallback(
    (id: number) =>
      onSelect(
        game.buildings.some((b) => b.id === id) ? id : game.buildings[0].id,
      ),
    [game.buildings, onSelect],
  );
  // 현황판 명단에서 연 주민 프로필(Esc로 닫는다)
  const [profile, setProfile] = useState<string | null>(null);
  useEffect(() => {
    if (!profile) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfile(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [profile]);
  // 방문자 결정 카드: 새로 온 사람은 한 번 자동으로 열고, 닫으면(나중에 결정) 지도·대기열에서 다시 연다.
  const [openVisitor, setOpenVisitor] = useState<string | null>(null),
    seenVisitors = useRef(new Set(game.visitors.map((v) => v.id))),
    visitorKey = game.visitors.map((v) => v.id).join("|");
  useEffect(() => {
    const ids = game.visitors.map((v) => v.id),
      fresh = ids.filter((id) => !seenVisitors.current.has(id));
    fresh.forEach((id) => seenVisitors.current.add(id));
    if (fresh.length) setOpenVisitor(fresh[fresh.length - 1]);
    else setOpenVisitor((open) => (open && ids.includes(open) ? open : null));
  }, [visitorKey]);
  // 운영실 주민 탭의 합류 대기에서 "결정": 지도로 돌아가 결정 카드를 연다
  useEffect(
    () =>
      visitorCard.on((id) => {
        close();
        setOpenVisitor(id);
      }),
    [close],
  );
  const world = {
    game,
    act,
    selected: safeSelected,
    onSelect: selectBuilding,
    onView,
    onManageBuilding,
    onOpenVisitor: setOpenVisitor,
    session: ui.current.session,
    presentation,
  };
  const b = presentation.interior;
  // 건물 보기·운영실은 지도 위 모달이다. 상단 현황판은 그대로 두고, 모달은 그 아래에서 시작한다.
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = shell.current,
      hud = root?.querySelector<HTMLElement>(".hud-layer > .world-hud");
    if (!root || !hud) return;
    const measure = () =>
      root.style.setProperty(
        "--hud-bottom",
        `${Math.round(hud.getBoundingClientRect().bottom - root.getBoundingClientRect().top)}px`,
      );
    measure();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(hud);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return (
    <div
      ref={shell}
      className={`world-shell ui-a ${view}-mode`}
      data-game-view={view}
      data-overlay={overlay}
    >
      <VisualLifecycle />
      <div
        className="city-foundation"
        data-covered={!active}
        inert={!active}
        aria-hidden={!active}
      >
        <Suspense
          fallback={
            <div className="world-loading" role="status">
              도시를 불러오는 중…
            </div>
          }
        >
          <CityView {...world} active={active} />
        </Suspense>
      </div>
      {/* 현황판(자원·인원·시간)은 모달이 열려도 지도에서 보던 자리에 그대로 둔다 */}
      <div className="hud-layer">
        <GameHUD
          game={game}
          act={act}
          step={step}
          feedback={presentation.feedback}
          onOpenResident={setProfile}
          onExit={onExit}
          onSave={onSave}
          onLoad={onLoad}
          outings={outings}
          onCloseOutings={() => setOutings(false)}
        />
      </div>
      <OverlayHost
        type={overlay}
        onClose={close}
        onDismissDialog={onDismissDialog}
      >
        {profile && game.people.some((p) => p.id === profile && p.alive) && (
          // 현황판 명단에서 고른 주민의 프로필 카드(건물 내부 정보 칸과 같은 카드)
          <aside className="interior-inspector profile-floating" aria-label="주민 프로필">
            <button className="inspector-close" aria-label="프로필 닫기" onClick={() => setProfile(null)}>
              ×
            </button>
            <ResidentProfile game={game} act={act} person={profile} />
          </aside>
        )}
        {active && (
          // 하단 도크(모바일에서는 탭 막대): 지도와 운영실의 주요 탭으로 바로 간다.
          <nav className="world-dock" aria-label="게임 화면 이동">
            <button aria-current="page" onClick={() => buildingList.emit()} title="구역 건물 목록">
              <MapIcon size={19} />
              <span>지도</span>
            </button>
            {(
              [
                ["shelter", "쉘터 운영", House],
                ["people", "주민", Users],
                ["outings", "탐사", Compass],
                ["diplomacy", "외교", Flag],
              ] as const
            ).map(([tab, label, Icon]) => (
              <button
                key={tab}
                className={tab === "outings" ? "dock-outings" : undefined}
                onClick={() => {
                  // 탐사는 운영실 탭이 아니라 탐사 창(나가 있는 팀·탐사지 목록)
                  if (tab === "outings") return setOutings(true);
                  onOpenTab?.(tab);
                  go("management");
                }}
              >
                <Icon size={19} />
                <span>{label}</span>
                {tab === "outings" && out > 0 && (
                  <em className="dock-badge" aria-label={`나가 있는 팀 ${out}`}>
                    {out}
                  </em>
                )}
                {/* 떠 있던 창 대신: 경고는 쉘터 운영, 합류 대기는 주민 탭 배지 */}
                {tab === "shelter" && presentation.warnings.length > 0 && (
                  <em className="dock-badge warn" aria-label={`운영 경고 ${presentation.warnings.length}건`}>
                    {presentation.warnings.length}
                  </em>
                )}
                {tab === "people" && game.visitors.length > 0 && (
                  <em className="dock-badge visitor" aria-label={`합류 대기 ${game.visitors.length}명`}>
                    {game.visitors.length}
                  </em>
                )}
              </button>
            ))}
          </nav>
        )}
        <GuideDialogue key={game.campaignId} game={game} active={active}
          onNavigate={(next)=>{if(next==="building") {const home=presentation.city.find(b=>b.owned);if(home) onSelect(home.id);} onView(next);}} />
        {!active && (
          <OverlayHeader
            type={overlay}
            previous={previousOverlay}
            title={overlay === "building" ? b.name : "공동체 운영실"}
            detail={
              overlay === "building"
                ? `${b.statusName} · ${b.facility} · 현장 ${b.residents.filter((r) => r.present).length}명`
                : "정책과 작업을 결정하고 도시에서 변화를 확인하세요."
            }
            onClose={close}
            onOther={() => {
              if (overlay === "building") {
                onManageBuilding?.();
                go("management");
              } else go("building");
            }}
            onGuide={onOpenGuide}
          />
        )}
        <div className="overlay-content" hidden={active}>
          <ManagementView
            key={game.campaignId}
            embedded
            active={overlay === "management"}
          >
            {children}
          </ManagementView>
          {overlay === "building" && (
            <Suspense
              fallback={
                <div className="world-loading" role="status">
                  건물 내부를 불러오는 중…
                </div>
              }
            >
              <BuildingView {...world} />
            </Suspense>
          )}
        </div>
        <VisitorCard
          game={game}
          act={act}
          visitor={openVisitor}
          onClose={() => setOpenVisitor(null)}
        />
        <IncidentReport game={game} act={act} active={active} blocked={openVisitor !== null} />
        {view !== "management" && (notice || saveError) && (
          <div className="world-notice" role="status">
            {saveError ? "저장 오류 · 관리에서 진행을 내보내세요." : notice}
          </div>
        )}
        {/* 부재 중 공동체 기록은 상단 알림(종)에서 본다 */}
        {active && (game.ended || game.pendingSuccession) && (
          <MessageDialog
            icon={game.pendingSuccession ? "crown" : "flag"}
            title={game.pendingSuccession ? "지도자 계승 결정 대기" : "공동체 여정 종료"}
            message="시간이 중단되었습니다. 운영실에서 다음 결정을 확인하세요."
            confirm={{ label: "관리에서 확인", onClick: () => go("management") }}
          />
        )}
        {active && !game.ended && !game.pendingSuccession && game.crisis && (
          <CrisisDialog game={game} act={act} />
        )}
      </OverlayHost>
    </div>
  );
}
