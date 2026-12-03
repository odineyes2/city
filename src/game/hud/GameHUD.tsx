import type { Command, GameState, Speed } from "../../model";
import { formatClock, gamePhase } from "../../daytime";
import { WEATHER_NAMES, weatherAt } from "../../weather";
import { RESOURCE_NAMES } from "../../data";
import { RESOURCES } from "../../config";
import { capacity, living, stability } from "../../engine";
import { useState } from "react";
import MessageDialog from "../../MessageDialog";
import { OutingsDialog, ReportDialog, outingCount } from "./Outings";
import ResidentRoster from "./ResidentRoster";
import ResourceSummaryDialog, { AlcoholDialog, PartsDialog, type SummaryTarget } from "./ResourceSummary";
import NotificationBell from "./NotificationBell";
import TavernButton from "./Tavern";
import { hasNote } from "../../progression";
import { ALCOHOL } from "../../requests";
import {
  Cog,
  Compass,
  FlaskConical,
  Droplet,
  FolderOpen,
  Heart,
  LogOut,
  Menu,
  Package,
  Pause,
  Play,
  Save,
  SkipForward,
  Users,
  Wheat,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Resource } from "../../model";
/** 현황판 자원 아이콘(글자 이름은 화면 읽기용으로 남긴다) */
const RESOURCE_ICONS: Record<Resource, LucideIcon> = {
  food: Wheat,
  water: Droplet,
  power: Zap,
  materials: Package,
};
import type { GamePresentation } from "../presentation/GamePresentation";
/** 이보다 작은 시간당 변화는 '그대로'로 보고 삼각형을 숨긴다 */
const TREND_EPSILON = 0.01;
export default function GameHUD({
  game,
  act,
  step,
  feedback,
  onOpenResident,
  onExit,
  onSave,
  onLoad,
}: {
  game: GameState;
  act: (c: Command) => void;
  step: () => void;
  feedback?: GamePresentation["feedback"];
  /** 명단에서 주민을 고르면 프로필 카드를 연다 */
  onOpenResident?: (id: string) => void;
  /** 게임을 멈추고 저장한 뒤 시작 화면으로 */
  onExit?: () => void;
  /** 계정(서버)에 지금 진행을 저장 */
  onSave?: () => void;
  /** 계정에 저장한 진행을 불러오기(확인 창을 거친다) */
  onLoad?: () => void;
}) {
  const [roster, setRoster] = useState(false);
  const [askLoad, setAskLoad] = useState(false);
  const [outings, setOutings] = useState(false);
  const report = !game.ended && !game.pendingSuccession ? game.reports?.[0] : undefined,
    out = outingCount(game);
  const [menu, setMenu] = useState(false);
  /** 자원 수지 요약 창(식량·식수·전력 아이콘을 누르면) */
  const [summary, setSummary] = useState<SummaryTarget | null>(null);
  // 누르면 그 자원의 세부 창이 뜨는 현황판 항목
  const opens = (key: SummaryTarget) => ({
    role: "button",
    tabIndex: 0,
    "data-summary": true,
    "aria-haspopup": "dialog" as const,
    onClick: () => setSummary(key),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setSummary(key);
      }
    },
  });
  return (
    <div className="world-hud">
      {report ? (
        <ReportDialog key={report.id} game={game} act={act} report={report} />
      ) : (
        outings && <OutingsDialog game={game} act={act} onClose={() => setOutings(false)} />
      )}
      {askLoad && onLoad && (
        <MessageDialog
          icon="restart"
          title="저장한 진행을 불러올까요?"
          message="계정에 마지막으로 저장한 진행으로 돌아갑니다. 그 뒤에 한 일은 사라집니다."
          onDismiss={() => setAskLoad(false)}
          cancel={{ label: "취소", onClick: () => setAskLoad(false) }}
          confirm={{
            label: "불러오기",
            onClick: () => {
              setAskLoad(false);
              onLoad();
            },
          }}
        />
      )}
      {summary === "parts" ? (
        <PartsDialog game={game} onClose={() => setSummary(null)} />
      ) : summary === "alcohol" ? (
        <AlcoholDialog game={game} onClose={() => setSummary(null)} />
      ) : summary ? (
        <ResourceSummaryDialog game={game} resource={summary} onClose={() => setSummary(null)} />
      ) : null}
      <div className="world-brand">
        <button
          className="hud-menu-button"
          aria-label="게임 메뉴"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
        >
          <Menu size={17} />
        </button>
        <span className="hud-logo">
          ASHEN <b>CITY</b>
        </span>

        {menu && (
          <div className="hud-menu" role="menu" aria-label="게임 메뉴">
            <small>DAWN DISTRICT / SECTOR 07</small>
            {onSave && (
              <button
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  onSave();
                }}
                title="지금 진행을 계정에 저장"
              >
                <Save size={14} /> 저장하기
              </button>
            )}
            {onLoad && (
              <button
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  setAskLoad(true);
                }}
                title="계정에 저장한 진행 불러오기"
              >
                <FolderOpen size={14} /> 불러오기
              </button>
            )}
            {onExit && (
              <button
                role="menuitem"
                className="world-exit"
                onClick={onExit}
                title="멈추고 저장한 뒤 시작 화면으로"
              >
                <LogOut size={14} /> 시작 화면으로
              </button>
            )}
          </div>
        )}
      </div>
      <div className="world-stock">
        {RESOURCES.map((key) => (
          <span
            key={key}
            data-shortage={!!feedback && feedback[key].unmet > 1e-8}
            {...opens(key)}
            title={
              feedback
                ? `시간당 ${feedback[key].delta >= 0 ? "+" : ""}${feedback[key].delta.toFixed(2)} · 생산 ${feedback[key].production.toFixed(2)} · 필요 ${feedback[key].demand.toFixed(2)} · 미공급 ${feedback[key].unmet.toFixed(2)}`
                : undefined
            }
          >
            {(() => {
              const Icon = RESOURCE_ICONS[key];
              return <Icon size={15} className="hud-icon" aria-hidden />;
            })()}
            <small>{RESOURCE_NAMES[key]}</small>
            <b>{game.resources[key].toFixed(0)}</b>
            {(() => {
              const d = feedback?.[key].delta ?? 0;
              if (Math.abs(d) < TREND_EPSILON) return null;
              const up = d > 0;
              return (
                <svg
                  className="hud-trend"
                  data-trend={up ? "up" : "down"}
                  viewBox="0 0 10 10"
                  role="img"
                  aria-label={`${RESOURCE_NAMES[key]} 시간당 ${up ? "+" : ""}${d.toFixed(1)} ${up ? "증가" : "감소"} 중`}
                >
                  <path d={up ? "M5 1.5 9.2 8.5H.8z" : "M5 8.5.8 1.5h8.4z"} />
                </svg>
              );
            })()}
            {!!feedback && feedback[key].unmet > 1e-8 && (
              <i aria-label={`${RESOURCE_NAMES[key]} 공급 부족`}>!</i>
            )}
          </span>
        ))}
        {/* 희귀 부품(탐사로 얻고 업그레이드에 쓴다). 설계도 수는 툴팁으로 */}
        <span
          className="world-parts"
          {...opens("parts")}
          title={`희귀 자원 · 눌러서 가진 부품·설계도·증류 노트 보기 · 설계도 ${game.blueprints.length}/6${game.expeditions.length ? ` · 탐사 중 ${game.expeditions.length}팀` : ""}`}
        >
          <Cog size={15} className="hud-icon" aria-hidden />
          <small>부품</small>
          <b>{game.parts}</b>
        </span>
        {/* 합성 알코올: 증류 노트를 얻은 뒤부터(화학 창고가 만들고 술집이 쓴다) */}
        {(hasNote(game) || (game.alcohol ?? 0) > 0) && (
          <span
            className="world-parts"
            {...opens("alcohol")}
            title={`합성 알코올 · 화학 창고가 만들고(최대 ${ALCOHOL.max}) 술집이 게시판을 갈 때 ${ALCOHOL.perPosting}씩 써서 의뢰를 더 겁니다`}
          >
            <FlaskConical size={15} className="hud-icon" aria-hidden />
            <small>알코올</small>
            <b>{Math.floor(game.alcohol ?? 0)}</b>
          </span>
        )}
        {/* 탐사: 나가 있는 팀 수. 누르면 현황과 탐사지 목록 */}
        {(
          <span
            className="world-parts world-outings"
            role="button"
            tabIndex={0}
            data-summary
            aria-haspopup="dialog"
            title="탐사 · 나가 있는 팀 현황과 탐사지 목록(눌러서 보내기)"
            onClick={() => setOutings(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setOutings(true);
              }
            }}
          >
            <Compass size={15} className="hud-icon" aria-hidden />
            <small>탐사</small>
            <b>{out}</b>
          </span>
        )}
        {/* 인원(현재/수용)과 공동체 사기 */}
        {(() => {
          const people = living(game).length,
            room = capacity(game),
            morale = stability(game);
          return (
            <>
              <button
                className="world-people"
                data-full={people >= room}
                aria-expanded={roster}
                aria-label={`인원 ${people}/${room} · 무리 명단 보기`}
                title={people >= room ? "수용 인원이 찼습니다 · 눌러서 무리 명단 보기" : `빈 자리 ${room - people} · 눌러서 무리 명단 보기`}
                onClick={() => setRoster((v) => !v)}
              >
                <Users size={15} className="hud-icon" aria-hidden />
                <small>인원</small>
                <b>
                  {people}
                  <em>/{room}</em>
                </b>
              </button>
              <span
                className="world-morale"
                data-low={morale < 45}
                title={morale < 45 ? "사기가 낮아 방문자가 찾아오지 않습니다" : "공동체 평균 사기"}
              >
                <Heart size={15} className="hud-icon" aria-hidden />
                <small>사기</small>
                <b>{morale}</b>
              </span>
            </>
          );
        })()}
        {roster && (
          <ResidentRoster
            game={game}
            onPick={(id) => {
              setRoster(false);
              onOpenResident?.(id);
            }}
            onClose={() => setRoster(false)}
          />
        )}
      </div>
      <div className="world-clock">
        <time>
          {formatClock(game.hour)}
        </time>
        <small className="world-phase">
          {gamePhase(game)}
          {(() => {
            const w = weatherAt(game.seed, game.hour);
            return w.intensity > 0.3 ? ` · ${WEATHER_NAMES[w.kind]}` : "";
          })()}
        </small>
        <div className="world-speeds">
          {([0, 1, 2, 4] as Speed[]).map((speed) => (
            <button
              key={speed}
              title={speed ? `${speed}배속` : "일시정지"}
              aria-label={speed ? `${speed}배속` : "일시정지"}
              aria-pressed={game.clock.speed === speed}
              disabled={game.ended || game.pendingSuccession}
              onClick={() => act({ type: "speed", speed })}
            >
              {speed === 0 ? (
                <Pause size={14} />
              ) : speed === 1 ? (
                <Play size={14} />
              ) : (
                `${speed}×`
              )}
            </button>
          ))}
          <button
            className="hud-step"
            aria-label="1시간 진행"
            title="1시간 진행"
            onClick={step}
            disabled={game.ended || game.pendingSuccession}
          >
            <SkipForward size={15} />
          </button>
        </div>
        <TavernButton game={game} act={act} />
        <NotificationBell game={game} />
      </div>
    </div>
  );
}
