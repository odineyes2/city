// 주민 머리 위 상태 말풍선: 다침 > 목마름 > 배고픔 > 졸림 > 기분 좋음.
// 문제(다침·목마름·배고픔·쉬는 중)는 계속 보이고, 기분 좋음(♪)은 가끔만 띄워 화면이 붐비지 않게 한다.
import type { Graphics } from "pixi.js";
import type { ResidentPresentation } from "../presentation/GamePresentation";

export type BubbleKind = "hurt" | "thirst" | "hunger" | "sleep" | "happy" | null;
/** 허기·갈증이 이보다 크면 말풍선(위험선 60 전에 미리 알린다) */
export const NEED_BUBBLE = 40;

export function residentBubble(
  p: Pick<ResidentPresentation, "state" | "thirst" | "hunger" | "morale">,
  phase: number,
  seed: number,
): BubbleKind {
  if (p.state === "injured") return "hurt";
  if (p.thirst > NEED_BUBBLE) return "thirst";
  if (p.hunger > NEED_BUBBLE) return "hunger";
  if (p.state === "resting") return "sleep";
  // 12초 중 3초만
  if (p.morale >= 70 && (phase + (seed % 11) * 1.1) % 12 < 3) return "happy";
  return null;
}

const ink = 0x1d292c;
export function drawBubble(g: Graphics, kind: BubbleKind) {
  g.clear();
  if (!kind) return;
  if (kind === "sleep") {
    // 말풍선 없이 Z 두 개
    for (const [x, y, s] of [
      [-2, 0, 4],
      [3, -6, 3],
    ] as const)
      g.moveTo(x, y).lineTo(x + s, y).lineTo(x, y + s).lineTo(x + s, y + s)
        .stroke({ color: 0xe6e2c8, width: 1.4, join: "round" });
    return;
  }
  g.roundRect(-8, -8, 16, 14, 6).fill(0xf6f1de).stroke({ color: ink, width: 1.2 });
  g.poly([-4, 5.5, 1, 5.5, -5, 10]).fill(0xf6f1de);
  g.moveTo(-4, 6).lineTo(-5, 10).lineTo(1, 6).stroke({ color: ink, width: 1.2, join: "round" });
  if (kind === "thirst")
    g.moveTo(0, -5.5).quadraticCurveTo(5, 0.5, 0, 3.5).quadraticCurveTo(-5, 0.5, 0, -5.5).fill(0x4aa3d8);
  if (kind === "hunger") {
    g.roundRect(-5.5, -3.5, 11, 6.5, 3).fill(0xd49a52);
    g.moveTo(-2.5, -2.5).lineTo(-1.5, 1.5).moveTo(1, -2.5).lineTo(2, 1.5)
      .stroke({ color: 0x9c6a32, width: 0.9 });
  }
  if (kind === "hurt") {
    g.rect(-1.4, -5, 2.8, 8.5).fill(0xd2483c);
    g.rect(-4.6, -2.2, 9.2, 2.8).fill(0xd2483c);
  }
  if (kind === "happy") {
    g.circle(-1.8, 1.8, 2.2).fill(0xe0604f);
    g.moveTo(0.2, 1.8).lineTo(0.2, -5).lineTo(3.6, -3.6).stroke({ color: 0xe0604f, width: 1.4 });
  }
}
