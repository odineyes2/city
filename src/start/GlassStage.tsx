// 유리벽 무대: 흐린 유리 너머로 도시가 보이고, 그 위에 로그인·시작 카드가 뜬다.
// leaving이 되면 카드가 먼저 사라지고 → 게임 도시가 그려질 때까지 기다렸다가 →
// 유리의 흐림이 걷히며 → 게임 UI가 등장하고 → 무대 전체가 사라진다.
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { GameState } from "../model";
import { TIME } from "../config";
import { clockHour } from "../daytime";
import { weatherAt, WEATHER_NAMES, type WeatherKind } from "../weather";
import GlassDrops from "./GlassDrops";

const CityBackdrop = lazy(() => import("./CityBackdrop"));

type Step = "glass" | "wait" | "clear" | "fade";

export default function GlassStage({
  backdrop,
  leaving,
  onReveal,
  onGone,
  children,
}: {
  backdrop: GameState;
  leaving: boolean;
  /** 유리가 걷히는 순간: 게임 UI를 등장시킨다 */
  onReveal: () => void;
  /** 무대가 완전히 사라졌다 */
  onGone: () => void;
  children: ReactNode;
}) {
  const [step, setStep] = useState<Step>("glass");
  const [ready, setReady] = useState(false);
  // 배경 도시의 날씨·시각. 주소에 ?weather=rain|mist|dust|clear, ?time=0~24 를 붙이면 미리 볼 수 있다.
  const { weather, dayTime } = useMemo(() => {
    const query = new URLSearchParams(window.location.search),
      kind = query.get("weather") as WeatherKind | null,
      time = Number(query.get("time")),
      hour = backdrop.hour + backdrop.clock.onlineRemainderMs / TIME.onlineHourMs;
    return {
      weather:
        kind && kind in WEATHER_NAMES
          ? { kind, intensity: 1 }
          : weatherAt(backdrop.seed, hour),
      dayTime:
        query.has("time") && time >= 0 && time < 24 ? time : clockHour(hour),
    };
  }, [backdrop]);
  const light =
    dayTime < 5 || dayTime >= 20
      ? "night"
      : dayTime < 7.5
        ? "dawn"
        : dayTime >= 17.5
          ? "dusk"
          : "day";
  const wet = weather.kind === "rain" ? weather.intensity : 0;
  useEffect(() => {
    if (!leaving) {
      setStep("glass");
      return;
    }
    setStep("wait");
    let cancelled = false;
    const timers: number[] = [];
    const later = (ms: number, run: () => void) =>
      timers.push(window.setTimeout(() => !cancelled && run(), ms));
    const lift = () => {
      setStep("clear");
      later(1100, () => {
        onReveal();
        setStep("fade");
        later(750, onGone);
      });
    };
    // 게임 쪽 도시 캔버스가 생기고 첫 장면을 그릴 때까지 기다린다(최대 8초).
    const started = performance.now();
    const poll = () => {
      if (document.querySelector(".world-shell .city-canvas canvas"))
        later(600, lift);
      else if (performance.now() - started > 8000) lift();
      else later(100, poll);
    };
    later(350, poll);
    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // onReveal·onGone은 매 렌더 새로 오지만 전환은 leaving이 바뀔 때만 다시 시작한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);
  return (
    <div
      className="glass-stage"
      data-step={step}
      data-weather={weather.kind}
      data-light={light}
      style={{ "--wx": weather.intensity } as CSSProperties}
      aria-hidden={leaving || undefined}
    >
      <div className="glass-city" data-ready={ready}>
        <Suspense fallback={null}>
          <CityBackdrop
            game={backdrop}
            settle={step !== "glass"}
            onReady={() => setReady(true)}
            weather={weather}
            dayTime={dayTime}
          />
        </Suspense>
      </div>
      {/* 유리 자체(아주 옅은 흐림) → 가장자리 김서림 → 반사·먼지·물방울·창틀 */}
      <div className="glass-wall" aria-hidden />
      <div className="glass-fog" aria-hidden />
      <div className="glass-surface" aria-hidden>
        <div className="glass-reflection" />
        <div className="glass-grime" />
        {wet > 0 && <GlassDrops intensity={wet} />}
        {/* 해넘이: 해가 있는 왼쪽 유리가 햇빛에 번지고, 옅은 빛 고리가 맞은편으로 늘어선다 */}
        <div className="glass-flare">
          <i />
          <i />
          <i />
        </div>
        <div className="glass-frame" />
      </div>
      <div className="glass-content" inert={leaving || undefined}>
        {children}
      </div>
    </div>
  );
}
