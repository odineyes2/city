import { Container, Graphics } from "pixi.js";
import type { ResidentPresentation } from "../presentation/GamePresentation";
import type { ResidentLook } from "./residentLook";

interface Rig {
  body: Container;
  leftLeg: Container;
  rightLeg: Container;
  leftArm: Container;
  rightArm: Container;
}
const ink = 0x1d292c;
const palettes = {
  farmer: { coat: 0x557861, shade: 0x304e47, trim: 0xbfd28d, pants: 0x40504b },
  engineer: { coat: 0xb8834c, shade: 0x725340, trim: 0xf1ca87, pants: 0x424b4d },
  scavenger: { coat: 0x64828a, shade: 0x385663, trim: 0xaad2cd, pants: 0x3c5056 },
  guard: { coat: 0x777e68, shade: 0x444e45, trim: 0xceccb0, pants: 0x414d4b },
};
const poly = (g: Graphics, c: number, ...xy: number[]) => g.poly(xy).fill(c);
const rect = (g: Graphics, c: number, x: number, y: number, w: number, h: number) =>
  g.rect(x, y, w, h).fill(c);
const line = (g: Graphics, c: number, w: number, ...xy: number[]) => {
  g.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1]);
  g.stroke({ color: c, width: w, cap: "round", join: "round" });
};

/** 밝게 섞은 색(피부 하이라이트) */
const lighten = (c: number, k: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) + (255 - ((c >> s) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** look이 있으면 초상화와 같은 피부·머리색·머리 모양을 쓴다. */
export function dressRefugeResident(
  rig: Rig,
  role: ResidentPresentation["role"],
  seed: number,
  look?: ResidentLook,
  female = false,
) {
  const { body, leftLeg, rightLeg, leftArm, rightArm } = rig;
  const { coat, shade, trim, pants } = palettes[role];
  const skin = look?.skin ?? [0xc89267, 0xad7657, 0xdaaa7a, 0x8e5f4e][seed % 4];
  const shine = look ? lighten(look.skin, 0.25) : [0xe8b68a, 0xd7986d, 0xf0c69c, 0xb27d5e][seed % 4];
  const hair = look?.hair ?? [0x2b2a27, 0x614439, 0x3c322b, 0x6e7060][seed % 4];

  function boot(limb: Container, x: number, far: boolean) {
    limb.position.set(x, -20);
    const g = new Graphics();
    poly(g, ink, -4, 0, 5, 0, 4, 12, 3, 15, 7, 17, 7, 20, -4, 20, -4, 15, -3, 9);
    poly(g, far ? shade : pants, -2, 1, 4, 1, 3, 10, 2, 14, -3, 14, -2, 8);
    rect(g, far ? 0x566560 : 0x879489, -2, 9, 5, 2);
    poly(g, 0x3d4945, -3, 14, 2, 14, 3, 16, 6, 17, 6, 18, -3, 18);
    rect(g, 0x111b20, -3, 19, 10, 1);
    limb.addChild(g);
    body.addChild(limb);
  }
  function sleeve(limb: Container, x: number, y: number, far: boolean) {
    limb.position.set(x, y);
    const g = new Graphics();
    poly(g, ink, -4, -2, 3, -2, 4, 5, 3, 11, 3, 15, 0, 17, -3, 15, -3, 9, -4, 5);
    poly(g, far ? shade : coat, -3, -1, 2, -1, 3, 5, 2, 10, -2, 10, -3, 5);
    rect(g, far ? 0x54675a : trim, -2, 8, 4, 2);
    poly(g, far ? 0x8b7763 : shine, -2, 12, 2, 12, 2, 15, 0, 16, -2, 15);
    limb.addChild(g);
    body.addChild(limb);
  }
  boot(rightLeg, 4, true);
  boot(leftLeg, -3, false);
  sleeve(rightArm, 6, -37, true);
  const torso = new Graphics();
  if (role === "scavenger" || role === "farmer") {
    poly(torso, ink, -7, -39, -14, -34, -13, -22, -7, -20, -5, -33);
    poly(torso, role === "farmer" ? 0x7a805c : 0xa07d52,
      -8, -37, -12, -33, -12, -25, -8, -24);
    rect(torso, 0x9d9d79, -14, -30, 2, 6);
  }
  poly(torso, ink, -6, -42, 3, -41, 8, -35, 8, -24, 9, -17, -9, -17, -8, -26, -10, -35);
  poly(torso, coat, -6, -40, 3, -39, 6, -34, 6, -24, 7, -18, -8, -18, -6, -26, -8, -35);
  poly(torso, shade, 4, -37, 7, -34, 6, -24, 7, -18, 1, -18, 2, -27);
  line(torso, trim, 1.6, -5, -36, -2, -33, -1, -27);
  rect(torso, shade, -5, -30, 4, 5);
  rect(torso, 0x272e28, -7, -23, 14, 2.4);
  rect(torso, 0xb9a775, -2, -23, 3, 1.7);
  if (role === "engineer") {
    rect(torso, trim, -5, -34, 2, 9);
    rect(torso, trim, 3, -34, 2, 9);
  } else if (role === "guard") {
    rect(torso, 0x354545, -5, -30, 10, 5);
    rect(torso, 0x9d9d74, 3, -31, 2, 3);
  }
  body.addChild(torso);
  sleeve(leftArm, -7, -37, false);

  // 뒷머리(머리 뒤에 먼저 그림): 긴 머리·단발·묶은 머리
  if (look) {
    const back = new Graphics();
    if (look.style === "long") back.roundRect(-7, -52, 12, 19, 4).fill(hair);
    if (look.style === "bob") back.roundRect(-7, -52, 12, 12, 4).fill(hair);
    if (look.style === "ponytail") back.roundRect(-11, -50, 5, 12, 2).fill(hair);
    body.addChild(back);
  }
  const head = new Graphics();
  poly(head, ink, -5, -52, -1, -55, 4, -54, 7, -50, 7, -47, 9, -44, 7, -43, 6, -39, 0, -38, -4, -41, -7, -45);
  poly(head, skin, -4, -50, 2, -53, 5, -50, 6, -47, 8, -44, 6, -44, 5, -40, 0, -39, -3, -42);
  poly(head, shine, 2, -50, 5, -49, 5, -46, 7, -44, 4, -43, 1, -44);
  poly(head, hair, -5, -51, -1, -54, 4, -53, 6, -49, 2, -50, 0, -48, -2, -49, -3, -45, -5, -46);
  rect(head, 0x222b2a, 3, -47, 2, 1);
  rect(head, 0x725249, 4, -42, 2, 1);
  if (female) rect(head, hair, -6, -48, 2, 8);
  if (role === "engineer" || role === "guard") {
    const cap = role === "engineer" ? 0xd69b56 : 0x778777;
    head.roundRect(-6.5, -55, 13, 7, 3).fill(cap).stroke({ color: ink, width: 1 });
    rect(head, cap, -7, -50, 17, 2);
    rect(head, trim, -4, -53.5, 7, 1.3);
  } else {
    poly(head, role === "farmer" ? 0x8a9063 : 0x506b77,
      -6, -50, -5, -54, 1, -55, 5, -53, 7, -50, 9, -49, 5, -48, 1, -50);
    rect(head, trim, -4, -52, 3, 1.2);
  }
  body.addChild(head);
}
