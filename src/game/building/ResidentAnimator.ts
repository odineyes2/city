import type { AnimationState } from "../presentation/GamePresentation";
export interface Pose {
  leftLeg: number;
  rightLeg: number;
  leftArm: number;
  rightArm: number;
  lean: number;
  bob: number;
  sit: boolean;
  /** 머리 기울기(갸웃·하품) */
  head: number;
  /** 잠깐 뒤를 돌아본다(두리번) */
  lookBack: boolean;
  /** 세로 눌림·늘어남(숨쉬기·통통 걸음). 1이 기본 */
  squash: number;
}
/** 가만히 있을 때 가끔 하는 동작 */
export type IdleAction = "stretch" | "look" | "hop" | "yawn" | null;
const IDLE_ACTIONS: IdleAction[] = ["stretch", "look", "hop", "yawn"];
/** 9초마다 한 번, 처음 1.6초 동안 사람마다 다른 동작을 한다 */
export function idleAction(phase: number, seed: number): { action: IdleAction; t: number } {
  const local = phase + (seed % 13) * 0.7,
    t = local % 9;
  if (t > 1.6) return { action: null, t: 0 };
  return { action: IDLE_ACTIONS[Math.floor(local / 9 + seed) % IDLE_ACTIONS.length], t: t / 1.6 };
}
export function residentPose(
  state: AnimationState,
  phase: number,
  area: string | null,
  seed = 0,
): Pose {
  const p: Pose = {
    leftLeg: 0,
    rightLeg: 0,
    leftArm: 0.08,
    rightArm: -0.08,
    lean: 0,
    bob: Math.sin(phase * 2) * 0.35,
    sit: false,
    head: Math.sin(phase * 1.3 + seed) * 0.03,
    lookBack: false,
    squash: 1 + Math.sin(phase * 2.4) * 0.025,
  };
  if (state === "idle") {
    const { action, t } = idleAction(phase, seed),
      arc = Math.sin(t * Math.PI);
    if (action === "stretch") {
      p.leftArm = -2.8 * arc;
      p.rightArm = -2.6 * arc;
      p.squash = 1 + 0.08 * arc;
      p.head = -0.15 * arc;
    }
    if (action === "look") {
      p.lookBack = t > 0.25 && t < 0.75;
      p.head = 0.12 * arc;
    }
    if (action === "hop") {
      p.bob = -Math.abs(Math.sin(t * Math.PI * 2)) * 5;
      p.squash = 1 - 0.08 * Math.abs(Math.cos(t * Math.PI * 2));
      p.leftArm = -0.6 * arc;
      p.rightArm = -0.6 * arc;
    }
    if (action === "yawn") {
      p.head = -0.22 * arc;
      p.leftArm = -2.3 * arc;
    }
  }
  if (state === "walking") {
    const wave = Math.sin(phase * 8);
    p.leftLeg = wave * 0.55;
    p.rightLeg = -wave * 0.55;
    p.leftArm = -wave * 0.4;
    p.rightArm = wave * 0.4;
    // 통통 튀는 걸음: 발이 닿을 때 살짝 눌린다
    p.bob = -Math.abs(Math.sin(phase * 8)) * 2.4;
    p.squash = 1 - 0.06 * Math.abs(Math.cos(phase * 8));
    p.head = Math.sin(phase * 8) * 0.05;
  }
  if (state === "working") {
    p.lean = area === "food" ? 0.15 : 0.05;
    p.leftArm = -0.7 + Math.sin(phase * 3) * 0.25;
    p.rightArm = area === "guard" ? 0.2 : -0.9 + Math.cos(phase * 3) * 0.35;
    if (area === "materials") {
      p.leftArm = -1.1;
      p.rightArm = -1.1;
    }
    if (area === "guard") {
      p.lean = Math.sin(phase * 0.8) * 0.04;
      p.leftArm = -0.3;
      p.rightArm = -0.6;
    }
  }
  if (state === "repairing") {
    p.lean = 0.18;
    p.rightArm = -1.2 + Math.sin(phase * 6) * 0.9;
    p.leftArm = -0.7;
  }
  if (state === "resting" || state === "injured") {
    p.sit = true;
    p.leftLeg = -1.25;
    p.rightLeg = -1.1;
    p.lean = state === "injured" ? 0.2 : 0.1;
    p.rightArm = state === "injured" ? -0.8 : 0;
    // 쉬는 사람은 꾸벅꾸벅
    if (state === "resting") p.head = 0.12 + Math.sin(phase * 0.9) * 0.08;
  }
  return p;
}
