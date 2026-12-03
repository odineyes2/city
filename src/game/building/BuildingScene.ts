import { Application, Container, Graphics, Rectangle, type Ticker } from "pixi.js";
import type { BuildingPresentation } from "../presentation/GamePresentation";
import { RoomRenderer } from "./RoomRenderer";
import type { RoomTextures } from "./DistrictRoomArt";
import { drawFloors } from "./FloorRenderer";
import { ResidentRenderer } from "./ResidentRenderer";
import type { InteriorSession } from "../ViewSession";
import {
  FrameMeter,
  registerScene,
  visualDiagnostics,
  type RenderMetrics,
} from "../performance";
export interface SceneCallbacks {
  room: (id: string) => void;
  resident: (id: string) => void;
  metrics: (m: RenderMetrics) => void;
  motion: (ticks: number) => void;
  /** 칸·주민이 아닌 빈 곳을 눌렀을 때(선택 정보 창 닫기) */
  empty?: () => void;
}
export class BuildingScene {
  private world = new Container();
  private rooms: RoomRenderer[] = [];
  private actors = new Map<string, ResidentRenderer>();
  private background = new Graphics();
  private resize: ResizeObserver;
  private unregister: () => void;
  private meter = new FrameMeter("pixi");
  private dragging = false;
  private last = { x: 0, y: 0 };
  private start = { x: 0, y: 0 };
  /** 세로 스크롤 높이를 만드는 빈 상자. 캔버스는 화면 크기로 고정(sticky)하고 이 상자로 스크롤한다. */
  private spacer = document.createElement("div");
  private disposed = false;
  /** 창 너비 맞춤 대비 확대 배율. Ctrl+휠·확대 버튼으로 바꾼다. */
  private zoom = 1;
  static readonly MIN_ZOOM = 1;
  static readonly MAX_ZOOM = 4;
  private motionTicks = 0;
  private reportElapsed = 0;
  constructor(
    private app: Application,
    private host: HTMLElement,
    private model: BuildingPresentation,
    private callbacks: SceneCallbacks,
    private viewState?: InteriorSession,
    roomArt: RoomTextures = {},
  ) {
    this.unregister = registerScene("building");
    app.stage.addChild(this.background, this.world);
    this.world.addChild(drawFloors(model.layout));
    for (const room of model.layout.floors.flatMap((f) => f.rooms)) {
      const renderer = new RoomRenderer(
        room,
        model.rooms.find((r) => r.id === room.id)!,
        (id) => {
          if (
            Math.hypot(this.last.x - this.start.x, this.last.y - this.start.y) <
            6
          ) {
            this.picked = true;
            this.callbacks.room(id);
          }
        },
        roomArt[room.kind],
      );
      this.rooms.push(renderer);
      this.world.addChild(renderer.container);
    }
    this.host.dataset.hydroArt = roomArt.hydro ? "refuge" : "default";
    this.host.dataset.districtRooms = Object.keys(roomArt).sort().join(",");
    this.update(model);
    this.resize = new ResizeObserver(() => {
      if (this.disposed) return;
      this.resizeViewport();
      this.bound();
    });
    this.resize.observe(host);
    // 휠·터치·스크롤 막대는 브라우저 기본 스크롤을 쓴다. Ctrl+휠(트랙패드 핀치 포함)은 확대·축소.
    // 확대하면 가로로도 넘치므로 가로 스크롤도 생긴다.
    app.renderer.events.autoPreventDefault = false;
    app.canvas.style.touchAction = "pan-x pan-y";
    host.appendChild(this.spacer);
    host.addEventListener("scroll", this.scroll, { passive: true });
    host.addEventListener("wheel", this.wheel, { passive: false });
    host.addEventListener("pointerdown", this.down);
    host.addEventListener("click", this.click);
    // 끄는 동안 커서가 단면 밖으로 나가도 계속 따라가도록 창 전체에서 받는다.
    window.addEventListener("pointermove", this.move);
    window.addEventListener("pointerup", this.up);
    window.addEventListener("pointercancel", this.up);
    app.ticker.add(this.tick);
    this.fit();
    const saved = viewState?.camera;
    if (saved) {
      this.zoom = this.clampZoom(saved.zoom ?? 1);
      this.resizeViewport();
      host.scrollLeft = saved.x;
      host.scrollTop = saved.y;
      this.scroll();
    }
  }
  update(model: BuildingPresentation, room = "", resident = "") {
    this.model = model;
    for (const r of this.rooms)
      r.update(
        model.rooms.find((m) => m.id === r.layout.id)!,
        r.layout.id === room,
      );
    for (const [id, actor] of this.actors)
      if (!model.residents.some((p) => p.id === id)) {
        actor.destroy();
        this.actors.delete(id);
      }
    for (const person of model.residents) {
      let actor = this.actors.get(person.id);
      if (!actor && person.present) {
        actor = new ResidentRenderer(person, model, (id) => {
          if (
            Math.hypot(this.last.x - this.start.x, this.last.y - this.start.y) <
            6
          ) {
            this.picked = true;
            this.callbacks.resident(id);
          }
        });
        this.actors.set(person.id, actor);
        this.world.addChild(actor.container);
      }
      actor?.update(person, model);
      actor?.select(resident);
    }
  }
  private tick = (ticker: Ticker) => {
    const dt = Math.min(0.08, ticker.deltaMS / 1000),
      // 게임 배속만큼 주민 걷기와 칸 움직임을 빠르게(2배속이면 두 배)
      scale = this.model.timeScale || 1;
    visualDiagnostics.buildingFrames++;
    for (const room of this.rooms) room.tick(dt * scale, this.model.paused);
    for (const actor of this.actors.values()) actor.draw(dt, this.model.paused, scale);
    if (!this.model.paused) this.motionTicks++;
    this.reportElapsed += dt;
    if (this.reportElapsed > 1) {
      this.reportElapsed = 0;
      this.callbacks.motion(this.motionTicks);
      this.host.dataset.walking = String(
        [...this.actors.values()].filter((a) => a.walking).length,
      );
      this.host.dataset.actors = String(
        [...this.actors.values()].filter((a) => a.active).length,
      );
    }
    const m = this.meter.sample(ticker.deltaMS, {
      calls: -1,
      geometries: -1,
      textures: -1,
    });
    if (m) this.callbacks.metrics(m);
  };
  /** 위 여백(건물 위 머리글과 겹치지 않게)과 아래 여백(도구 막대) */
  private get padTop() {
    return this.host.clientWidth < 620 ? 70 : 64;
  }
  private padBottom = 96;
  private resizeViewport = () => {
    if (this.disposed) return;
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    this.app.renderer.resize(w, h);
    this.background.clear().rect(0, 0, w, h).fill(0x16272c);
    for (let i = 0; i < 9; i++)
      this.background
        .moveTo(0, 160 + i * 90)
        .lineTo(w, 130 + i * 90)
        .stroke({ color: 0x78889a, width: 22, alpha: 0.045 });
    // 배율 1이면 건물 너비 = 창 너비(좌우 여백 없음). 확대하면 가로로도 넘쳐 가로 스크롤이 생긴다.
    const scale = (w / this.model.layout.width) * this.zoom,
      contentW = this.model.layout.width * scale,
      content = this.padTop + this.model.layout.height * scale + this.padBottom;
    this.world.scale.set(scale);
    // 빈 상자는 캔버스(화면 높이) 아래에 붙으므로 높이는 넘치는 만큼만, 너비는 건물 전체만큼.
    this.spacer.style.height = `${Math.max(0, content - h)}px`;
    this.spacer.style.width = this.zoom > 1 ? `${Math.ceil(contentW)}px` : "";
  };
  private scroll = () => {
    if (this.disposed) return;
    this.world.x = -this.host.scrollLeft;
    this.world.y = this.padTop - this.host.scrollTop;
    this.rememberCamera();
  };
  private clampZoom(z: number) {
    return Math.min(BuildingScene.MAX_ZOOM, Math.max(BuildingScene.MIN_ZOOM, z));
  }
  /** 화면 안의 한 점(px, py)을 고정한 채 배율을 바꾼다. */
  private zoomAt(next: number, px: number, py: number) {
    next = this.clampZoom(next);
    if (Math.abs(next - this.zoom) < 1e-3) return;
    const s1 = this.world.scale.x,
      wx = (this.host.scrollLeft + px) / s1,
      wy = (this.host.scrollTop + py - this.padTop) / s1;
    this.zoom = next;
    this.resizeViewport();
    const s2 = this.world.scale.x;
    this.host.scrollLeft = wx * s2 - px;
    this.host.scrollTop = wy * s2 + this.padTop - py;
    this.scroll();
  }
  private wheel = (e: WheelEvent) => {
    // 그냥 휠은 기존처럼 스크롤. Ctrl+휠(트랙패드 핀치도 Ctrl+휠로 들어온다)만 확대·축소.
    if (!e.ctrlKey || this.disposed) return;
    e.preventDefault();
    const rect = this.host.getBoundingClientRect(),
      delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.zoomAt(
      this.zoom * Math.exp(-delta * 0.0025),
      e.clientX - rect.left,
      e.clientY - rect.top,
    );
  };
  /** 확대(+1)·축소(-1) 버튼: 화면 가운데를 기준으로 한 단계 */
  zoomBy = (direction: 1 | -1) => {
    this.zoomAt(
      this.zoom * (direction > 0 ? 1.4 : 1 / 1.4),
      this.host.clientWidth / 2,
      this.host.clientHeight / 2,
    );
  };
  /** 맨 위로(배율도 창 너비 맞춤으로 되돌린다) */
  fit = () => {
    this.zoom = 1;
    this.resizeViewport();
    this.host.scrollLeft = 0;
    this.host.scrollTop = 0;
    this.scroll();
  };
  /** 화면 높이의 일부만큼 위·아래로 스크롤 */
  scrollBy = (direction: 1 | -1) => {
    this.host.scrollBy({
      top: direction * this.host.clientHeight * 0.6,
      behavior: "smooth",
    });
  };
  residentState = (id: string) => this.actors.get(id)?.state;
  /** 방 하나를 단면에서 그대로 잘라 낸 이미지(그 방에 있는 주민 포함). 선택 테두리는 빼고 찍는다. */
  snapshot = async (roomId: string): Promise<string | null> => {
    const room = this.rooms.find((r) => r.layout.id === roomId);
    if (!room || this.disposed) return null;
    const { x, y, width } = room.layout,
      highlight = room.highlight.visible;
    room.highlight.visible = false;
    try {
      return await this.app.renderer.extract.base64({
        target: this.world,
        frame: new Rectangle(x - 2, y - 4, width + 4, 142),
        resolution: 1.6,
      });
    } catch {
      return null;
    } finally {
      room.highlight.visible = highlight;
    }
  };
  focusFloor = (index: number) => {
    const f = this.model.layout.floors[index];
    if (!f) return;
    const s = this.world.scale.x;
    this.host.scrollTo({
      top: this.padTop + (f.y + 68) * s - this.host.clientHeight / 2,
      behavior: "smooth",
    });
  };
  private bound() {
    this.resizeViewport();
    this.scroll();
  }
  private rememberCamera() {
    // 스크롤 위치와 확대 배율을 기억한다(크기의 기준은 창 너비).
    const camera = {
      x: this.host.scrollLeft,
      y: this.host.scrollTop,
      scale: this.world.scale.x,
      zoom: this.zoom,
    };
    if (this.viewState) this.viewState.camera = camera;
    this.host.dataset.camera = JSON.stringify(camera);
  }
  private dragTouch = false;
  /** 이번 누름에서 칸이나 주민을 골랐는가 */
  private picked = false;
  // click은 pointerup(칸·주민 선택) 뒤에 온다: 아무것도 안 골랐고 끌지 않았으면 빈 곳을 누른 것
  private click = (e: MouseEvent) => {
    if (e.button !== 0) return;
    if (!this.picked && Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y) < 6)
      this.callbacks.empty?.();
    this.picked = false;
  };
  private down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.picked = false;
    this.dragging = true;
    this.dragTouch = e.pointerType === "touch";
    this.last = { x: e.clientX, y: e.clientY };
    this.start = { ...this.last };
  };
  // 왼쪽 버튼으로 잡고 끌면 스크롤한다(마우스·펜, 확대했으면 가로도). 터치는 브라우저 기본 스크롤을 쓴다.
  // 6px 넘게 움직였으면 방·주민 선택으로 치지 않는다(선택 콜백이 같은 거리를 본다).
  private move = (e: PointerEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.last.x,
      dy = e.clientY - this.last.y;
    this.last = { x: e.clientX, y: e.clientY };
    if (
      this.dragTouch ||
      Math.hypot(this.last.x - this.start.x, this.last.y - this.start.y) < 6
    )
      return;
    this.host.classList.add("dragging");
    this.host.scrollLeft -= dx;
    this.host.scrollTop -= dy;
  };
  private up = () => {
    this.dragging = false;
    this.host.classList.remove("dragging");
  };
  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    for (const actor of this.actors.values()) actor.remember();
    this.resize.disconnect();
    this.host.removeEventListener("scroll", this.scroll);
    this.host.removeEventListener("wheel", this.wheel);
    this.spacer.remove();
    this.host.removeEventListener("pointerdown", this.down);
    this.host.removeEventListener("click", this.click);
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("pointerup", this.up);
    window.removeEventListener("pointercancel", this.up);
    this.app.ticker.remove(this.tick);
    this.unregister();
    this.app.destroy(true, { children: true });
  }
}
