import { useMemo } from "react";
import { BoxBatch, noise, type BoxItem } from "./CityGeometry";

type V = [number, number, number];
type Kit = [facade: string, accent: string, feature: "retail" | "tank" | "apartments" | "power" | "garage" | "checkpoint" | "glass" | "civic" | "medical" | "garden" | "antenna"];
const kits: Record<string, Kit> = {
  store: ["#d9c4a0", "#c8643c", "retail"],
  waterworks: ["#a9c0c4", "#3e8a87", "tank"],
  residential: ["#e0cdb0", "#c87a50", "apartments"],
  substation: ["#b8bfc2", "#e0b84a", "power"],
  workshop: ["#c9b08c", "#3e8a87", "garage"],
  parking: ["#b4b8ba", "#d9a441", "garage"],
  market: ["#dcc39c", "#c8643c", "retail"],
  checkpoint: ["#dcd5cc", "#e0b84a", "checkpoint"],
  lab: ["#c4d2d6", "#3fa9c0", "glass"],
  library: ["#d8c6a4", "#8a5a7a", "civic"],
  warehouse: ["#bdb4a4", "#c87a50", "garage"],
  clinic: ["#e6e2d8", "#3e9a94", "medical"],
  rooftop: ["#c9c2a8", "#c1a176", "garden"],
  machine: ["#d7d1c8", "#c8643c", "power"],
  tower: ["#aeb6bc", "#d9a441", "antenna"],
};
const iron = "#3b4766", edge = "#e8d4b2", shade = "#2f3554", gold = "#e0aa5a";
// 운영 중이 아닌 건물(미확보·남의 것·멈춘 것)은 햇볕에 바랜 색: 복구하면 색이 돌아온다(ART_BIBLE 원칙 4).
const FADED = [0xb4, 0xbc, 0xbd];
const fade = (hex: string, t: number) => {
  const n = parseInt(hex.slice(1), 16);
  return "#" + [16, 8, 0].map((sh, i) =>
    Math.round(((n >> sh) & 255) * (1 - t) + FADED[i] * t).toString(16).padStart(2, "0")).join("");
};
export const hasDistrictKit = (type: string) => !!kits[type];

export default function DistrictBuildingArt({
  type, id, w, h, d, condition, live,
}: { type: string; id: number; w: number; h: number; d: number; condition: number; live: boolean }) {
  const items = useMemo(() => {
    const [kitWall, kitAccent, feature] = kits[type] ?? kits.warehouse;
    const wall = live ? kitWall : fade(kitWall, 0.55), accent = live ? kitAccent : fade(kitAccent, 0.65);
    const damaged = condition < 99;
    const x = w / 2, z = d / 2;
    const roof = h * (damaged ? .84 : 1);
    const batch: BoxItem[] = [];
    const b = (position: V, scale: V, color = wall, rotation?: V) =>
      batch.push({ position, scale, color, rotation });
    const open = type === "parking" || type === "tower" || type === "waterworks";
    // Fascia and concrete bands sit on the solid mass, or edge the open structure.
    for (const side of [-1, 1]) {
      b([0, .48, side * z], [w + .13, .24, .15], iron);
      b([side * x, .48, 0], [.15, .24, d + .13], iron);
      if (!open) {
        const sideRoof = damaged && side > 0 ? h * .60 : roof;
        b([damaged ? -.1 * w : 0, roof - .38, side * z],
          [damaged ? .8 * w : w + .18, .26, .21], accent);
        if (damaged)
          b([.4 * w, h * .60 - .38, side * z], [.2 * w, .26, .21], accent);
        b([side * x, sideRoof - .38, 0], [.18, .26, d + .18], accent);
      }
    }
    if (!open) {
      for (const [i, xx] of [-.75, -.25, .25, .75].entries()) {
        const column = xx * x;
        const columnHeight = damaged && column > .2 * w ? h * .60 : roof;
        b([column, columnHeight * .51, z + .04], [.19, columnHeight * .9, .19], i % 2 ? edge : wall);
        b([column, columnHeight * .51, -z - .04], [.19, columnHeight * .9, .19], wall);
      }
      for (let floor = 1; floor < Math.floor(roof / 3.2); floor++)
        for (const side of [-1, 1]) {
          const y = floor * 3.2, hidden = damaged && y >= h * .60;
          b([hidden ? -.1 * w : 0, y, side * (z + .03)], [hidden ? .8 * w : w, .16, .18], edge);
          if (!hidden || side < 0)
            b([side * (x + .03), y, 0], [.18, .16, d], wall);
        }
      const topX = damaged ? -w * .11 : 0, topZ = damaged ? -d * .08 : 0;
      const topW = w * (damaged ? .69 : .98), topD = d * (damaged ? .77 : .98);
      const roofDeck = damaged ? h * .95 : h;
      b([topX, roofDeck + .04, topZ], [topW, .16, topD], iron);
      for (const side of [-1, 1]) {
        b([topX, roofDeck + .2, topZ + side * topD * .49], [topW, .28, .15], edge);
        b([topX + side * topW * .49, roofDeck + .2, topZ], [.15, .28, topD], wall);
      }
      for (let i = 0; i < 3; i++) {
        const xx = topX + (i - 1) * topW * .22;
        b([xx, roofDeck + .24, topZ - topD * .19],
          [topW * .16, .38 + .17 * noise(id * 90 + i), topD * .18], i % 2 ? edge : wall);
        b([xx, roofDeck + .3, topZ - topD * .095], [topW * .13, .12, .07], shade);
      }
    }
    switch (feature) {
      case "retail": {
        b([0, 2.91, z + .38], [w * .9, .58, .49], accent);
        b([0, 2.92, z + .66], [w * .74, .24, .08], gold);
        for (const xx of [-x * .81, x * .81]) {
          b([xx, 1.27, z + .28], [.18, 2.25, .22], iron);
          b([xx * .67, 1.49, z + .06], [w * .20, 1.75, .21], shade);
          for (let row = 0; row < 5; row++)
            b([xx * .67, .86 + row * .29, z + .2], [w * .18, .055, .06], accent);
        }
        break;
      }
      case "tank":
        for (const xx of [-x * .58, x * .58]) {
          b([xx, .33, z + .73], [3.05, .42, 2.24], iron);
          b([xx, 1, z + 1.58], [2.8, .20, .16], accent);
          b([xx, 1.4, z + 1.58], [.44, .76, .31], gold);
        }
        b([0, 1.41, z + 1.26], [w * .80, .23, .23], accent);
        b([0, 1.09, z + 1.26], [w * .60, .09, .15], iron);
        break;
      case "apartments":
        for (let level = 1; level <= 4; level++) {
          const yy = level * roof * .17;
          const xx = -x * .4;
          b([xx, yy, z + .59], [w * .35, .18, 1.2], edge);
          b([xx, yy + .56, z + 1.12], [w * .36, .09, .07], iron);
          for (const rail of [-1, 0, 1])
            b([xx + rail * w * .14, yy + .29, z + 1.1], [.07, .56, .07], iron);
        }
        break;
      case "glass":
      case "medical":
      case "civic": {
        const wing = feature === "medical" ? .55 : .32;
        for (const xx of [-x * wing, x * wing]) {
          b([xx, 1.34, z + .13], [w * .22, 2.41, .36], shade);
          b([xx, 1.54, z + .35], [w * .18, .12, .09], accent);
          b([xx, 1.32, z + .35], [.08, 1.9, .09], edge);
        }
        b([0, 2.85, z + .5], [w * .64, .20, 1.55], accent);
        if (feature === "civic")
          for (const xx of [-.34, -.12, .12, .34])
            b([w * xx, 1.45, z + .71], [.22, 2.69, .23], edge);
        break;
      }
      case "power":
      case "garage": {
        if (type !== "parking") {
          b([0, 1.4, z + .07], [w * .50, 2.65, .23], shade);
          for (let row = 0; row < 7; row++)
            b([0, .38 + row * .32, z + .22], [w * .46, .11, .07], accent);
        }
        for (const xx of [-x * .77, x * .77]) {
          b([xx, .84, z + .79], [.14, 1.10, .14], iron);
          b([xx, 1.37, z + .79], [.205, .23, .205], gold);
        }
        break;
      }
      case "garden":
        for (let i = 0; i < 3; i++) {
          const xx = -x * .55 + i * x * .54;
          b([xx, roof + .74, -z * .68], [1.26, .22, .92], accent);
          b([xx, roof + .85, -z * .68], [1.06, .18, .74], "#7389a2");
        }
        break;
      case "checkpoint":
        for (const xx of [-x * .7, x * .7]) {
          b([xx, .58, z + 1.04], [.42, .82, 1.24], wall);
          b([xx, .97, z + 1.04], [.42, .125, 1.24], gold);
        }
        b([0, 2.52, z + .25], [w * .70, .18, .64], accent);
        break;
      case "antenna":
        for (const yy of [h * .26, h * .53, h * .74])
          for (const xx of [-x * .9, x * .9]) {
            b([xx, yy, z + .14], [.14, h * .19, .16], accent);
            b([xx, yy, -z - .10], [.14, h * .19, .16], iron);
          }
        break;
    }
    if (damaged && !open) {
      const xx = (-.42 + noise(id + 19) * .64) * w;
      b([xx, roof * .54, z + .145], [w * .19, .14, .10], "#c8643c", [0, 0, -.24]);
    }
    return batch;
  }, [type, id, w, h, d, condition, live]);
  return <BoxBatch items={items} />;
}
