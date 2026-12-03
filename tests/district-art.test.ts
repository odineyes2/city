import { expect, test } from "vitest";
import { newGame } from "../src/engine";
import { hasDistrictKit } from "../src/game/city/DistrictBuildingArt";
import { createBuildingLayout } from "../src/game/building/BuildingLayout";

test("시작 지구의 20개 건물은 각각 쉘터 또는 유형별 아트에 매핑된다", () => {
  const buildings = newGame(1, 0).buildings;
  expect(buildings).toHaveLength(20);
  expect(buildings[0].type).toBe("shelter");
  for (const b of buildings.slice(1)) expect(hasDistrictKit(b.type), b.name).toBe(true);
  for (const b of buildings) {
    const types = new Set(createBuildingLayout(b.id, b.type).floors.flatMap(f => f.rooms.map(r => r.kind)));
    expect(types.has("hydro")).toBe(true);
    expect(types.has("repair")).toBe(true);
  }
});
