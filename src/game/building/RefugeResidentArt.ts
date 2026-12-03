// 건물 안을 돌아다니는 주민(코드로 그린 2등신 캐릭터).
// 큰 머리·점 눈·볼터치, 역할별 작업복, 사람마다 개인 색(accent)과 소품 하나.
// 외모 값은 초상화와 같은 residentLook을 쓴다. 오른쪽(+x)을 보는 모습으로 그리고, 렌더러가 좌우를 뒤집는다.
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
/** 애니메이션이 움직이는 부분: 머리(갸웃·두리번), 눈(깜빡임) */
export interface FaceRig {
  head: Container;
  eyes: Graphics;
}
const ink = 0x1d292c;
const palettes = {
  farmer: { coat: 0x5f8a66, shade: 0x3a5e4c, trim: 0xcfe09a, pants: 0x46574f },
  engineer: { coat: 0xc8904f, shade: 0x8a5f3c, trim: 0xf6d796, pants: 0x46505a },
  scavenger: { coat: 0x6a909a, shade: 0x41646e, trim: 0xb6e0da, pants: 0x3f525a },
  guard: { coat: 0x7f8a6c, shade: 0x4f5a48, trim: 0xd8d6b8, pants: 0x444f4b },
};
const rect = (g: Graphics, c: number, x: number, y: number, w: number, h: number) =>
  g.rect(x, y, w, h).fill(c);
const darken = (c: number, k: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const lighten = (c: number, k: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) + (255 - ((c >> s) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
// 머리 중심과 반지름
const HX = 1,
  HY = -43,
  HR = 12.5;

/** look이 있으면 초상화와 같은 피부·머리색·머리 모양·개인 색·소품을 쓴다. */
export function dressRefugeResident(
  rig: Rig,
  role: ResidentPresentation["role"],
  seed: number,
  look?: ResidentLook,
  female = false,
): FaceRig {
  const { body, leftLeg, rightLeg, leftArm, rightArm } = rig;
  const { coat, shade, trim, pants } = palettes[role];
  const skin = look?.skin ?? [0xc89267, 0xad7657, 0xdaaa7a, 0x8e5f4e][seed % 4];
  const shine = lighten(skin, 0.3);
  const hair = look?.hair ?? [0x2b2a27, 0x614439, 0x3c322b, 0x6e7060][seed % 4];
  const accent = look?.accent ?? 0xe8a23c;
  const helmet = role === "guard" || role === "engineer";
  // 철모·안전모 위에는 두건·헤드폰을 못 쓰니 스카프로 바꾼다
  let gear = look?.accessory ?? "scarf";
  if (helmet && (gear === "bandana" || gear === "headphones")) gear = "scarf";
  // 개인 색이 소품에 안 드러나면 앞팔에 완장으로 단다
  const armband = gear === "goggles" || gear === "bandaid";

  function leg(limb: Container, x: number, far: boolean) {
    limb.position.set(x, -12);
    const g = new Graphics();
    g.roundRect(-3.6, -0.5, 7.2, 10, 2.5).fill(ink);
    g.roundRect(-2.7, 0, 5.4, 7.5, 2).fill(far ? darken(pants, 0.8) : pants);
    // 둥근 장화(앞코가 바라보는 쪽으로)
    g.roundRect(-3.6, 6.8, 8.6, 5.4, 2.6).fill(ink);
    g.roundRect(-2.8, 7.4, 7.2, 4, 2).fill(far ? 0x3a4440 : 0x55615a);
    limb.addChild(g);
    body.addChild(limb);
  }
  function arm(limb: Container, x: number, far: boolean) {
    limb.position.set(x, -28);
    const g = new Graphics();
    g.roundRect(-3.2, -1.5, 6.4, 10.5, 3).fill(ink);
    g.roundRect(-2.4, -0.8, 4.8, 9, 2.4).fill(far ? shade : coat);
    if (!far && armband) rect(g, accent, -2.4, 3, 4.8, 2.4);
    else rect(g, far ? darken(trim, 0.6) : trim, -2.4, 6.5, 4.8, 1.4);
    g.circle(0, 10.2, 2.9).fill(ink);
    g.circle(0, 10.2, 2.2).fill(far ? darken(skin, 0.85) : skin);
    limb.addChild(g);
    body.addChild(limb);
  }

  leg(rightLeg, 3.5, true);
  leg(leftLeg, -2.5, false);
  if (gear === "backpack") {
    const pack = new Graphics();
    pack.roundRect(-13.5, -30, 8.5, 15, 3.5).fill(ink);
    pack.roundRect(-12.7, -29.2, 7, 13.4, 3).fill(accent);
    rect(pack, darken(accent, 0.75), -12.7, -22, 7, 2);
    body.addChild(pack);
  }
  arm(rightArm, 6, true);

  // 몸통: 짧고 동그란 작업복
  const torso = new Graphics();
  torso.roundRect(-8.5, -32, 17, 21.5, 7).fill(ink);
  torso.roundRect(-7.5, -31, 15, 19.5, 6).fill(coat);
  torso.roundRect(2.5, -30, 4.5, 17.5, 3).fill(shade);
  rect(torso, 0x2a312b, -7.5, -16.5, 15, 2.2);
  rect(torso, 0xd2bd7d, -1.5, -16.7, 3, 2.4);
  if (role === "engineer") {
    rect(torso, trim, -5, -30, 1.8, 13.5);
    rect(torso, trim, 2.8, -30, 1.8, 13.5);
    rect(torso, darken(coat, 0.7), -2, -26, 4, 3);
  } else if (role === "guard") {
    torso.roundRect(-6, -28, 12, 10, 2).fill(0x3d4c45);
    rect(torso, 0xb7b38a, 2, -27, 2.4, 2.4);
  } else if (role === "farmer") {
    // 앞치마
    torso.roundRect(-5, -25, 10, 9.5, 2).fill(trim);
    rect(torso, darken(trim, 0.8), -3, -22, 6, 1.2);
  } else {
    // 수색 멜빵 가방끈
    torso.moveTo(-6, -30).lineTo(5, -17).stroke({ color: 0x5b4a33, width: 2.2 });
  }
  if (gear === "backpack")
    torso.moveTo(-4.5, -31).lineTo(-3.5, -17).stroke({ color: darken(accent, 0.7), width: 2 });
  body.addChild(torso);
  if (gear === "scarf") {
    const scarf = new Graphics();
    scarf.roundRect(-7.5, -33.5, 16, 4.6, 2.3).fill(accent);
    scarf.roundRect(-9, -31, 4, 7.5, 1.8).fill(darken(accent, 0.85));
    body.addChild(scarf);
  }
  arm(leftArm, -6.5, false);

  // 머리: 머리 밑동을 축으로 갸웃·두리번거린다
  const head = new Container();
  head.pivot.set(HX, -32);
  head.position.set(HX, -32);
  const back = new Graphics();
  if (look?.style === "long" || (!look && female)) back.roundRect(-12, -50, 15, 24, 6).fill(hair);
  if (look?.style === "bob") back.roundRect(-12, -50, 16, 16, 6).fill(hair);
  if (look?.style === "ponytail") {
    back.roundRect(-16, -50, 7, 13, 3.5).fill(hair);
    back.circle(-10, -49, 2.4).fill(accent);
  }
  head.addChild(back);
  const face = new Graphics();
  face.circle(HX, HY, HR + 1.1).fill(ink);
  // 머리카락 덩어리 → 얼굴(옆을 보는 3/4 얼굴이라 얼굴이 앞쪽으로 치우친다)
  face.circle(HX, HY - 0.6, HR).fill(hair);
  face.ellipse(HX + 2.6, HY + 2.8, 10.2, 8.8).fill(skin);
  face.ellipse(HX + 6, HY + 0.5, 3.2, 2.4).fill({ color: shine, alpha: 0.55 });
  // 앞머리
  const style = look?.style ?? (female ? "long" : "short");
  if (style === "short") face.poly([HX - 2, HY - 7, HX + 3, HY - 3.5, HX + 4, HY - 7, HX + 8, HY - 3, HX + 9, HY - 8, HX + 4, HY - 11]).fill(hair);
  if (style === "swept") face.poly([HX - 4, HY - 9, HX + 11, HY - 7, HX + 12, HY - 2, HX + 5, HY - 5, HX - 2, HY - 4]).fill(hair);
  if (style === "crop") face.ellipse(HX + 1, HY - 8.5, 9.5, 3.2).fill(hair);
  if (style === "long" || style === "bob" || style === "ponytail") {
    face.poly([HX - 3, HY - 10, HX + 12, HY - 6, HX + 10, HY - 1, HX + 6, HY - 5, HX + 2, HY - 2, HX - 1, HY - 5]).fill(hair);
    face.roundRect(HX - 9, HY - 4, 4, 11, 2).fill(hair);
  }
  // 볼터치·입
  face.ellipse(HX - 0.5, HY + 5.5, 2.4, 1.4).fill({ color: 0xf08a8a, alpha: 0.45 });
  face.ellipse(HX + 9.5, HY + 5.5, 2.2, 1.4).fill({ color: 0xf08a8a, alpha: 0.45 });
  face.moveTo(HX + 3.4, HY + 7).quadraticCurveTo(HX + 5, HY + 8.6, HX + 6.6, HY + 7)
    .stroke({ color: 0x6b3b31, width: 1.2, cap: "round" });
  head.addChild(face);
  // 눈(깜빡일 때 세로로 접힌다)
  const eyes = new Graphics();
  eyes.position.set(HX + 4.6, HY + 1.6);
  for (const x of [-3.6, 3.6]) {
    eyes.ellipse(x, 0, 1.6, 2.1).fill(0x1f2422);
    eyes.circle(x + 0.6, -0.8, 0.6).fill(0xffffff);
  }
  head.addChild(eyes);

  const top = new Graphics();
  if (role === "guard") {
    top.roundRect(HX - 13.5, HY - 15, 28, 12, 6).fill(ink);
    top.roundRect(HX - 12.7, HY - 14.3, 26.4, 10.6, 5.3).fill(0x5d6d55);
    top.roundRect(HX - 14.5, HY - 5.5, 30, 3.2, 1.6).fill(0x46543f);
  } else if (role === "engineer") {
    top.roundRect(HX - 12.5, HY - 16, 26, 12, 6).fill(ink);
    top.roundRect(HX - 11.7, HY - 15.3, 24.4, 10.6, 5.3).fill(0xe6b04e);
    rect(top, 0xf6d27e, HX - 1.5, HY - 15.3, 3, 10.6);
    top.roundRect(HX - 12, HY - 6, 28, 2.8, 1.4).fill(0xc9923c);
  }
  if (gear === "bandana") {
    top.poly([HX - 12, HY - 7, HX + 13, HY - 8, HX + 13, HY - 4.5, HX - 12, HY - 3.5]).fill(accent);
    top.poly([HX - 12, HY - 6, HX - 17, HY - 9, HX - 16, HY - 3]).fill(darken(accent, 0.85));
  }
  if (gear === "goggles") {
    const y = helmet ? HY - 6 : HY - 7.5;
    rect(top, 0x2f3431, HX - 11, y - 1, 24, 2.4);
    for (const x of [HX + 2, HX + 9]) {
      top.circle(x, y, 3.2).fill(0x2f3431);
      top.circle(x, y, 2.3).fill(0x8fd3e0);
      top.circle(x - 0.8, y - 0.8, 0.7).fill(0xffffff);
    }
  }
  if (gear === "headphones") {
    top.arc(HX, HY, HR + 1.6, Math.PI * 1.1, Math.PI * 1.9).stroke({ color: 0x2f3431, width: 2.4 });
    top.circle(HX - 4, HY + 0.5, 3.9).fill(0x2f3431);
    top.circle(HX - 4, HY + 0.5, 2.9).fill(accent);
  }
  if (gear === "flower") {
    const fx = helmet ? HX - 8 : HX - 6,
      fy = helmet ? HY - 9 : HY - 8;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      top.circle(fx + Math.cos(a) * 2.2, fy + Math.sin(a) * 2.2, 1.8).fill(accent);
    }
    top.circle(fx, fy, 1.3).fill(0xffe48a);
  }
  if (gear === "bandaid") {
    top.roundRect(HX + 8.5, HY + 2, 5, 2.4, 1).fill(0xe9cfa0);
    rect(top, 0xc9a874, HX + 10.4, HY + 2.2, 1.2, 2);
  }
  head.addChild(top);
  body.addChild(head);
  return { head, eyes };
}
