import { Container, Graphics, Text } from "pixi.js";
import type {
  BuildingPresentation,
  ResidentPresentation,
  AnimationState,
} from "../presentation/GamePresentation";
import { residentPose } from "./ResidentAnimator";
import { moveResident, redirectMotion, type Motion } from "./ResidentMovement";
import { rect, label } from "./RoomRenderer";
import { residentLook } from "./residentLook";
import { dressRefugeResident, type FaceRig } from "./RefugeResidentArt";
import { drawBubble, residentBubble, type BubbleKind } from "./ResidentBubble";
import { chibiPreview, SeorinChibi } from "./SeorinChibi";
// 화면 전환 동안만 표시 위치를 보존한다. 게임 저장에는 쓰지 않으며 캠페인 변경 시 폐기한다.
const memory = new Map<
  string,
  { motion: Motion; destination: string; phase: number }
>();
let campaign = "";
export class ResidentRenderer {
  readonly container = new Container();
  private body = new Container();
  private leftLeg = new Container();
  private rightLeg = new Container();
  private leftArm = new Container();
  private rightArm = new Container();
  private selection = new Graphics();
  private gear = new Graphics();
  /** 머리 위 상태 말풍선(좌우로 뒤집히지 않게 몸 밖에 둔다) */
  private bubble = new Graphics();
  private bubbleKind: BubbleKind = null;
  private face!: FaceRig;
  private seed = 0;
  private name: Text;
  private phase: number;
  private current: ResidentPresentation;
  private destination = "";
  private motion: Motion;
  private patrol = 0;
  private departed = false;
  private chosen = false;
  /** ?chibi=seorin|frames 미리보기: 도형 대신 서린 치비 */
  private chibi: SeorinChibi | null = null;
  constructor(
    person: ResidentPresentation,
    private model: BuildingPresentation,
    onSelect: (id: string) => void,
  ) {
    this.current = person;
    const seed = [...person.id].reduce((n, c) => n + c.charCodeAt(0), 0);
    this.seed = seed;
    this.phase = seed * 0.9;
    const start =
      model.layout.nodes.find((n) => n.id === person.roomId) ??
      model.layout.nodes[0];
    this.destination = person.roomId;
    this.motion = {
      x: start.x + ((seed % 5) - 2) * 24,
      y: start.y,
      route: [],
      facing: seed % 2 ? 1 : -1,
      walking: false,
    };
    this.container.addChild(this.selection, this.body);
    // 외모(피부·머리색·머리 모양)는 초상화와 같은 규칙, 복장은 역할별 쉘터 작업복.
    const look = residentLook(person.id, person.gender, person.role, person.look);
    this.selection.addChild(new Graphics().ellipse(0, 0, 11, 3)
      .fill({ color: 0x121c1c, alpha: 0.67 }));
    this.face = dressRefugeResident({
      body: this.body, leftLeg: this.leftLeg, rightLeg: this.rightLeg,
      leftArm: this.leftArm, rightArm: this.rightArm,
    }, person.role, seed, look, person.gender === "female");
    this.body.addChild(this.gear);
    const chibi = chibiPreview();
    if (chibi) {
      this.chibi = new SeorinChibi(seed, chibi === "frames");
      this.body.visible = false;
      this.container.addChild(this.chibi.container);
    }
    this.container.addChild(this.bubble);
    this.name = label(person.name, -20, -72, 9, 0xe6dfbb);
    this.name.visible = false;
    this.container.addChild(this.name);
    this.container.eventMode = "static";
    this.container.cursor = "pointer";
    this.container.on("pointertap", (e) => {
      e.stopPropagation();
      onSelect(this.current.id);
    });
    this.container.on("pointerover", () => (this.name.visible = true));
    this.container.on("pointerout", () => (this.name.visible = this.chosen));
    if (campaign !== model.campaignId) {
      memory.clear();
      campaign = model.campaignId;
    }
    const remembered = memory.get(`${model.id}:${person.id}`);
    if (remembered) {
      this.motion = {
        ...remembered.motion,
        route: [...remembered.motion.route],
      };
      this.destination = remembered.destination;
      this.phase = remembered.phase;
    }
    this.update(person, model);
    this.draw(0, true);
  }
  update(person: ResidentPresentation, model: BuildingPresentation) {
    this.current = person;
    this.model = model;
    this.departed = !person.present;
    const target = person.present ? person.roomId : model.layout.entryNode;
    if (target !== this.destination) {
      this.destination = target;
      const seed = [...person.id].reduce((n, c) => n + c.charCodeAt(0), 0);
      this.motion = redirectMotion(
        this.motion,
        model.layout,
        target,
        person.present ? ((seed % 5) - 2) * 24 : 0,
      );
      this.patrol = 0;
    }
  }
  select(id: string) {
    this.chosen = id === this.current.id;
    this.name.visible = this.chosen;
    this.selection.clear();
    if (this.chosen)
      this.selection
        .ellipse(0, -1, 16, 5)
        .stroke({ color: 0xe3d7a6, width: 2 });
  }
  /** scale: 게임 배속(걷는 속도·순찰 주기가 이만큼 빨라진다) */
  draw(dt: number, paused: boolean, scale = 1) {
    if (!paused) {
      this.phase += dt * scale;
      this.motion = moveResident(this.motion, dt, this.current.speed * scale, false);
      this.patrol += dt * scale;
      if (
        !this.motion.walking &&
        this.patrol > 7 &&
        !this.departed &&
        (this.current.area === "guard" ||
          this.current.area === "materials" ||
          this.current.state === "idle")
      ) {
        const target = this.model.layout.nodes.find(
          (n) => n.id === this.destination,
        );
        if (target) {
          const step = Math.sin(this.phase) * 45;
          this.motion = {
            ...this.motion,
            route: [{ x: target.x + step, y: target.y }],
            walking: true,
          };
        }
        this.patrol = 0;
      }
    }
    this.container.visible = !this.departed || this.motion.walking;
    if (!this.container.visible) return;
    this.container.position.set(this.motion.x, this.motion.y);
    const state: AnimationState = this.motion.walking
        ? "walking"
        : this.current.state,
      p = residentPose(state, this.phase, this.current.area, this.seed);
    if (this.chibi) {
      this.chibi.draw(state, this.current.morale, this.phase, this.motion.facing);
      this.drawBubble(p.sit);
      return;
    }
    // 통통한 몸: 숨쉬기·걸음에 맞춰 살짝 눌렸다 늘어난다(발밑 기준)
    this.body.scale.set(this.motion.facing, p.squash);
    this.body.rotation = p.lean;
    this.body.y = p.bob + (p.sit ? 6 : 0);
    this.leftLeg.rotation = p.leftLeg;
    this.rightLeg.rotation = p.rightLeg;
    this.leftArm.rotation = p.leftArm;
    this.rightArm.rotation = p.rightArm;
    this.face.head.rotation = p.head;
    this.face.head.scale.x = p.lookBack ? -1 : 1;
    // 깜빡임(사람마다 박자가 다르다), 쉬는 사람은 눈을 감는다
    const blink = (this.phase + (this.seed % 7) * 0.53) % (3.2 + (this.seed % 5) * 0.4) < 0.13;
    this.face.eyes.scale.y = state === "resting" || blink ? 0.15 : 1;
    this.drawBubble(p.sit);
    this.gear.clear();
    if (this.current.state === "injured") {
      // 팔걸이 붕대
      rect(this.gear, -6, -25, 13, 3, 0xdbd6b6);
      this.gear.moveTo(-5, -30).lineTo(6, -18).stroke({ color: 0xdbd6b6, width: 2.4 });
    }
    if (this.current.area === "materials") {
      // 고물 상자를 안고 다닌다
      this.gear.roundRect(5, -25, 13, 11, 2).fill(0xa39069).stroke({ color: 0x5c513a, width: 1.2 });
      this.gear.moveTo(5, -20).lineTo(18, -20).stroke({ color: 0x5c644b, width: 1.4 });
    }
    if (state === "repairing") {
      const y = -27 + Math.sin(this.phase * 6) * 7;
      this.gear.moveTo(11, y + 7).lineTo(15, y - 5).stroke({ color: 0xb6a27d, width: 2.6 });
      this.gear.roundRect(10, y - 8, 10, 4.5, 1.5).fill(0xb9b9a1);
    }
    if (state === "working" && this.current.area === "food") {
      const can = this.gear;
      const y = -21 + Math.sin(this.phase * 3) * 2;
      can.roundRect(9, y, 11, 8, 2.5).fill(0x5f908c).stroke({ color: 0x253b3e, width: 1.2 });
      can.moveTo(19, y + 4).lineTo(25, y - 1).lineTo(27, y).stroke({ color: 0xa3beb4, width: 1.6 });
      for (let i = 0; i < 3; i++) {
        const fall = (this.phase * 20 + i * 3) % 8;
        can.circle(27 + i * 1.4, y + 1 + fall, 0.65).fill(0xabd9d0);
      }
    }
    if (state === "working" && this.current.area === "power") {
      // 크랭크 돌리기
      const a = this.phase * 5;
      this.gear.moveTo(12, -20).lineTo(12 + Math.cos(a) * 6, -20 + Math.sin(a) * 6)
        .stroke({ color: 0xced0ae, width: 2.4 });
      this.gear.circle(12, -20, 2).fill(0x8a8f78);
    }
  }
  private drawBubble(sit: boolean) {
    const kind = residentBubble(this.current, this.phase, this.seed);
    if (kind !== this.bubbleKind) {
      this.bubbleKind = kind;
      drawBubble(this.bubble, kind);
    }
    this.bubble.visible = !!kind;
    this.bubble.position.set(10, -64 + Math.sin(this.phase * 2.2) * 1.5 + (sit ? 6 : 0));
  }
  get id() {
    return this.current.id;
  }
  get walking() {
    return this.motion.walking && this.container.visible;
  }
  get active() {
    return this.container.visible;
  }
  get state(): AnimationState {
    return this.motion.walking ? "walking" : this.current.state;
  }
  remember() {
    if (memory.size > 500) memory.delete(memory.keys().next().value!);
    memory.set(`${this.model.id}:${this.current.id}`, {
      motion: { ...this.motion, route: [...this.motion.route] },
      destination: this.destination,
      phase: this.phase,
    });
  }
  destroy() {
    this.container.destroy({ children: true });
  }
}
