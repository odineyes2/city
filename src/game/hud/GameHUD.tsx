import type { Command, GameState, Speed } from "../../model";
import { formatClock, gamePhase } from "../../daytime";
import { WEATHER_NAMES, weatherAt } from "../../weather";
import { RESOURCE_NAMES } from "../../data";
import { RESOURCES } from "../../config";
import { capacity, living, stability } from "../../engine";
import { useState } from "react";
import ResidentRoster from "./ResidentRoster";
import { LogOut, Pause, Play, SkipForward } from "lucide-react";
import type { GamePresentation } from "../presentation/GamePresentation";
export default function GameHUD({
  game,
  act,
  step,
  feedback,
  onOpenResident,
  onExit,
}: {
  game: GameState;
  act: (c: Command) => void;
  step: () => void;
  feedback?: GamePresentation["feedback"];
  /** 명단에서 주민을 고르면 프로필 카드를 연다 */
  onOpenResident?: (id: string) => void;
  /** 게임을 멈추고 저장한 뒤 시작 화면으로 */
  onExit?: () => void;
}) {
  const [roster, setRoster] = useState(false);
  return (
    <div className="world-hud">
      <div className="world-brand">
        ASHEN <b>CITY</b>
        <small>DAWN DISTRICT / SECTOR 07</small>
        {onExit && (
          <button className="world-exit" onClick={onExit} title="멈추고 저장한 뒤 시작 화면으로">
            <LogOut size={12} /> 시작 화면으로
          </button>
        )}
      </div>
      <div className="world-stock">
        {RESOURCES.map((key) => (
          <span
            key={key}
            data-shortage={!!feedback && feedback[key].unmet > 1e-8}
            title={
              feedback
                ? `시간당 생산 ${feedback[key].production.toFixed(2)} · 필요 ${feedback[key].demand.toFixed(2)} · 미공급 ${feedback[key].unmet.toFixed(2)}`
                : undefined
            }
          >
            <small>{RESOURCE_NAMES[key]}</small>
            <b>{game.resources[key].toFixed(0)}</b>
            {!!feedback && feedback[key].unmet > 1e-8 && (
              <i aria-label={`${RESOURCE_NAMES[key]} 공급 부족`}>!</i>
            )}
          </span>
        ))}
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
            aria-label="1시간 진행"
            title="1시간 진행"
            onClick={step}
            disabled={game.ended || game.pendingSuccession}
          >
            <SkipForward size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
