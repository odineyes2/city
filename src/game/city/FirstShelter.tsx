import { useMemo } from "react";
import { BoxBatch, Cylinder, type BoxItem } from "./CityGeometry";

type V = [number, number, number];
const concrete = "#7a8693", edge = "#a2a18c", soot = "#242f30",
  steel = "#354f50", worn = "#61768e", rust = "#9c6242", cream = "#d3bd84";
const add = (items: BoxItem[], position: V, scale: V, color: string, rotation?: V) =>
  items.push({ position, scale, color, rotation });

/** Repurposed transit entrance. Local coordinates match the old shelter footprint. */
export default function FirstShelter({ condition, power }: { condition: number; power: number }) {
  const structure = useMemo(() => {
    const items: BoxItem[] = [];
    const damaged = condition < 99;
    const roof = damaged ? 3.08 : 3.3;
    const box = (p: V, s: V, c: string, r?: V) => add(items, p, s, c, r);
    box([0, .35, 0], [10.8, .55, 8.8], "#717a85");
    box([0, 1.62, -.21], [9.8, 2.5, 7.3], concrete);
    box([0, .66, 0], [9.94, .22, 7.82], soot);
    box([0, roof, -.16], [10.06, .32, 7.76], edge);
    box([0, roof + .185, -.16], [9.45, .06, 7.14], "#5c6875");
    // Roof parapets, gutters and patchwork repairs.
    for (const z of [-3.91, 3.67]) {
      box([0, roof + .29, z], [10.13, .26, .18], concrete);
      box([0, roof + .452, z], [10.16, .085, .24], edge);
    }
    for (const x of [-4.99, 4.99]) {
      box([x, roof + .29, -.12], [.18, .26, 7.46], concrete);
      box([x, roof + .452, -.12], [.24, .085, 7.52], edge);
    }
    for (let i = 0; i < 6; i++) {
      const x = -3.85 + i * 1.52;
      box([x, roof + .235, 2.56], [1.32, .045, 1.54], i % 2 ? "#697581" : "#747f8b");
      box([x, roof + .253, 2.36], [1.24, .025, .032], "#373c5e");
    }
    // Over-door station fascia, sealed security shutters, and lamp recesses.
    box([0, 2.4, 3.72], [9.22, .88, .38], steel);
    box([0, 2.86, 3.93], [9.25, .08, .1], worn);
    box([0, 2.39, 3.94], [2.4, .56, .075], soot);
    for (const x of [-3.55, 3.55]) {
      box([x, 1.48, 3.54], [2.16, 1.38, .29], soot);
      box([x, 1.48, 3.71], [1.87, 1.09, .15], worn);
      for (let i = 0; i < 5; i++)
        box([x, 1.07 + i * .20, 3.8], [1.86, .07, .06], steel);
      box([x, .82, 3.82], [2.1, .12, .23], edge);
    }
    box([0, 1.38, 3.63], [2.7, 2.03, .61], soot);
    box([0, 1.34, 3.964], [2.1, 1.8, .12], steel);
    box([0, 1.34, 4.03], [.085, 1.77, .045], soot);
    for (const x of [-.67, .67]) {
      box([x, 1.5, 4.028], [.19, 1.06, .04], worn);
      box([x, 1.34, 4.06], [.16, .13, .035], edge);
    }
    box([0, .43, 4.25], [3.5, .23, 1.28], "#8a939d");
    box([0, .26, 4.84], [3.9, .15, .85], concrete);
    box([0, .14, 5.21], [4.05, .12, .62], "#717d8a");
    box([0, 2.63, 4.25], [4.38, .18, 1.5], steel);
    box([0, 2.64, 5.02], [4.39, .13, .15], rust);
    for (const x of [-1.97, 1.97]) {
      box([x, 1.48, 4.5], [.19, 2.27, .19], soot);
      box([x, .68, 4.5], [.26, .19, .26], rust);
      box([x, .905, 4.5], [.25, .16, .25], cream);
    }
    for (let i = 0; i < 7; i++)
      box([-1.23 + i * .41, .557, 4.49], [.23, .014, .2], i % 2 ? soot : cream, [0, .25, 0]);
    // Side bays are also dressed so camera orbit does not reveal an unfinished back.
    for (const side of [-1, 1]) {
      const x = side * 4.96;
      box([x, 2.46, -.46], [.22, .66, 6.41], steel);
      box([x + side * .14, 2.83, -.46], [.13, .09, 6.47], worn);
      for (const z of [-2.47, -1.02, .42, 1.89]) {
        box([x + side * .09, 1.62, z], [.21, .69, 1.05], soot);
        box([x + side * .2, 1.64, z], [.07, .48, .82], worn);
        box([x + side * .24, 1.64, z], [.043, .45, .052], steel);
      }
      box([x + side * .09, 1.34, 3.14], [.12, 1.49, .19], rust);
    }
    box([0, 2.46, -3.98], [9.83, .68, .21], steel);
    for (const x of [-3.2, 0, 3.2]) {
      box([x, 1.55, -3.94], [1.9, .9, .3], soot);
      for (let i = 0; i < 4; i++)
        box([x, 1.25 + .17 * i, -4.12], [1.67, .075, .08], worn);
    }
    // Salvaged rooftop utilities: equal-size solar cells and upper service cabinet.
    const tilt = .3, panelZ = -.96, panelY = roof + .47;
    box([-1.78, roof + .24, panelZ], [4.26, .22, 2.47], soot);
    box([-1.78, panelY, panelZ], [4.34, .12, 2.17], worn, [tilt, 0, 0]);
    for (let col = 0; col < 6; col++)
      for (let row = 0; row < 3; row++) {
        const v = (row - 1) * .64;
        box([-3.47 + col * .67, panelY + .08 - v * Math.sin(tilt), panelZ + v * Math.cos(tilt)],
          [.62, .035, .59], (col + row) % 4 ? "#263c4d" : "#324a5c", [tilt, 0, 0]);
      }
    box([2.66, roof + .51, -1.52], [2.62, .88, 2.09], worn);
    box([2.66, roof + .99, -1.52], [2.76, .11, 2.22], "#bbab96");
    for (let i = 0; i < 6; i++)
      box([1.78 + i * .34, roof + .55, -.45], [.22, .35, .054], soot);
    box([3.65, roof + .25, 1.38], [1.18, .31, 1.16], steel);
    box([3.65, roof + .95, 1.38], [.095, 1.25, .095], worn);
    box([3.65, roof + 1.53, 1.38], [1.29, .07, .07], cream);
    box([3.65, roof + 1.28, 1.38], [.83, .05, .05], edge);
    if (damaged) {
      box([-3.94, 2.14, 3.976], [1.42, .22, .054], rust, [0, 0, -.115]);
      box([-4.37, roof + .20, 1.3], [.6, .065, 1.5], rust, [0, .11, 0]);
      box([4.91, 2.23, 3.11], [.25, .39, .5], soot);
    }
    return items;
  }, [condition]);
  const signs = useMemo(() => {
    const d: BoxItem[] = [];
    const gold = power > 0 ? "#fed992" : "#9d8766";
    // Hand-laid station digits 01. No font or external texture request.
    for (const [px, py, w, h] of [
      [-.52, 2.565, .40, .058], [-.52, 2.25, .4, .058],
      [-.685, 2.405, .06, .27], [-.355, 2.405, .06, .27],
      [.30, 2.405, .065, .36], [.19, 2.54, .19, .06], [.32, 2.25, .32, .06],
      [-1.75, 2.49, .51, .075], [1.75, 2.49, .51, .075],
    ])
      add(d, [px, py, 4.015], [w, h, .028], gold);
    for (const side of [-1, 1])
      add(d, [side * 1.44, 2.52, 4.68], [.32, .08, .17], gold);
    return d;
  }, [power]);
  return (
    <>
      <BoxBatch items={structure} castShadow />
      <BoxBatch items={signs} emissive={power > 0 ? "#aa702b" : "#000000"} />
      <Cylinder at={[-3.6, 3.75, -2.7]} radius={.29} height={1.26} color="#838e9b" />
      <Cylinder at={[-3.6, 4.39, -2.7]} radius={.4} height={.12} color="#536172" />
    </>
  );
}
