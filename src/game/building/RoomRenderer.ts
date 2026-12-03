import { Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import type { RoomLayout } from "./BuildingLayout";
import type { RoomPresentation } from "../presentation/GamePresentation";
import { formatDuration } from "../../jobs";
export const rect = (
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  c: number,
  a = 1,
) => g.rect(x, y, w, h).fill({ color: c, alpha: a });
export function label(
  text: string,
  x: number,
  y: number,
  size = 12,
  color = 0xc5c9b0,
) {
  const t = new Text({
    text,
    style: {
      fontFamily: '"Noto Sans KR",sans-serif',
      fontSize: size,
      fill: color,
    },
  });
  t.position.set(x, y);
  return t;
}
/** 칸마다 같은 모양이 나오도록 id로 정하는 의사 난수 */
function seeded(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
/** 울퉁불퉁한 돌 하나(위쪽 면은 밝게) */
function rock(
  g: Graphics,
  cx: number,
  cy: number,
  r: number,
  color: number,
  rnd: () => number,
) {
  const n = 6 + Math.floor(rnd() * 3),
    pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5,
      k = r * (0.7 + rnd() * 0.35);
    pts.push(cx + Math.cos(a) * k * 1.25, cy + Math.sin(a) * k * 0.8);
  }
  g.poly(pts).fill(color).stroke({ color: 0x1b221d, width: 1.5, alpha: 0.7 });
  g.poly([
    cx - r * 0.75, cy - r * 0.25,
    cx - r * 0.2, cy - r * 0.72,
    cx + r * 0.55, cy - r * 0.5,
    cx + r * 0.1, cy - r * 0.2,
  ]).fill({ color: 0xc9c7aa, alpha: 0.16 });
}
/** 잔해 더미: 칸 바닥부터 천장 가까이 쌓인 돌무더기, 부러진 들보와 철근 */
function rubble(g: Graphics, id: string) {
  const rnd = seeded(id),
    stones = [0x6e7162, 0x5d6556, 0x7b7c69, 0x545b4c, 0x676a58];
  rect(g, 48, 32, 240, 88, 0x232b26);
  // 무너진 천장 틈과 먼지
  g.poly([120, 32, 150, 32, 141, 45, 128, 40]).fill(0x141b17);
  g.poly([210, 32, 232, 32, 224, 41]).fill(0x141b17);
  // 뒤쪽 큰 더미
  const peak = 48 + rnd() * 10,
    px = 140 + rnd() * 50;
  g.poly([
    48, 120, 52, 92, 80, 78, 104, 66, px - 20, peak + 6, px, peak,
    px + 26, peak + 8, 232, 66, 262, 80, 288, 96, 288, 120,
  ]).fill(0x4d5246);
  // 부러진 들보·철근
  g.moveTo(66, 62).lineTo(162, 112).stroke({ color: 0x8a7a5a, width: 9 });
  g.moveTo(66, 62).lineTo(162, 112).stroke({ color: 0x5f533c, width: 2 });
  g.moveTo(244, 50).lineTo(196, 108).stroke({ color: 0x7d7055, width: 7 });
  for (let i = 0; i < 4; i++) {
    const x = 150 + rnd() * 110,
      y = 60 + rnd() * 25;
    g.moveTo(x, y)
      .lineTo(x + 8 + rnd() * 14, y - 14 - rnd() * 10)
      .stroke({ color: 0x9a8f78, width: 1.5 });
  }
  // 돌덩이: 뒤(작고 높은 곳)부터 앞(크고 낮은 곳)으로
  for (let i = 0; i < 22; i++) {
    const t = i / 22,
      x = 56 + rnd() * 228,
      ridge = 120 - (120 - peak) * Math.max(0, 1 - Math.abs(x - px) / 150),
      y = ridge + 6 + t * (114 - ridge - 6) * rnd(),
      r = 7 + t * 10 + rnd() * 6;
    rock(g, x, Math.min(112, y), r, stones[Math.floor(rnd() * stones.length)], rnd);
  }
  // 바닥 자갈
  for (let i = 0; i < 26; i++)
    g.circle(52 + rnd() * 234, 115 + rnd() * 4, 1 + rnd() * 2).fill(0x7a7b68);
  // 치울 수 있다는 표시: 경고 테이프
  for (let x = 58; x < 120; x += 12)
    g.poly([x, 41, x + 6, 41, x + 12, 47, x + 6, 47]).fill(0xc7a94f);
  g.rect(58, 41, 66, 6).stroke({ color: 0x2a2a1e, width: 1 });
}
/** 암반: 아직 파지 않은 단단한 바위층(쉘터 지하) */
function bedrock(g: Graphics, id: string) {
  const rnd = seeded(id);
  rect(g, 0, 0, 300, 136, 0x2c2f29);
  // 지층 띠
  for (let i = 0; i < 5; i++) {
    const y = 10 + i * 26 + rnd() * 6;
    const pts = [0, y];
    for (let x = 0; x <= 300; x += 30) pts.push(x, y + Math.sin(x / 40 + i) * 4 + rnd() * 3);
    pts.push(300, y + 16, 0, y + 16);
    g.poly(pts).fill({ color: i % 2 ? 0x363a31 : 0x30342c, alpha: 0.9 });
  }
  // 박힌 바위와 갈라진 금
  for (let i = 0; i < 16; i++)
    rock(g, 10 + rnd() * 280, 12 + rnd() * 112, 6 + rnd() * 12, i % 2 ? 0x434838 : 0x3b4034, rnd);
  for (let i = 0; i < 5; i++) {
    let x = 20 + rnd() * 260,
      y = 6 + rnd() * 30;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += -12 + rnd() * 24;
      y += 10 + rnd() * 16;
      g.lineTo(x, y);
    }
    g.stroke({ color: 0x161a15, width: 1.5, alpha: 0.8 });
  }
}
const colors = {
  entry: 0x39463b,
  security: 0x344347,
  stores: 0x484a39,
  housing: 0x4c4840,
  infirmary: 0x444f49,
  hydro: 0x324a3f,
  workshop: 0x49483b,
  pump: 0x334a4d,
  generator: 0x4c493c,
  repair: 0x343a33,
  tavern: 0x4a3a2c,
  chemlab: 0x3a4640,
  empty: 0x2a3630,
  locked: 0x1e2622,
};
export class RoomRenderer {
  readonly container = new Container();
  readonly art = new Container();
  readonly lamp = new Graphics();
  readonly activity = new Graphics();
  readonly highlight = new Graphics();
  private repairCover = new Graphics();
  /** 운영 중 사건 표시(고장 연기·경고, 침수 물, 봉쇄 판자, 임시 수리 테이프) */
  private trouble = new Graphics();
  /** 시설 단계 표시(2·3단계: 오른쪽 위 금빛 갈매기표, 보강 철판) */
  private upgrade = new Graphics();
  private paintedArt?: Sprite;
  private fallbackArt?: Graphics;
  private title: Text;
  /** 공사 진행 바와 "8% · 남은 3분" 글자(칸 이름 아래) */
  private jobBar = new Graphics();
  private jobText: Text;
  private jobColor = 0xe3d39a;
  private data: RoomPresentation;
  private phase = 0;
  private troublePhase = 0;
  constructor(
    readonly layout: RoomLayout,
    data: RoomPresentation,
    onSelect: (id: string) => void,
    private texture?: Texture,
  ) {
    this.data = data;
    this.container.position.set(layout.x, layout.y);
    this.container.addChild(this.art);
    this.art.scale.x = layout.width / 300;
    const g = new Graphics();
    this.art.addChild(g);
    rect(g, 0, 0, 300, 136, colors[layout.kind]);
    // 쉘터의 아직 파지 않은 층은 벽·바닥 없이 통째로 암반이다.
    const solid = layout.kind === "locked" && layout.id.startsWith("b0:");
    if (solid) bedrock(g, layout.id);
    else {
    for (let y = 15; y < 120; y += 18) {
      g.moveTo(0, y)
        .lineTo(300, y)
        .stroke({ color: 0x111b18, width: 1, alpha: 0.26 });
      for (let x = y % 36 ? 0 : 25; x < 300; x += 50)
        g.moveTo(x, y)
          .lineTo(x, y + 18)
          .stroke({ color: 0x101912, width: 1, alpha: 0.2 });
    }
    rect(g, 0, 120, 300, 16, 0x606451);
    for (let x = 0; x < 300; x += 25)
      g.moveTo(x, 120)
        .lineTo(x - 15, 136)
        .stroke({ color: 0x2b392e, width: 1 });
    // Back-wall utility runs, door lintels and fluorescent housings.
    g.moveTo(0, 25)
      .lineTo(280, 25)
      .lineTo(280, 100)
      .stroke({ color: 0x75816b, width: 3 });
    g.moveTo(0, 29).lineTo(278, 29).stroke({ color: 0x202c24, width: 2 });
    rect(g, 12, 54, 32, 66, 0x1e2b26);
    rect(g, 14, 57, 27, 60, 0x596457);
    rect(g, 17, 60, 20, 17, 0x233b35);
    rect(g, 35, 89, 3, 6, 0xa4a58b);
    rect(g, 105, 9, 90, 7, 0x14251e);
    rect(g, 109, 11, 82, 3, 0xb6c7a0);
    }
    const k = layout.kind;
    if (solid) {
      // 암반은 위에서 이미 그렸다
    } else if (k === "empty") {
      // 개척 가능 공간: 무너진 돌무더기가 막고 있다(인원을 배정해 치우고 개발)
      rubble(g, layout.id);
    } else if (k === "locked") {
      // 아직 없는 층: 콘크리트 판으로 막힌 공간
      rect(g, 48, 34, 240, 84, 0x2b332e);
      for (let x = 56; x < 286; x += 30)
        g.moveTo(x, 36)
          .lineTo(x + 20, 116)
          .stroke({ color: 0x3d4740, width: 6 });
      rect(g, 150, 62, 36, 30, 0x4b544b);
      g.circle(168, 62, 11).stroke({ color: 0x4b544b, width: 5 });
    } else if (k === "chemlab") {
      // 화학 창고: 드럼통, 증류기(솥과 꼬인 관), 플라스크 선반
      for (let i = 0; i < 3; i++) {
        const x = 58 + i * 26;
        g.roundRect(x, 84, 22, 36, 3).fill(i === 1 ? 0x6a7a4a : 0x5a6a6e);
        rect(g, x, 92, 22, 2, 0x2a3230);
        rect(g, x, 110, 22, 2, 0x2a3230);
      }
      g.roundRect(150, 70, 44, 50, 10).fill(0x8a7a5a);
      rect(g, 166, 50, 12, 22, 0x9a8a68);
      g.moveTo(178, 56).lineTo(214, 56).lineTo(214, 96).stroke({ color: 0xb59a6a, width: 3 });
      for (let i = 0; i < 4; i++)
        g.ellipse(214, 66 + i * 8, 8, 3).stroke({ color: 0xb59a6a, width: 2 });
      rect(g, 206, 100, 16, 20, 0x4a5a58);
      rect(g, 232, 46, 50, 4, 0x6e5638);
      rect(g, 232, 72, 50, 4, 0x6e5638);
      for (let i = 0; i < 4; i++) {
        g.poly([238 + i * 11, 46, 244 + i * 11, 46, 246 + i * 11, 34, 236 + i * 11, 34]).fill(0x9ac0b0);
        g.poly([238 + i * 11, 72, 244 + i * 11, 72, 246 + i * 11, 60, 236 + i * 11, 60]).fill(0xc0b07a);
      }
    } else if (k === "tavern") {
      // 술집: 술병 선반, 바 카운터와 의자, 벽의 의뢰 게시판
      rect(g, 60, 40, 120, 6, 0x6e5638);
      rect(g, 60, 62, 120, 6, 0x6e5638);
      for (let i = 0; i < 9; i++) {
        const x = 66 + i * 12;
        rect(g, x, 26 + (i % 3), 6, 14 - (i % 3), [0x6b8a5a, 0x8a5a3a, 0xb59a5a][i % 3]);
        rect(g, x + 3, 48 + (i % 2), 6, 14 - (i % 2), [0x5a7a8a, 0x8a6a3a][i % 2]);
      }
      rect(g, 54, 90, 150, 12, 0x7a5a38);
      rect(g, 58, 102, 142, 18, 0x4e3a26);
      for (let i = 0; i < 4; i++) {
        const x = 70 + i * 36;
        rect(g, x, 108, 14, 4, 0x8a6a44);
        rect(g, x + 6, 112, 3, 8, 0x3a2c1e);
      }
      // 의뢰 게시판(종이 몇 장)
      rect(g, 218, 34, 62, 46, 0x5a4630);
      rect(g, 222, 38, 18, 14, 0xd8cfae);
      rect(g, 244, 40, 16, 18, 0xcfc5a0);
      rect(g, 262, 37, 14, 12, 0xd8cfae);
      rect(g, 226, 58, 22, 16, 0xcfc5a0);
      rect(g, 252, 62, 20, 14, 0xd8cfae);
      g.circle(231, 39, 1.5).fill(0xa04a3a);
      g.circle(252, 41, 1.5).fill(0xa04a3a);
      g.circle(262, 63, 1.5).fill(0xa04a3a);
    } else if (k === "hydro") {
      for (let row = 0; row < 2; row++) {
        const y = 74 + row * 34;
        rect(g, 61, y, 225, 8, 0x9dada1);
        rect(g, 65, y + 8, 4, 17, 0x536c5a);
        rect(g, 275, y + 8, 4, 17, 0x536c5a);
        for (let j = 0; j < 9; j++) {
          const x = 74 + j * 24;
          rect(g, x, y - 6, 16, 6, 0x354335);
          g.moveTo(x + 8, y - 7)
            .lineTo(x + 8, y - 21)
            .stroke({ color: 0x71966b, width: 2 });
          g.ellipse(x + 4, y - 16, 6, 3).fill(0x89a66b);
          g.ellipse(x + 12, y - 21, 6, 3).fill(0x627e4d);
        }
      }
      rect(g, 54, 37, 232, 4, 0xd1d1a2);
      g.moveTo(53, 41)
        .lineTo(53, 112)
        .lineTo(288, 112)
        .stroke({ color: 0x7eaaa4, width: 3 });
    } else if (k === "workshop") {
      rect(g, 75, 44, 160, 38, 0x2d352f);
      for (let i = 0; i < 8; i++) {
        const x = 85 + i * 18;
        g.moveTo(x, 51)
          .lineTo(x + 3, 70)
          .stroke({ color: 0xb6b7a4, width: 3 });
        g.circle(x, 50, 3).stroke({ color: 0xb6b7a4, width: 2 });
      }
      rect(g, 58, 91, 212, 9, 0x948168);
      rect(g, 65, 100, 6, 20, 0x303d33);
      rect(g, 256, 100, 6, 20, 0x303d33);
      rect(g, 185, 78, 31, 13, 0x5f6f66);
      rect(g, 192, 73, 7, 17, 0xa3a598);
      rect(g, 85, 82, 20, 8, 0xb09b66);
      rect(g, 230, 103, 31, 17, 0x8c7959);
      rect(g, 235, 106, 20, 3, 0x5c5740);
    } else if (k === "generator") {
      for (let i = 0; i < 2; i++) {
        const x = 65 + i * 108;
        rect(g, x, 78, 94, 42, 0x333d35);
        g.roundRect(x + 7, 65, 73, 47, 10).fill(0x7a816b);
        g.circle(x + 46, 88, 19).fill(0x29382e);
        g.circle(x + 46, 88, 12).stroke({ color: 0xa6aa8a, width: 4 });
        for (let j = 0; j < 5; j++)
          rect(g, x + 13 + j * 12, 68, 3, 15, 0x4c5c4e);
        rect(g, x + 6, 108, 81, 8, 0x96977b);
      }
      g.moveTo(275, 30)
        .lineTo(275, 111)
        .lineTo(164, 111)
        .stroke({ color: 0xc0a66c, width: 4 });
      rect(g, 245, 43, 30, 29, 0x242f29);
      for (let i = 0; i < 3; i++)
        rect(g, 251 + i * 7, 50, 4, 6, i ? 0x748571 : 0xc8c68d);
    } else if (k === "pump") {
      for (let i = 0; i < 3; i++) {
        const x = 68 + i * 61;
        g.roundRect(x, 44, 39, 73, 13).fill(0x7e9590);
        g.ellipse(x + 19, 52, 14, 6).fill(0xadc1b2);
        rect(g, x + 8, 73, 23, 27, 0x416760);
        rect(g, x + 10, 88, 19, 10, 0x659488);
        g.moveTo(x + 18, 113)
          .lineTo(x + 18, 123)
          .stroke({ color: 0xb2bca4, width: 4 });
      }
      g.moveTo(55, 38)
        .lineTo(278, 38)
        .lineTo(278, 112)
        .lineTo(58, 112)
        .stroke({ color: 0x92a7a1, width: 5 });
      g.circle(273, 83, 9).fill(0x273d35).stroke({ color: 0xc4c6a4, width: 2 });
      g.moveTo(273, 83).lineTo(278, 78).stroke({ color: 0xb9c49e, width: 2 });
    } else if (k === "housing" || k === "infirmary") {
      for (let i = 0; i < (k === "housing" ? 3 : 2); i++) {
        const x = 57 + i * 78;
        rect(g, x, 85, 65, 6, 0x9b9780);
        rect(g, x, 116, 65, 4, 0x938e79);
        rect(g, x + 2, 74, 4, 47, 0x505d4e);
        rect(g, x + 60, 74, 4, 47, 0x505d4e);
        rect(g, x + 6, 77, 53, 8, 0xb5b09b);
        rect(g, x + 6, 105, 53, 11, k === "housing" ? 0x798a6c : 0xb0bdac);
        rect(g, x + 7, 106, 12, 6, 0xc9ccb7);
        rect(g, x + 7, 77, 13, 6, 0xc4c5aa);
        if (k === "housing") rect(g, x + 22, 78, 34, 6, 0x878875);
      }
      rect(g, 254, 60, 32, 60, 0x6b7767);
      rect(g, 269, 63, 1, 54, 0x394b3d);
      for (let i = 0; i < 3; i++) rect(g, 259, 68 + i * 15, 4, 2, 0xb2b697);
      if (k === "infirmary") {
        rect(g, 139, 40, 23, 7, 0xb29b85);
        rect(g, 147, 32, 7, 23, 0xb29b85);
      }
    } else if (k === "security") {
      rect(g, 68, 90, 130, 8, 0x8a8a70);
      rect(g, 75, 98, 5, 22, 0x425145);
      rect(g, 185, 98, 5, 22, 0x425145);
      for (let i = 0; i < 2; i++) {
        rect(g, 85 + i * 52, 59, 44, 29, 0x172b25);
        rect(g, 89 + i * 52, 63, 36, 20, 0x5f7f6c);
        g.moveTo(92 + i * 52, 77)
          .lineTo(103 + i * 52, 68)
          .lineTo(119 + i * 52, 75)
          .stroke({ color: 0xa2b88f, width: 1 });
      }
      rect(g, 220, 50, 53, 70, 0x38473b);
      for (let i = 0; i < 3; i++) {
        g.moveTo(230 + i * 15, 59)
          .lineTo(233 + i * 15, 104)
          .stroke({ color: 0xa0a48b, width: 4 });
      }
      rect(g, 57, 30, 8, 15, 0xbdaf7a);
    } else if (k === "stores") {
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < 4; i++) {
          const x = 67 + i * 53,
            y = 59 + row * 32;
          rect(g, x, y, 45, 28, 0x8e7c59);
          rect(g, x + 2, y + 2, 41, 2, 0xb09b73);
          g.moveTo(x, y)
            .lineTo(x + 45, y + 28)
            .stroke({ color: 0x5d5e43, width: 2 });
        }
      for (let x = 60; x < 290; x += 110) rect(g, x, 47, 4, 73, 0x8c9b86);
      rect(g, 56, 88, 230, 3, 0x9caa91);
    } else if (k === "repair") {
      g.moveTo(100, 5)
        .lineTo(130, 30)
        .lineTo(120, 49)
        .lineTo(155, 70)
        .lineTo(134, 91)
        .stroke({ color: 0x131f19, width: 5 });
      for (let i = 0; i < 17; i++) {
        const x = 58 + ((i * 43) % 220),
          y = 101 + ((i * 7) % 19);
        g.poly([x, y, x + 17, y - 8, x + 31, y + 7, x + 8, y + 10]).fill(
          i % 2 ? 0x727462 : 0x5d6758,
        );
      }
      rect(g, 72, 39, 4, 72, 0x988d6b);
      rect(g, 247, 39, 4, 72, 0x988d6b);
      rect(g, 69, 56, 186, 5, 0x9f9170);
      g.moveTo(73, 112).lineTo(249, 59).stroke({ color: 0x9a8b65, width: 2 });
      rect(g, 164, 58, 15, 10, 0xc4ad6c);
    } else {
      rect(g, 90, 35, 92, 85, 0x202c25);
      rect(g, 97, 43, 78, 77, 0x5f6b58);
      rect(g, 105, 55, 63, 10, 0x9cae8e);
      rect(g, 109, 58, 49, 3, 0x425442);
      for (let i = 0; i < 5; i++) {
        rect(g, 93 - i * 8, 119 + i * 2, 96 + i * 16, 3, 0x8a8f77);
      }
      rect(g, 230, 67, 28, 53, 0x8c926b);
      rect(g, 235, 71, 18, 7, 0x3f5846);
      rect(g, 259, 80, 20, 40, 0x4d6352);
    }
    if (texture) {
      const scene = new Sprite(texture);
      this.paintedArt = scene;
      this.fallbackArt = g;
      scene.width = 300;
      scene.height = 136;
      g.visible = false;
      this.art.addChild(scene);
      const plate = new Graphics();
      plate.roundRect(7, 5, 104, 14, 2).fill({ color: 0x142329, alpha: 0.9 });
      rect(plate, 7, 5, 2, 14, 0xbb8b54);
      this.container.addChild(plate);
    }
    this.art.addChild(this.repairCover, this.upgrade, this.lamp, this.activity, this.trouble);
    this.container.addChild(this.highlight);
    this.title = label(layout.label, 12, texture ? 7 : 32, texture ? 10 : 11);
    this.jobText = label("", 12, 56, 10, 0xe3d39a);
    this.container.addChild(this.title, this.jobBar, this.jobText);
    this.container.eventMode = "static";
    this.container.cursor = "pointer";
    this.container.on("pointertap", () => onSelect(layout.id));
    this.update(data, false);
  }
  update(data: RoomPresentation, selected: boolean) {
    this.data = data;
    const reserve = this.layout.kind === "repair" && data.restored;
    if (this.paintedArt && this.fallbackArt) {
      this.paintedArt.visible = !reserve;
      this.fallbackArt.visible = reserve;
    }
    this.art.alpha = data.active
      ? 0.65 + 0.34 * data.powerSupply
      : this.texture && !reserve ? 0.74 : 0.50;
    this.title.text = data.label;
    this.repairCover.clear();
    if (this.layout.kind === "repair" && data.restored) {
      this.drawReserve(this.repairCover);
    }
    this.upgrade.clear();
    if (data.level > 1) {
      // 보강 철판(바닥 쪽 띠)과 단계만큼의 갈매기표
      this.upgrade.rect(0, 114, 300, 6).fill({ color: 0x9a8a5a, alpha: 0.7 });
      for (let x = 10; x < 300; x += 40) this.upgrade.circle(x, 117, 1.6).fill(0x3a3424);
      for (let i = 0; i < data.level - 1; i++) {
        const y = 8 + i * 9;
        this.upgrade
          .poly([206, y + 6, 214, y, 222, y + 6, 222, y + 9, 214, y + 3, 206, y + 9])
          .fill(0xe0c068);
      }
    }
    this.activity.alpha = data.activity;
    if (!data.active || (!data.workers.length && this.layout.kind !== "tavern")) this.activity.clear();
    this.lamp.clear();
    if (this.texture && !reserve) {
      if (!data.active || data.powerSupply < 0.98)
        rect(this.lamp, 0, 0, 300, 136, 0x10232b,
          data.active ? (1 - data.powerSupply) * .31 : .15);
      if (data.active && data.powerSupply > 0 && this.layout.kind === "hydro")
        for (const x of [96, 200])
          rect(this.lamp, x, 42, 44, .8, 0xf6d79b, .7 * data.powerSupply);
    } else if (data.active && data.powerSupply > 0) {
      this.lamp
        .poly([109, 17, 191, 17, 260, 119, 40, 119])
        .fill({ color: 0xcdd7a0, alpha: 0.055 * data.powerSupply });
      rect(this.lamp, 110, 10, 80 * data.powerSupply, 4, 0xe0e3bb);
    }
    this.title.alpha = data.active ? 1 : 0.65;
    this.highlight.clear();
    if (selected)
      this.highlight
        .rect(1, 1, this.layout.width - 2, 134)
        .stroke({ color: 0xd0cb96, width: 2 });
  }
  /** 사건 표시: 일시정지 중에도 보이도록 따로 움직인다 */
  private drawTrouble(dt: number) {
    const g = this.trouble,
      kind = this.data.incident;
    g.clear();
    if (!kind) return;
    this.troublePhase += dt;
    const t = this.troublePhase;
    if (kind === "flood" || kind === "sealed") {
      // 바닥부터 차오른 물과 물결
      const level = kind === "flood" ? 78 + Math.sin(t * 1.3) * 2 : 92;
      const pts = [0, 136, 0, level];
      for (let x = 0; x <= 300; x += 20) pts.push(x, level + Math.sin(x / 22 + t * 2.2) * 2.5);
      pts.push(300, 136);
      g.poly(pts).fill({ color: 0x3f7f8f, alpha: 0.55 });
      for (let i = 0; i < 4; i++) {
        const x = (i * 83 + t * 18) % 300;
        g.moveTo(x, level + 6).lineTo(x + 18, level + 6).stroke({ color: 0xbfe3e8, width: 1.5, alpha: 0.5 });
      }
      if (kind === "sealed") {
        // 봉쇄: 칸을 가로지르는 판자 두 장
        g.poly([20, 40, 280, 70, 280, 82, 20, 52]).fill(0x8a7552);
        g.poly([20, 82, 280, 52, 280, 64, 20, 94]).fill(0x7a6646);
      }
    } else if (kind === "breakdown") {
      // 멈춘 설비에서 오르는 연기와 깜빡이는 경고
      for (let i = 0; i < 4; i++) {
        const k = (t * 0.35 + i / 4) % 1;
        g.circle(150 + Math.sin(k * 5 + i) * 10, 92 - k * 60, 7 + k * 10).fill({
          color: 0x2b2b26,
          alpha: 0.45 * (1 - k),
        });
      }
      const on = Math.sin(t * 6) > 0;
      g.poly([268, 12, 290, 50, 246, 50]).fill({ color: 0xd9a441, alpha: on ? 1 : 0.45 });
      g.rect(266, 24, 4, 14).fill(0x1b1b14);
      g.rect(266, 41, 4, 4).fill(0x1b1b14);
    } else if (kind === "patched") {
      // 임시 수리: 노란 테이프와 덧댄 판
      g.poly([40, 100, 260, 60, 262, 68, 42, 108]).fill({ color: 0xd8c25a, alpha: 0.85 });
      g.rect(200, 84, 26, 18).fill(0x6d6a55).stroke({ color: 0x2a2a22, width: 1 });
    }
  }
  /** 공사 진행: 저장된 진행률에 마지막 정산 뒤 흐른 시간을 더해 매 프레임 그린다(일시정지 중에도 보인다) */
  private drawJob() {
    const job = this.data.job,
      g = this.jobBar;
    g.clear();
    if (!job) {
      if (this.jobText.text) this.jobText.text = "";
      return;
    }
    const since = job.at === null ? 0 : Math.max(0, Date.now() - job.at),
      p = Math.min(100, job.progress + job.rate * since),
      w = Math.min(150, this.layout.width - 24),
      x = 12,
      y = 50;
    g.roundRect(x - 1, y - 1, w + 2, 7, 3.5).fill({ color: 0x0c110e, alpha: 0.75 });
    g.roundRect(x, y, Math.max(2, (w * p) / 100), 5, 2.5).fill(job.stop ? 0x9a8f6a : 0xd9b46a);
    const text = `${Math.floor(p)}% · ${job.stop || `남은 ${formatDuration((100 - p) / job.rate)}`}`;
    if (this.jobText.text !== text) this.jobText.text = text;
    const color = job.stop ? 0xe0a080 : 0xe3d39a;
    if (this.jobColor !== color) this.jobText.style.fill = this.jobColor = color;
  }
  private drawReserve(g: Graphics) {
    rect(g, 0, 0, 300, 136, 0x273738);
    for (let x = 8; x < 300; x += 37) {
      rect(g, x, 18, 33, 101, 0x3f5250);
      rect(g, x, 18, 33, 1, 0x6b7973);
      rect(g, x + 2, 109, 29, 7, 0x4b5a53);
    }
    rect(g, 0, 114, 300, 22, 0x626657);
    rect(g, 0, 115, 300, 2, 0x989180);
    rect(g, 145, 32, 109, 5, 0x6c6952);
    rect(g, 240, 88, 45, 24, 0x343f40);
    rect(g, 241, 89, 42, 4, 0x87765c);
    rect(g, 9, 46, 36, 66, 0x212b2e);
    rect(g, 10, 48, 32, 15, 0x4c656a);
  }
  tick(dt: number, paused: boolean) {
    this.drawTrouble(dt);
    this.drawJob();
    if (paused) return;
    this.phase += dt * this.data.activity;
    const g = this.activity;
    g.clear();
    // 술집은 일하는 사람 없이도 등불이 흔들린다
    if (!this.data.active || (!this.data.workers.length && this.layout.kind !== "tavern")) return;
    const a = 0.35 + Math.sin(this.phase * 3) * 0.25;
    if (this.texture && this.layout.kind === "hydro") {
      for (const x of [113, 189, 285]) {
        const t = (this.phase * 1.8 + x * .07) % 1;
        g.circle(x, 85 + t * 8, .75).fill({ color: 0xadcdbe, alpha: a * (1 - t) });
      }
    } else if (this.texture && this.layout.kind === "generator") {
      for (const x of [86, 231])
        g.circle(x, 95, 1.8).fill({ color: 0xf3bd75, alpha: a });
    } else if (this.layout.kind === "generator") {
      for (let i = 0; i < 2; i++) {
        const x = 111 + i * 108;
        g.moveTo(
          x - 10 * Math.cos(this.phase * 4),
          88 - 10 * Math.sin(this.phase * 4),
        )
          .lineTo(
            x + 10 * Math.cos(this.phase * 4),
            88 + 10 * Math.sin(this.phase * 4),
          )
          .stroke({ color: 0xc2bb85, width: 3 });
      }
    } else if (this.texture && this.layout.kind === "pump") {
      for (const x of [96, 152, 201]) {
        const fall = (this.phase * 13 + x * .43) % 13;
        g.circle(x, 76 + fall, 1).fill({ color: 0x99cebb, alpha: a * 0.9 });
      }
    } else if (this.layout.kind === "pump") {
      for (let i = 0; i < 3; i++)
        g.circle(80 + i * 61, 104 - ((this.phase * 13 + i * 12) % 45), 2).fill({
          color: 0xc2d2b6,
          alpha: 0.6,
        });
    } else if (this.layout.kind === "repair") {
      g.circle(169, 68, 15).fill({ color: 0xe3c886, alpha: a * 0.2 });
    } else if (this.layout.kind === "locked") {
      // 굴착·증축 현장: 진행만큼 커지는 굴, 작업등, 튀는 돌 조각과 피어오르는 먼지
      const p = Math.max(0, Math.min(100, this.data.progress ?? 0)) / 100,
        rx = 30 + p * 95,
        ry = 18 + p * 30;
      g.ellipse(150, 96, rx + 6, ry + 5).fill({ color: 0xd9b46a, alpha: 0.08 + a * 0.08 });
      g.ellipse(150, 96, rx, ry).fill({ color: 0x141812, alpha: 0.85 });
      g.ellipse(150, 96, rx, ry).stroke({ color: 0x8a7a55, width: 2, alpha: 0.7 });
      // 작업등(굴 위쪽)
      g.circle(150, 96 - ry - 6, 4).fill({ color: 0xf3dc9a, alpha: 0.6 + a * 0.4 });
      g.poly([146, 96 - ry - 4, 154, 96 - ry - 4, 150 + rx * 0.6, 96 + ry, 150 - rx * 0.6, 96 + ry]).fill({
        color: 0xf3dc9a,
        alpha: 0.05,
      });
      // 곡괭이질에 튀는 조각(굴 가장자리에서 포물선)
      for (let i = 0; i < 5; i++) {
        const t = (this.phase * 1.8 + i / 5) % 1,
          side = i % 2 ? 1 : -1,
          x0 = 150 + side * rx * 0.8;
        g.circle(x0 + side * t * 22, 96 - Math.sin(t * Math.PI) * 26 + t * 8, 1.6).fill({
          color: 0xb9b49a,
          alpha: 1 - t,
        });
      }
      // 먼지
      for (let i = 0; i < 4; i++) {
        const t = (this.phase * 0.5 + i / 4) % 1;
        g.circle(150 + Math.sin(i * 2.1 + t * 3) * rx * 0.7, 96 + ry - t * 40, 6 + t * 12).fill({
          color: 0x9a9480,
          alpha: 0.22 * (1 - t),
        });
      }
    } else if (this.layout.kind === "chemlab") {
      // 증류기 솥에서 오르는 거품과 관 끝에서 떨어지는 방울
      for (let i = 0; i < 4; i++) {
        const t = (this.phase * 0.8 + i / 4) % 1;
        g.circle(160 + i * 8 + Math.sin(t * 6 + i) * 2, 72 - t * 26, 2 + t * 2).fill({
          color: 0xdfe8d0,
          alpha: 0.5 * (1 - t),
        });
      }
      const drop = (this.phase * 1.4) % 1;
      g.circle(214, 98 + drop * 6, 1.8).fill({ color: 0xb8e0d0, alpha: 1 - drop });
      g.circle(172, 96, 9).fill({ color: 0xe08a4a, alpha: 0.12 + a * 0.12 });
    } else if (this.layout.kind === "tavern") {
      // 흔들리는 등불
      const sway = Math.sin(this.phase * 1.6) * 4;
      g.moveTo(130, 16).lineTo(130 + sway, 34).stroke({ color: 0x3a2c1e, width: 1.5 });
      g.circle(130 + sway, 38, 5).fill({ color: 0xf2c46a, alpha: 0.9 });
      g.circle(130 + sway, 38, 22).fill({ color: 0xf2c46a, alpha: 0.06 + a * 0.05 });
    } else if (this.layout.kind === "hydro") {
      // 관에서 떨어지는 물방울과 재배등의 은은한 깜빡임
      for (let i = 0; i < 6; i++) {
        const x = 78 + i * 38,
          y = 42 + ((this.phase * 22 + i * 11) % 28);
        g.circle(x, y, 1.6).fill({ color: 0xa9dccf, alpha: 0.75 });
      }
      g.rect(54, 41, 232, 30).fill({ color: 0xd8e6a8, alpha: 0.03 + a * 0.04 });
    } else if (this.layout.kind === "workshop") {
      // 연마기(192,73)에서 튀는 불꽃
      for (let i = 0; i < 6; i++) {
        const t = (this.phase * 2.4 + i / 6) % 1,
          ang = -2.6 + i * 0.35;
        g.circle(196 + Math.cos(ang) * t * 26, 74 + Math.sin(ang) * t * 22 + t * t * 18, 1.4).fill({
          color: 0xf2cf7a,
          alpha: 1 - t,
        });
      }
      g.circle(196, 74, 6).fill({ color: 0xf2cf7a, alpha: a * 0.35 });
    } else if (this.layout.kind === "housing") {
      // 컵에서 오르는 김과 따뜻한 등불
      for (let i = 0; i < 3; i++) {
        const t = (this.phase * 0.6 + i / 3) % 1;
        g.circle(270 + Math.sin(t * 6 + i) * 3, 56 - t * 22, 2 + t * 2).fill({
          color: 0xe6e2cf,
          alpha: 0.35 * (1 - t),
        });
      }
      g.circle(150, 60, 34).fill({ color: 0xf0d79a, alpha: 0.04 + a * 0.03 });
    } else if (this.layout.kind === "security") {
      // 감시 화면의 주사선과 깜빡이는 경보등
      for (let i = 0; i < 2; i++) {
        const y = 63 + ((this.phase * 14 + i * 9) % 20);
        g.rect(89 + i * 52, y, 36, 2).fill({ color: 0xc8e6c0, alpha: 0.5 });
      }
      g.circle(61, 37, 3).fill({ color: 0xe0705a, alpha: Math.sin(this.phase * 5) > 0 ? 0.9 : 0.15 });
    }
  }
}
