// 칸 개척·재개발: 큰 창에서 ① 지을 시설을 그림으로 고르고 ② 공사 인원을 정해 착수한다.
// 시설 그림은 칸 그림(art/, 건물 단면과 같은 그림)을 그대로 쓴다. 칸 그림이 없는 시설(선술집·화학 창고)만
// 건물 단면과 같은 RoomRenderer로 정지 그림을 한 번 찍고, 고른 카드에 움직이는 캔버스를 얹는다.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Application, Container, Rectangle } from "pixi.js";
import { ChevronLeft, X } from "lucide-react";
import type { Building, Command, Facility, GameState } from "../../model";
import { FACILITIES, facilityName } from "../../data";
import { roomQuote } from "../../buildings";
import {
  adjacencyEffects,
  adjacencyFactor,
  effectText,
  neighborImpact,
} from "../../adjacency";
import {
  actionInfo,
  facilityPrerequisite,
  jobEligibility,
  jobForemanNeed,
  jobQuote,
} from "../../engine";
import { formatDuration, jobSpeed } from "../../jobs";
import { CrewPicker, suggestCrew } from "../../JobControls";
import { kindForFacility } from "../presentation/GamePresentation";
import type { RoomPresentation } from "../presentation/GamePresentation";
import { RoomRenderer } from "./RoomRenderer";
import { roomArtUrl } from "./DistrictRoomArt";
import "./facility-picker.css";

type Act = (command: Command) => void;
const ORDER = Object.keys(FACILITIES) as Facility[];
/** 칸 그림이 있는 시설은 그 그림, 없으면 null(도형으로 찍는다) */
const artOf = (f: Facility) => roomArtUrl(kindForFacility[f]);
const W = 300,
  H = 136;

function previewRoom(f: Facility) {
  const kind = kindForFacility[f],
    data: RoomPresentation = {
      id: `preview:${f}`,
      kind,
      label: "",
      active: true,
      workers: ["preview"],
      output: "",
      warning: "",
      progress: null,
      powerSupply: 1,
      activity: 1,
      restored: true,
      incident: null,
      level: 1,
      slot: null,
      job: null,
    };
  return new RoomRenderer(
    {
      id: data.id,
      floor: 0,
      kind,
      label: "",
      x: 0,
      y: 0,
      width: W,
      height: H,
      work: { x: 150, y: 112 },
    },
    data,
    () => {},
  );
}

/** 시설 그림 6장(정지)과 고른 시설을 움직이는 작은 Pixi 화면 하나 */
function useFacilityArt(selected: Facility | null) {
  const [images, setImages] = useState<Partial<Record<Facility, string>>>({}),
    app = useRef<Application | null>(null),
    live = useRef<{ stage: Container; room: RoomRenderer | null }>({
      stage: new Container(),
      room: null,
    }),
    [ready, setReady] = useState(false),
    [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let cancelled = false;
    const a = new Application();
    void a
      .init({
        width: W,
        height: H,
        preference: "webgl",
        background: 0x15241e,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })
      .then(async () => {
        if (cancelled) {
          // Only tear down the preview; the building renderer still uses shared Pixi resources.
          a.destroy({ removeView: true, releaseGlobalResources: false }, { children: true });
          return;
        }
        app.current = a;
        const shots: Partial<Record<Facility, string>> = {};
        for (const f of ORDER.filter((f) => !artOf(f))) {
          const r = previewRoom(f);
          a.stage.addChild(r.container);
          try {
            shots[f] = await a.renderer.extract.base64({
              target: r.container,
              frame: new Rectangle(0, 0, W, H),
              resolution: 1.5,
            });
          } catch {
            // 그림을 못 찍어도 이름·수치로 고를 수 있다
          }
          a.stage.removeChild(r.container);
          r.container.destroy({ children: true });
          if (cancelled) return;
        }
        setImages(shots);
        a.stage.addChild(live.current.stage);
        a.ticker.add((t) => live.current.room?.tick(Math.min(0.08, t.deltaMS / 1000), false));
        setCanvas(a.canvas);
        setReady(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (app.current) {
        app.current.destroy({ removeView: true, releaseGlobalResources: false }, { children: true });
        app.current = null;
      }
    };
  }, []);
  // 고른 시설이 바뀌면 움직이는 화면의 방을 바꾼다
  useEffect(() => {
    if (!ready) return;
    const l = live.current;
    if (l.room) {
      l.stage.removeChild(l.room.container);
      l.room.container.destroy({ children: true });
      l.room = null;
    }
    // 칸 그림이 있는 시설은 정지 그림이면 충분하다(움직이는 캔버스를 만들지 않는다)
    if (selected && !artOf(selected)) {
      l.room = previewRoom(selected);
      l.stage.addChild(l.room.container);
    }
  }, [selected, ready]);
  return { images, canvas };
}

/** 고른 카드 안에 움직이는 캔버스를 붙인다 */
function LiveSlot({ canvas }: { canvas: HTMLCanvasElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (canvas && ref.current) ref.current.appendChild(canvas);
  }, [canvas]);
  return <div className="fp-live" ref={ref} aria-hidden />;
}

export default function FacilityPicker({
  game,
  act,
  building: b,
  index,
  label,
  onClose,
}: {
  game: GameState;
  act: Act;
  building: Building;
  index: number;
  label: string;
  onClose: () => void;
}) {
  const room = b.rooms[index],
    rebuild = !!room?.facility,
    [selected, setSelected] = useState<Facility | null>(null),
    [crew, setCrew] = useState<string[] | null>(null),
    { images, canvas } = useFacilityArt(selected),
    anchor = useRef<HTMLSpanElement>(null),
    [host, setHost] = useState<HTMLElement | null>(null),
    close = useRef(onClose);
  close.current = onClose;
  // 오버레이(모달) 바탕에 붙인다. 오버레이가 없으면(운영실 등) 문서 맨 위에.
  useEffect(() => {
    setHost(anchor.current?.closest<HTMLElement>(".overlay-host") ?? document.body);
  }, []);
  // Esc: 인원 단계면 시설 고르기로, 아니면 닫기. 오버레이보다 먼저 받아 건물 창이 같이 닫히지 않게 한다.
  const step = useRef(crew);
  step.current = crew;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (step.current) setCrew(null);
      else close.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  if (!room) return null;
  const command = (f: Facility, people?: string[]): Command =>
    ({
      type: "room",
      building: b.id,
      room: index,
      facility: f,
      ...(people ? { crew: people } : {}),
    }) as Command;
  const choose = (f: Facility) => {
    if (selected === f) next();
    else setSelected(f);
  };
  const next = () => {
    if (!selected) return;
    const q = jobQuote(game, command(selected));
    if (q) setCrew(suggestCrew(game, q.crew, 0));
  };
  const selectedInfo = selected ? actionInfo(game, command(selected)) : null,
    quote = selected ? jobQuote(game, command(selected)) : null,
    full = selected && crew ? command(selected, crew) : null,
    fullInfo = full ? actionInfo(game, full) : null;

  const body = (
    <div
      className="modal-overlay fp-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <section
        className="fp"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fp-title"
      >
        <header className="fp-head">
          <div>
            <span className="fp-kicker">
              {b.name} · {label}
            </span>
            <h2 id="fp-title">{rebuild ? "재개발" : "개척"}</h2>
            {rebuild && (room.level ?? 1) > 1 && (
              <span className="fp-warn">
                지금 {room.level}단계입니다. 재개발하면 새 시설은 1단계부터 시작합니다.
              </span>
            )}
          </div>
          <ol className="fp-steps" aria-label="단계">
            <li className={crew ? "done" : "on"}>
              <button disabled={!crew} onClick={() => setCrew(null)}>
                ① 시설 고르기
              </button>
            </li>
            <li className={crew ? "on" : ""}>② 인원 정하기</li>
          </ol>
          <button className="fp-close" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        {!crew ? (
          <>
            <div className="fp-grid" role="listbox" aria-label="지을 시설">
              {ORDER.map((f) => {
                const info = FACILITIES[f],
                  blocked = !b.allowedFacilities.includes(f),
                  current = room.facility === f,
                  prerequisite = facilityPrerequisite(game, b.id, index, f),
                  disabled = blocked || current || !!prerequisite,
                  fit = b.suitability[f],
                  q = roomQuote(b, index, f),
                  on = selected === f,
                  // 이 자리에 지으면 받는 배치 효과, 이웃 칸에 주는 효과
                  here = adjacencyEffects(b, index, f),
                  impact = neighborImpact(b, index, f),
                  adj = f === "housing" ? 1 : adjacencyFactor(b, index, f);
                return (
                  <button
                    key={f}
                    role="option"
                    aria-selected={on}
                    className={`fp-card ${on ? "on" : ""}`}
                    disabled={disabled}
                    onClick={() => choose(f)}
                  >
                    <div className="fp-art">
                      {artOf(f) ?? images[f] ? <img src={artOf(f) ?? images[f]} alt="" /> : <div className="fp-art-empty" />}
                      {on && !artOf(f) && <LiveSlot canvas={canvas} />}
                      {disabled && (
                        <span className="fp-badge">
                          {current
                            ? "현재 시설"
                            : blocked
                              ? "이 건물엔 설치 불가"
                              : /증류 노트/.test(prerequisite ?? "")
                                ? "증류 노트 필요"
                                : /화학 창고/.test(prerequisite ?? "")
                                  ? "화학 창고 먼저 필요"
                                  : "정수 시설 먼저 필요"}
                        </span>
                      )}
                    </div>
                    <div className="fp-meta">
                      <b>{info.name}</b>
                      {!blocked && (
                        <span className={fit > 1 ? "good" : fit < 1 ? "bad" : ""}>
                          적합 ×{fit.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <small className="fp-desc">
                      {info.resource
                        ? `숙련 1 주민 1명 ${(info.amount * fit * adj).toFixed(2)}/h · `
                        : ""}
                      자재 {q.materials}
                    </small>
                    {!blocked && (here.length > 0 || impact.length > 0) && (
                      <ul className="fp-adj" aria-label="칸 배치 효과">
                        {here.map((e, i) => (
                          <li key={`h${i}`} className={e.value > 0 ? "good" : "bad"} title={e.detail}>
                            {e.label} {effectText(e, f === "housing")}
                          </li>
                        ))}
                        {impact.map((e, i) => (
                          <li key={`n${i}`} className={`${e.value > 0 ? "good" : "bad"} other`} title={e.detail}>
                            옆 {e.target ? FACILITIES[e.target].name : ""} {e.label}{" "}
                            {effectText(e, e.target === "housing")}
                          </li>
                        ))}
                      </ul>
                    )}
                  </button>
                );
              })}
            </div>
            <footer className="fp-foot">
              <p className={selectedInfo && !selectedInfo.allowed && !selectedInfo.reason.includes("인원") ? "negative" : ""}>
                {selected
                  ? `${FACILITIES[selected].description} · ${
                      selectedInfo?.allowed || selectedInfo?.reason.includes("인원")
                        ? selectedInfo?.cost
                        : selectedInfo?.reason
                    }`
                  : "지을 시설을 고르세요. 카드 아래 칩은 이 자리에 지으면 받는 배치 효과, 점선 칩은 옆 칸이 받게 되는 효과입니다. 고른 카드를 한 번 더 누르면 다음 단계로 넘어갑니다."}
              </p>
              <div className="fp-actions">
                <button className="secondary-button" onClick={onClose}>
                  취소
                </button>
                <button
                  className="primary-button"
                  disabled={
                    !selected ||
                    !quote ||
                    game.ended ||
                    game.pendingSuccession ||
                    (!!selectedInfo && !selectedInfo.allowed && !selectedInfo.reason.includes("인원"))
                  }
                  onClick={next}
                >
                  다음 · 인원 정하기
                </button>
              </div>
            </footer>
          </>
        ) : (
          selected &&
          quote && (
            <>
              <div className="fp-crew">
                <div className="fp-chosen">
                  <div className="fp-art small">
                    {(artOf(selected) ?? images[selected]) && <img src={artOf(selected) ?? images[selected]} alt="" />}
                    {!artOf(selected) && <LiveSlot canvas={canvas} />}
                  </div>
                  <div>
                    <b>{facilityName(selected)}</b>
                    <small>{FACILITIES[selected].name} 1단계 · 업그레이드하면 {facilityName(selected, 2)} → {facilityName(selected, 3)}</small>
                    <small>{FACILITIES[selected].description}</small>
                    <small>
                      1명 {formatDuration(quote.ms / jobSpeed(game))} · 자재 {roomQuote(b, index, selected).materials}
                    </small>
                  </div>
                </div>
                <CrewPicker
                  game={game}
                  selected={crew}
                  onChange={setCrew}
                  limit={quote.crew}
                  ms={quote.ms}
                />
              </div>
              <footer className="fp-foot">
                <p className={fullInfo?.allowed ? "" : "negative"}>
                  {fullInfo?.allowed ? fullInfo.cost : fullInfo?.reason}
                </p>
                <div className="fp-actions">
                  <button className="secondary-button" onClick={() => setCrew(null)}>
                    <ChevronLeft size={14} /> 시설 다시 고르기
                  </button>
                  <button
                    className="primary-button"
                    disabled={!fullInfo?.allowed}
                    onClick={() => {
                      if (!full) return;
                      act(full);
                      onClose();
                    }}
                  >
                    착수
                  </button>
                </div>
              </footer>
            </>
          )
        )}
      </section>
    </div>
  );
  return (
    <>
      <span ref={anchor} hidden />
      {host && createPortal(body, host)}
    </>
  );
}

/**
 * 시설 고르기 없이 바로 인원을 고르는 큰 창(쉘터 암반 굴착 등).
 * 참여 조건(굴착은 시공 숙련자만)과 현장 책임자 조건을 그대로 보여 준다.
 */
export function CrewDialog({
  game,
  act,
  command,
  kicker,
  title,
  detail,
  onClose,
}: {
  game: GameState;
  act: Act;
  command: Command;
  kicker: string;
  title: string;
  detail?: string;
  onClose: () => void;
}) {
  const quote = jobQuote(game, command),
    need = jobForemanNeed(game, command),
    rule = jobEligibility(game, command),
    [crew, setCrew] = useState<string[]>(() =>
      quote ? suggestCrew(game, quote.crew, need, rule?.test) : [],
    ),
    anchor = useRef<HTMLSpanElement>(null),
    [host, setHost] = useState<HTMLElement | null>(null),
    close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    setHost(anchor.current?.closest<HTMLElement>(".overlay-host") ?? document.body);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  if (!quote) return null;
  const full = { ...command, crew } as Command,
    info = actionInfo(game, full);
  const body = (
    <div
      className="modal-overlay fp-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <section
        className="fp fp-narrow"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crew-dialog-title"
      >
        <header className="fp-head">
          <div>
            <span className="fp-kicker">{kicker}</span>
            <h2 id="crew-dialog-title">{title}</h2>
          </div>
          <button className="fp-close" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="fp-crew single">
          {detail && <p className="fp-detail">{detail}</p>}
          <CrewPicker
            game={game}
            selected={crew}
            onChange={setCrew}
            limit={quote.crew}
            ms={quote.ms}
            need={need}
            rule={rule}
          />
        </div>
        <footer className="fp-foot">
          <p className={info.allowed ? "" : "negative"}>
            {info.allowed ? info.cost : info.reason}
          </p>
          <div className="fp-actions">
            <button className="secondary-button" onClick={onClose}>
              취소
            </button>
            <button
              className="primary-button"
              disabled={!info.allowed}
              onClick={() => {
                act(full);
                onClose();
              }}
            >
              착수
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
  return (
    <>
      <span ref={anchor} hidden />
      {host && createPortal(body, host)}
    </>
  );
}
