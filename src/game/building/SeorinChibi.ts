// 서린 치비(그림 조각 인형) — 실제 게임 화면 미리보기용.
// 주소에 ?chibi=seorin을 붙이면 켜지고(이 브라우저에 기억), ?chibi=off로 끈다. 켜지면 건물 안 주민이 모두 서린 치비로 그려진다.
// ?chibi=frames는 걷기·서 있기를 AI 영상에서 뽑은 프레임 그림(seorin-frames)으로, 나머지는 조각 인형으로 그린다(비교 시험).
// 조각·관절 값은 art/chibi/seorin/rig.json(시안 cut2.py가 만든 것). 옆모습(S)·정면(F)·앉기(T) 세 몸과 표정별 머리.
import { Assets, Container, Sprite, Texture } from "pixi.js";
import type { AnimationState } from "../presentation/GamePresentation";
import rigJson from "./art/chibi/seorin/rig.json";
import frameMeta from "./art/chibi/seorin-frames/meta.json";

type Kind = "F" | "S" | "T";
type Mood = "neutral" | "joy" | "tired" | "sad";
interface Piece { file: string; x: number; y: number; w: number; h: number; px: number; py: number }
interface BodyRig { ground: number; scale?: number; heads: Record<string, Piece>; [part: string]: unknown }
const RIG = rigJson as unknown as Record<Kind, BodyRig>;

const files = import.meta.glob("./art/chibi/seorin/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const urlOf = (file: string) => files[`./art/chibi/seorin/${file}`];
const textures = new Map<string, Texture>();
let loading: Promise<void> | null = null;
function loadTextures() {
  loading ??= Promise.allSettled(
    Object.values(files).map(async (url) => textures.set(url, await Assets.load<Texture>(url))),
  ).then(() => undefined);
  return loading;
}

export type ChibiMode = "seorin" | "frames";
/** 미리보기 스위치. 주소의 ?chibi=seorin|frames|off를 브라우저에 기억한다. */
export function chibiPreview(): ChibiMode | null {
  try {
    const q = new URLSearchParams(location.search).get("chibi");
    if (q === "seorin" || q === "frames") localStorage.setItem("city.chibi", q);
    if (q === "off") localStorage.removeItem("city.chibi");
    const v = localStorage.getItem("city.chibi");
    return v === "seorin" || v === "frames" ? v : null;
  } catch {
    return null;
  }
}

// 프레임 그림(걷기 17장 = 두 걸음, 서 있기 60장 = 5초 반복). 오른쪽을 본 옆모습·정면.
const frameFiles = import.meta.glob("./art/chibi/seorin-frames/*/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
type Clip = "walk" | "idle";
const clipUrls = (clip: Clip) =>
  Object.keys(frameFiles).filter((k) => k.includes(`/seorin-frames/${clip}/`)).sort().map((k) => frameFiles[k]);
const clipTextures: Record<Clip, (Texture | null)[]> = { walk: [], idle: [] };
let framesLoading: Promise<void> | null = null;
function loadFrames() {
  framesLoading ??= Promise.all((["walk", "idle"] as Clip[]).map(async (clip) => {
    const urls = clipUrls(clip);
    clipTextures[clip] = urls.map(() => null);
    await Promise.allSettled(urls.map(async (u, i) => { clipTextures[clip][i] = await Assets.load<Texture>(u); }));
  })).then(() => undefined);
  return framesLoading;
}

/** 사기 → 기분(시안 임시 경계: 70 이상 높음, 50 미만 낮음, 30 미만 슬픔) */
export const moodOf = (morale: number): Mood => (morale >= 70 ? "joy" : morale < 30 ? "sad" : morale < 50 ? "tired" : "neutral");

const MOOD: Record<Mood, { speed: number; bounce: number; swing: number; slump: number; acts: string[] }> = {
  neutral: { speed: 1, bounce: 1, swing: 1, slump: 0, acts: ["stretch", "look", "hop", "yawn"] },
  joy: { speed: 1.35, bounce: 1.8, swing: 1.4, slump: 0, acts: ["cheer", "hop", "look", "hop"] },
  tired: { speed: 0.55, bounce: 0.35, swing: 0.45, slump: 1, acts: ["sigh", "look", "sigh", "yawn"] },
  sad: { speed: 0.5, bounce: 0.3, swing: 0.35, slump: 1.3, acts: ["wipe", "sigh", "wipe", "sigh"] },
};
/** 키(머리 끝~발) px — 도형 주민과 비슷하게 */
const HEIGHT = 58;

function faceFor(state: AnimationState, mood: Mood) {
  if (state === "resting" || state === "injured") return { neutral: "sleep", joy: "neutral", tired: "tired", sad: "sad" }[mood];
  if (state === "working" || state === "repairing") return mood === "sad" || mood === "tired" ? mood : "focus";
  return mood;
}

/** 관절 하나: 관절 위치에 놓인 상자(돌림) 안에 그림을 둔다 */
class Joint {
  readonly c = new Container();
  readonly s = new Sprite(Texture.EMPTY);
  constructor(readonly piece: Piece) {
    this.s.position.set(piece.x - piece.px, piece.y - piece.py);
    this.s.width = piece.w;
    this.s.height = piece.h;
    this.c.position.set(piece.px, piece.py);
    this.c.addChild(this.s);
  }
  set(piece: Piece) {
    const tex = textures.get(urlOf(piece.file));
    if (tex && this.s.texture !== tex) {
      this.s.texture = tex;
      this.s.position.set(piece.x - piece.px, piece.y - piece.py);
      this.s.width = piece.w;
      this.s.height = piece.h;
    }
  }
  pose(angle: number, dx = 0, dy = 0) {
    this.c.position.set(this.piece.px + dx, this.piece.py + dy);
    this.c.rotation = angle;
  }
}

class Body {
  readonly root = new Container();
  readonly joints: Record<string, Joint> = {};
  head: Joint;
  constructor(readonly kind: Kind, order: [string, string][]) {
    const rig = RIG[kind];
    for (const [name, key] of order) {
      const j = new Joint(rig[key] as Piece);
      this.joints[name] = j;
      this.root.addChild(j.c);
    }
    this.head = new Joint(rig.heads.neutral);
    this.root.addChild(this.head.c);
  }
  refresh(face: string) {
    for (const j of Object.values(this.joints)) j.set(j.piece);
    const rig = RIG[this.kind];
    this.head.set(rig.heads[face] ?? rig.heads.neutral);
  }
}

export class SeorinChibi {
  readonly container = new Container();
  private bodies: Record<Kind, Body>;
  private holder = new Container();
  private film: Sprite | null = null;
  constructor(private seed: number, frames = false) {
    this.bodies = {
      S: new Body("S", [["far", "arm"], ["legB", "legBack"], ["legF", "legFront"], ["body", "body"], ["arm", "arm"]]),
      F: new Body("F", [["legL", "legL"], ["legR", "legR"], ["body", "body"], ["armL", "armL"], ["armR", "armR"]]),
      T: new Body("T", [["body", "body"]]),
    };
    // 뒤쪽 팔은 어둡게
    this.bodies.S.joints.far.s.tint = 0x9a9aa8;
    this.container.addChild(this.holder);
    for (const b of Object.values(this.bodies)) this.holder.addChild(b.root);
    void loadTextures();
    if (frames) {
      this.film = new Sprite(Texture.EMPTY);
      this.film.anchor.set(0.5, 1);
      this.film.visible = false;
      this.container.addChild(this.film);
      void loadFrames();
    }
  }

  /** 프레임 그림으로 그릴 수 있으면 그리고 true. phase로 장을 골라 게임 배속·일시정지를 따른다 */
  private drawFilm(state: AnimationState, mood: Mood, phase: number, facing: number) {
    const clip: Clip | null = state === "walking" ? "walk" : state === "idle" ? "idle" : null;
    if (!this.film || !clip) return false;
    const list = clipTextures[clip], meta = (frameMeta as Record<Clip, { count: number; fps: number }>)[clip];
    const rate = clip === "walk" ? MOOD[mood].speed : 1;
    const tex = list.length ? list[Math.floor(phase * meta.fps * rate + this.seed) % list.length] : null;
    if (!tex) return false;   // 아직 못 받았으면 조각 인형으로
    this.film.texture = tex;
    const k = HEIGHT / tex.height;
    this.film.scale.set(k * (clip === "walk" ? facing : 1), k);
    this.film.visible = true;
    this.holder.visible = false;
    return true;
  }

  draw(state: AnimationState, morale: number, phase: number, facing: number) {
    const mood = moodOf(morale);
    if (this.drawFilm(state, mood, phase, facing)) return;
    if (this.film) this.film.visible = false;
    this.holder.visible = true;
    const m = MOOD[mood];
    const kind: Kind = state === "resting" || state === "injured" ? "T" : state === "idle" ? "F" : "S";
    for (const [k, b] of Object.entries(this.bodies)) b.root.visible = k === kind;
    const rig = RIG[kind];
    const body = this.bodies[kind];
    let face = faceFor(state, mood);
    const blink = (phase + (this.seed % 7) * 0.53) % (3.4 + (this.seed % 5) * 0.4) < 0.13;
    if (blink && face === "neutral" && rig.heads.blink) face = "blink";
    body.refresh(face);

    const ref = kind === "T" ? RIG.S : rig;
    const sc = (HEIGHT / (ref.ground - ref.heads.neutral.y)) * (rig.scale ?? 1);
    const h = rig.ground - rig.heads.neutral.y;
    const footX = kind === "S" ? 280 : kind === "T" ? 270 : 256;
    const breath = Math.sin(phase * 2.4);
    let lean = 0.05 * m.slump, bob = 0, squash = 1 + breath * 0.02 - 0.02 * m.slump;
    let head = 0.1 * m.slump + Math.sin(phase * 1.3 + this.seed) * 0.03, lookBack = false, shake = 0, sigh = 0;
    const j = body.joints;

    if (kind === "T") {
      squash = 1 + Math.sin(phase * 1.2) * 0.015; lean = 0; head = 0;
      if (mood === "neutral") head = 0.04 + Math.sin(phase * 0.9) * 0.06;
      if (mood === "joy") { lean = Math.sin(phase * 1.4) * 0.03; head = Math.sin(phase * 1.4 + 1) * 0.05; }
      if (mood === "tired") head = 0.08 + Math.sin(phase * 0.6) * 0.03;
      if (mood === "sad") { head = 0.06; shake = Math.max(0, Math.sin(phase * 9)) * (Math.sin(phase * 0.8) > 0.2 ? 1 : 0); }
    } else if (kind === "S") {
      let arm = breath * 0.03, far = -breath * 0.03, legF = 0, legB = 0;
      if (state === "walking") {
        const w = Math.sin(phase * 8 * m.speed);
        legF = -w * 0.5 * m.swing; legB = w * 0.5 * m.swing;
        arm = w * 0.45 * m.swing; far = -w * 0.45 * m.swing;
        bob = -Math.abs(w) * 0.03 * m.bounce;
        squash = 1 - 0.05 * Math.abs(Math.cos(phase * 8 * m.speed)) * m.bounce - 0.02 * m.slump;
        lean = 0.06 + 0.06 * m.slump; head += w * 0.04;
      } else {
        // 일하기·수리: 팔 휘두르기(사기 낮으면 느리게)
        const s = Math.sin(phase * 6 * m.speed);
        arm = -1.15 + s * 0.85; far = -0.6; lean = 0.14 + 0.04 * m.slump;
        bob = -Math.max(0, s) * 0.008;
      }
      j.far.pose(far, -14, -2); j.legB.pose(legB); j.legF.pose(legF); j.arm.pose(arm);
    } else {
      // 정면 서 있기: 기분마다 가끔 하는 동작
      let armL = breath * 0.03, armR = -breath * 0.03;
      const local = phase + (this.seed % 13) * 0.7, t = local % 7;
      if (t <= 1.8) {
        const k = t / 1.8, arc = Math.sin(k * Math.PI), act = m.acts[Math.floor(local / 7 + this.seed) % m.acts.length];
        if (act === "stretch") { armL = 2.5 * arc; armR = -2.5 * arc; squash = 1 + 0.06 * arc; }
        if (act === "look") lookBack = k > 0.3 && k < 0.7;
        if (act === "hop" || act === "cheer") {
          bob = -Math.abs(Math.sin(k * Math.PI * 2)) * 0.06 * (act === "cheer" ? 1.3 : 1);
          squash = 1 - 0.07 * Math.abs(Math.cos(k * Math.PI * 2));
          const up = act === "cheer" ? 2.8 : 0.6; armL = up * arc; armR = -up * arc;
        }
        if (act === "yawn") armL = -1.4 * arc;
        if (act === "sigh") { sigh = arc; squash -= 0.06 * arc; }
        if (act === "wipe") armL = -2.3 * arc;
      }
      j.legL.pose(0); j.legR.pose(0); j.armL.pose(armL); j.armR.pose(armR);
      head = (head - 0.1 * m.slump) * 0.6;
    }
    body.head.pose(head, 0, kind === "F" ? 0.012 * h * m.slump : 0);
    body.head.c.scale.x = lookBack ? -1 : 1;

    // 몸 전체: 발밑 기준으로 크기·기울기·눌림
    this.holder.position.set(0, (bob * h + sigh * 0.012 * h) * sc - shake * 3 * sc);
    this.holder.scale.set(sc * facing, sc);
    this.holder.rotation = 0;
    for (const b of Object.values(this.bodies)) {
      b.root.pivot.set(footX, rig.ground);
      b.root.rotation = lean;
      b.root.scale.set(1, squash);
    }
  }

  destroy() {
    this.container.destroy({ children: true });
  }
}
