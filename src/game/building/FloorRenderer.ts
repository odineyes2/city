import { Container, Graphics } from "pixi.js";
import type { BuildingLayout } from "./BuildingLayout";
import { label, rect } from "./RoomRenderer";
export function drawFloors(layout: BuildingLayout) {
  const c = new Container(),
    g = new Graphics();
  c.addChild(g);
  rect(g, 0, 0, 1140, layout.height, 0x19292c);
  rect(g, 16, 54, 1120, layout.height - 60, 0x39494a);
  rect(g, 32, 67, 130, layout.height - 83, 0x26383c);
  for (let i = 0; i < 60; i++) {
    const x = (i * 107) % 1120,
      y = 65 + ((i * 47) % (layout.height - 90));
    g.poly([x, y, x + 20, y - 9, x + 34, y + 9, x + 6, y + 11]).fill({
      color: 0x81918a,
      alpha: 0.1,
    });
  }
  c.addChild(
    label(
      layout.buildingId === 0
        ? "DAWN / TRANSIT REFUGE"
        : "OUTPOST / BUILDING SECTION",
      184,
      20,
      17,
      0xc2c8b2,
    ),
  );
  c.addChild(label("구조 단면 · 층별 독립 생산 없음", 780, 25, 12, 0x9caea5));
  for (const floor of layout.floors) {
    rect(g, 170, floor.y - 6, 925, 6, 0x768582);
    rect(g, 170, floor.y + 136, 925, 14, 0x515e5d);
    rect(g, 1094, floor.y, 12, 150, 0x525e60);
    rect(g, 170, floor.y + 136, 925, 2, 0x929488);
    rect(g, 170, floor.y + 147, 925, 3, 0x273a3d);
    for (const x of [177, 1082]) {
      rect(g, x, floor.y + 134, 12, 4, 0xab794d);
      rect(g, x + 4, floor.y + 134, 3, 4, 0x293a3f);
    }
    c.addChild(label(floor.label, 180, floor.y + 137, 9, 0xe1d0aa));
    const n = layout.nodes.find(
      (n) => n.id === `b${layout.buildingId}:stair:${floor.index}`,
    )!;
    g.moveTo(n.x, n.y).lineTo(180, n.y).stroke({ color: 0x75817b, width: 5 });
    g.moveTo(n.x - 16, n.y - 12).lineTo(174, n.y - 12)
      .stroke({ color: 0x773f32, width: 1.4, alpha: .9 });
    rect(g, 43, n.y - 15, 3, 31, 0x5d7475);
    rect(g, 159, n.y - 15, 3, 29, 0x5d7475);
    if (floor.index > 0) {
      const prev = layout.nodes.find(
        (n) => n.id === `b${layout.buildingId}:stair:${floor.index - 1}`,
      )!;
      for (let j = 0; j < 16; j++) {
        const a = j / 16,
          x = prev.x + (n.x - prev.x) * a,
          y = prev.y + (n.y - prev.y) * a;
        g.moveTo(x - 15, y)
          .lineTo(x + 15, y)
          .stroke({ color: 0x8b9993, width: 4 });
      }
      g.moveTo(prev.x - 20, prev.y - 24)
        .lineTo(n.x - 20, n.y - 24)
        .stroke({ color: 0xb18f64, width: 2 });
    }
    rect(g, 44, floor.y + 18, 85, 19, 0x1b2b30);
    c.addChild(
      label(
        floor.index === 0 ? "ENTRY" : `B${floor.index}`,
        55,
        floor.y + 21,
        11,
        0xd0b486,
      ),
    );
  }
  return c;
}
