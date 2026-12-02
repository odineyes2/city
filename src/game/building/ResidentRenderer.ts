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
  private name: Text;
  private phase: number;
  private current: ResidentPresentation;
  private destination = "";
  private motion: Motion;
  private patrol = 0;
  private departed = false;
  private chosen = false;
  constructor(
    person: ResidentPresentation,
    private model: BuildingPresentation,
    onSelect: (id: string) => void,
  ) {
    this.current = person;
    const seed = [...person.id].reduce((n, c) => n + c.charCodeAt(0), 0);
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
    // 외모(피부·머리·옷)는 초상화와 같은 규칙으로 아이디·성별에서 정한다.
    const look = residentLook(person.id, person.gender, person.role, person.look),
      skin = look.skin,
      shirt = look.shirt,
      female = person.gender === "female",
      half = female ? 7 : 8;
    for (const [limb, x] of [
      [this.leftLeg, -4],
      [this.rightLeg, 4],
    ] as const) {
      limb.position.set(x, -15);
      const g = new Graphics();
      rect(g, -3, 0, 6, 13, 0x404b43);
      rect(g, -3, 11, 9, 4, 0x222e28);
      limb.addChild(g);
      this.body.addChild(limb);
    }
    const torso = new Graphics();
    torso.roundRect(-half, -36, half * 2, 22, 3).fill(shirt);
    rect(torso, -7, -25, 14, 5, 0x58664e);
    rect(torso, -6, -19, 12, 3, 0x302e27);
    rect(torso, -5, -34, 3, 13, 0xa5ae8b);
    rect(torso, 3, -32, 3, 6, 0x586750);
    this.body.addChild(torso);
    for (const [limb, x] of [
      [this.leftArm, -half - 1],
      [this.rightArm, half],
    ] as const) {
      limb.position.set(x, -33);
      const g = new Graphics();
      g.roundRect(-3, 0, 6, 12, 2).fill(shirt);
      rect(g, -2, 11, 4, 6, skin);
      limb.addChild(g);
      this.body.addChild(limb);
    }
    // 뒷머리(머리 뒤에 먼저 그림): 긴 머리·묶은 머리·단발
    const backHair = new Graphics();
    if (look.style === "long") backHair.roundRect(-8, -51, 15, 19, 4).fill(look.hair);
    if (look.style === "bob") backHair.roundRect(-8, -51, 15, 12, 4).fill(look.hair);
    if (look.style === "ponytail") {
      backHair.roundRect(-7, -52, 13, 8, 4).fill(look.hair);
      backHair.roundRect(-11, -49, 5, 12, 2).fill(look.hair);
    }
    this.body.addChild(backHair);
    const head = new Graphics();
    head.roundRect(-6, -49, 12, 14, 4).fill(skin);
    if (female) {
      // 앞머리와 옆머리
      head.poly([-6, -44, -7, -51, -2, -54, 5, -53, 7, -48, 6, -46, 2, -50, -2, -48, -4, -46]).fill(look.hair);
      rect(head, -7, -47, 2, 9, look.hair);
    } else if (look.style === "crop") {
      head.roundRect(-6, -52, 12, 5, 2).fill(look.hair);
    } else if (look.style === "swept") {
      head.poly([-6, -45, -6, -51, -1, -54, 6, -52, 7, -49, 1, -50, -3, -48]).fill(look.hair);
    } else {
      head
        .poly([-6, -43, -6, -50, -3, -53, 4, -52, 7, -48, 6, -45, 0, -49, -3, -47])
        .fill(look.hair);
    }
    rect(head, 3, -44, 2, 2, 0x29342c);
    rect(head, 5, -40, 3, 3, skin);
    if (person.role === "engineer") {
      head.roundRect(-7, -52, 15, 6, 3).fill(0xc2b47f);
      rect(head, -8, -48, 18, 2, 0xd0bd80);
    }
    this.body.addChild(head, this.gear);
    this.name = label(person.name, -20, -67, 9, 0xe6dfbb);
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
    this.body.scale.x = this.motion.facing;
    const state: AnimationState = this.motion.walking
        ? "walking"
        : this.current.state,
      p = residentPose(state, this.phase, this.current.area);
    this.body.rotation = p.lean;
    this.body.y = p.bob + (p.sit ? 9 : 0);
    this.leftLeg.rotation = p.leftLeg;
    this.rightLeg.rotation = p.rightLeg;
    this.leftArm.rotation = p.leftArm;
    this.rightArm.rotation = p.rightArm;
    this.gear.clear();
    if (this.current.warning) {
      this.gear.poly([-14, -57, -7, -45, -21, -45]).fill(0xc5ac70);
      rect(this.gear, -15, -53, 2, 4, 0x283b2c);
    }
    if (this.current.state === "injured") {
      rect(this.gear, -6, -31, 13, 4, 0xdbd6b6);
      this.gear
        .moveTo(-5, -34)
        .lineTo(7, -23)
        .stroke({ color: 0xdbd6b6, width: 3 });
    }
    if (this.current.area === "materials") {
      rect(this.gear, 7, -26, 15, 14, 0xa39069);
      this.gear
        .moveTo(7, -26)
        .lineTo(22, -12)
        .stroke({ color: 0x5c644b, width: 2 });
    }
    if (state === "repairing") {
      const y = -35 + Math.sin(this.phase * 6) * 10;
      this.gear
        .moveTo(13, y + 9)
        .lineTo(18, y - 7)
        .stroke({ color: 0xb6a27d, width: 3 });
      rect(this.gear, 12, y - 10, 13, 5, 0xb9b9a1);
    }
    if (state === "working" && this.current.area === "food") {
      rect(this.gear, 12, -22, 12, 9, 0x9cae91);
      this.gear
        .moveTo(24, -19)
        .lineTo(31, -24)
        .stroke({ color: 0x9cae91, width: 3 });
    }
    if (state === "working" && this.current.area === "power") {
      this.gear
        .moveTo(10, -20)
        .lineTo(22, -34)
        .stroke({ color: 0xced0ae, width: 3 });
    }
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
