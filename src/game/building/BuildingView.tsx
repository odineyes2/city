import { useEffect, useRef, useState } from "react";
import { Application } from "pixi.js";
import {
  ArrowLeft,
  Settings2,
  ChevronsUp,
  Hammer,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import type { WorldProps } from "../GameShell";
import type { GamePresentation } from "../presentation/GamePresentation";
import { BuildingScene } from "./BuildingScene";
import RendererStats from "../hud/RendererStats";
import { GrowthControls, RoomControls, RoomRow } from "../../Management";
import ResidentPortrait, { BACKDROP } from "./ResidentPortrait";
import AssignmentControls from "./AssignmentControls";
import { visualDiagnostics, type RenderMetrics } from "../performance";
import "./building.css";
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
    // 휴대폰에서는 조작 패널을 눌러서 연다(PC는 늘 오른쪽에 보인다).
    [panel, setPanel] = useState(false),
    // 고른 방의 단면 이미지(주민 포함). 열려 있는 동안 몇 초마다 다시 찍어 움직임을 반영한다.
    [roomImage, setRoomImage] = useState<string | null>(null);
  const raw = game.buildings[b.id],
    controls = b.accessible && b.id !== 0 && !!raw;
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
        background: 0x15241e,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 1.5),
        autoDensity: true,
      })
      .then(() => {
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
            metrics: setMetrics,
            motion: setMotion,
          },
          session
            ? (session.interiors[b.id] ??= { room: "", person: "" })
            : undefined,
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
  useEffect(() => {
    setRoomImage(null);
    if (!room || !ready) return;
    let alive = true;
    const shoot = () =>
      void scene.current?.snapshot(room).then((src) => {
        if (alive && src) setRoomImage(src);
      });
    shoot();
    const t = window.setInterval(shoot, 3000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [room, ready, b.layoutKey]);
  const selectedRoom = b.rooms.find((r) => r.id === room),
    selectedPerson = b.residents.find((r) => r.id === person),
    visible = b.residents.filter((r) => r.present);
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
        aria-label="건물 단면 · 위아래로 스크롤"
        onKeyDown={(e) => {
          // 화살표·PageUp/Down은 브라우저 기본 스크롤. F는 맨 위로.
          if (e.key.toLowerCase() === "f") scene.current?.fit();
        }}
      />
      <header className="building-title">
        <span>
          {b.representative
            ? "REFUGE / FIVE LEVELS"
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
        <button onClick={() => onView("city")}>
          <ArrowLeft size={16} />
          도시
        </button>
        <button aria-label="맨 위로" title="맨 위로" onClick={() => scene.current?.fit()}>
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
        <button
          onClick={() => {
            onManageBuilding?.();
            onView("management");
          }}
        >
          <Settings2 size={16} />
          관리
        </button>
      </div>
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
          <GrowthControls game={game} building={raw} act={act} />
          <RoomControls game={game} building={raw} act={act} />
        </aside>
      )}
      <div className="interior-lists">
        <details>
          <summary>층과 방</summary>
          {b.layout.floors.map((f) => (
            <section key={f.id}>
              <button onClick={() => scene.current?.focusFloor(f.index)}>
                {f.label} · 집중
              </button>
              {f.rooms.map((r) => (
                <button
                  key={r.id}
                  aria-pressed={room === r.id}
                  onClick={() => {
                    selectInterior(r.id, "");
                    scene.current?.focusFloor(f.index);
                  }}
                >
                  {b.rooms.find((m) => m.id === r.id)?.label ?? r.label}
                  <small>
                    {b.rooms.find((m) => m.id === r.id)?.active
                      ? "가동"
                      : "비가동"}
                  </small>
                </button>
              ))}
            </section>
          ))}
        </details>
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
              {p.name}
              <small>{p.task}</small>
            </button>
          ))}
        </details>
      </div>
      {(selectedRoom || selectedPerson) && (
        <aside className="interior-inspector" aria-label="내부 선택 정보">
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
              {(() => {
                const [top, bottom] = BACKDROP[selectedPerson.role],
                  state = {
                    working: "작업 배정",
                    walking: "이동",
                    repairing: "복구 배정",
                    resting: "휴식",
                    injured: "부상 · 작업 불가",
                    idle: "대기",
                  }[scene.current?.residentState(selectedPerson.id) ?? selectedPerson.state];
                return (
                  // 카드 위쪽 가득: 역할 색 배경 위 초상화(방·건물 카드와 같은 구성)
                  <div
                    className="resident-hero"
                    style={{
                      background: `radial-gradient(circle at 50% 38%, #ffffff26, transparent 62%), linear-gradient(180deg, ${top}, ${bottom})`,
                    }}
                  >
                    <ResidentPortrait
                      key={selectedPerson.id}
                      id={selectedPerson.id}
                      name={selectedPerson.name}
                      gender={selectedPerson.gender}
                      role={selectedPerson.role}
                      morale={selectedPerson.morale}
                      injured={selectedPerson.state === "injured" || selectedPerson.injury > 0}
                      bare
                    />
                    <div className="room-hero-heading">
                      <span>RESIDENT / {selectedPerson.id}</span>
                      <small>{state}</small>
                    </div>
                  </div>
                );
              })()}
              <h2>{selectedPerson.name}</h2>
              <p className="resident-meta">
                {
                  {
                    farmer: "농부",
                    engineer: "기술자",
                    scavenger: "회수자",
                    guard: "경비",
                  }[selectedPerson.role]
                }{" "}
                · {selectedPerson.gender === "female" ? "여성" : "남성"} · 숙련{" "}
                {selectedPerson.skill.toFixed(1)} · 사기 {Math.round(selectedPerson.morale)}
              </p>
              <AssignmentControls game={game} act={act} person={selectedPerson.id} />
              <p>
                건강 {Math.round(selectedPerson.health)} · 부상{" "}
                {Math.round(selectedPerson.injury)}
                {` · 허기 ${Math.round(selectedPerson.hunger)} · 갈증 ${Math.round(selectedPerson.thirst)}`}
              </p>
              <p>{selectedPerson.task}</p>
              <small>표시 이동은 생산 계산을 지연시키지 않습니다.</small>
            </>
          ) : (
            selectedRoom && (
              <>
                <div className="room-hero">
                  {roomImage ? (
                    <img src={roomImage} alt={`${selectedRoom.label} 모습`} />
                  ) : (
                    <div className="room-hero-empty" aria-hidden />
                  )}
                  <div className="room-hero-heading">
                    <span>ROOM / {selectedRoom.kind.toUpperCase()}</span>
                    <small>{selectedRoom.active ? "운영 중" : "비가동"}</small>
                  </div>
                </div>
                <h2>{selectedRoom.label}</h2>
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
                {selectedRoom.progress !== null && (
                  <progress max={100} value={selectedRoom.progress} />
                )}
                {selectedRoom.slot !== null &&
                  game.buildings[b.id]?.rooms[selectedRoom.slot] && (
                    <RoomRow
                      key={`${b.id}:${selectedRoom.slot}:${selectedRoom.kind}`}
                      game={game}
                      act={act}
                      building={game.buildings[b.id]}
                      index={selectedRoom.slot}
                      label={`${selectedRoom.slot + 1}번 칸`}
                    />
                  )}
                <small>
                  {selectedRoom.workers
                    .map((id) => b.residents.find((p) => p.id === id)?.name)
                    .join(" · ")}
                </small>
              </>
            )
          )}
        </aside>
      )}
      <div className="interior-caption">
        {b.paused ? "시간·주민 활동 일시정지" : "공동체 운영 중"} · 스크롤로
        위아래 보기 / F 맨 위
        {!b.representative && " · 칸을 눌러 시설 개발"}
        {b.warning && <b>{b.warning}</b>}
      </div>
      <RendererStats metrics={metrics} />
    </div>
  );
}
