// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { dispatch, newGame } from "../src/engine";
import { presentGame } from "../src/game/presentation/GamePresentation";
import CityGridLegend from "../src/game/city/CityGridLegend";
import { GRID_COLORS, nextStep, tileLines, tileStyle } from "../src/game/city/gridInfo";
import { operate } from "./rooms-helpers";

afterEach(cleanup);

describe("그리드 보기", () => {
  it("미탐사 블록은 소유를 숨기고, 맞닿은 블록에 다음 개척 행동을 붙인다", () => {
    const city = presentGame(newGame()).city;
    // 블록 9(검문 초소)는 흰탑 소유지만 아직 미탐사다.
    expect(tileLines(city[8])[1]).toBe("소유 미확인");
    expect(tileLines(city[8]).join(" ")).not.toContain("흰탑");
    expect(tileStyle(city[8], false).fill).toBe(GRID_COLORS.unknown);
    // 쉘터와 맞닿은 정비소(블록 06)는 발견됨 → 확보 가능, 식료품점도 발견됨
    expect(nextStep(city[5])).toBe("확보 가능");
    expect(tileStyle(city[5], false)).toMatchObject({ dashed: true, border: GRID_COLORS.next });
    // 멀리 있는 미탐사 블록은 아직 할 수 있는 게 없다.
    expect(nextStep(city[19])).toBe("");
    expect(tileLines(city[0])[1]).toBe("본부 · 쉘터");
    expect(tileStyle(city[0], true)).toMatchObject({ border: GRID_COLORS.selected, dashed: false });
  });

  it("우리 건물은 층·칸 개발 정도를, 남의 건물은 방어력을 보여 준다", () => {
    const s = operate(newGame(), 1, ["farm", null]);
    s.buildings[1].level = 2;
    s.buildings[1].rooms.push(
      {
        facility: null,
        build: { target: "pump", progress: 10, workRequired: 50, paidMaterials: 8 },
      },
      { facility: null, build: null },
    );
    const city = presentGame(s).city;
    expect(tileLines(city[1])[1]).toBe("2층 · 칸 1/4 · 공사 1");
    expect(tileStyle(city[1], false).fill).toBe(GRID_COLORS.ours);
    expect(tileLines(city[5])[2]).toMatch(/^방어 \d+ · 확보 가능$/);
  });

  it("범례는 지금 보이는 세력만 나열한다", () => {
    const s = newGame();
    s.buildings[7].status = "discovered"; // 교각 연맹 블록 발견
    render(<CityGridLegend buildings={presentGame(s).city} />);
    expect(screen.getByText("교각 연맹")).toBeTruthy();
    expect(screen.queryByText("흰탑 자치령")).toBeNull();
    expect(screen.getByText("다음 개척지")).toBeTruthy();
  });
});

import { problemKind } from "../src/game/city/gridInfo";

describe("지도 문제 표시", () => {
  it("경고 종류를 전력·인력·자재·대기로 나누고 우리 건물에만 붙인다", () => {
    const s = operate(newGame(), 1, ["farm", "farm"]);
    s.people.forEach((p) => (p.role = "guard")); // 농부가 없다 → 인력 부족
    let city = presentGame(s).city;
    expect(problemKind(city[1])).toBe("staff");
    expect(problemKind(city[0])).toBeNull();
    const dark = operate(newGame(), 1, ["farm", "farm"]);
    dark.resources.power = 0;
    dark.people.forEach((p) => (p.role = p.role === "engineer" ? "farmer" : p.role));
    expect(problemKind(presentGame(dark).city[1])).toBe("power");
    const broke = operate(newGame(), 1, ["farm", "farm"]);
    broke.resources.materials = 0;
    broke.people.forEach((p) => (p.role = "farmer"));
    expect(problemKind(presentGame(broke).city[1])).toBe("material");
    const waiting = operate(newGame(), 1, [null, null]);
    waiting.buildings[1].rooms[0].build = { target: "farm", progress: 0, workRequired: 50, paidMaterials: 8 };
    waiting.people.forEach((p) => (p.role = "guard"));
    // 칸 공사 대기는 건물 경고가 아니다(복구 인력 대기는 건물 복구일 때만)
    expect(problemKind(presentGame(waiting).city[1])).toBeNull();
    // 건물 복구에 일할 사람이 없으면 "대기"
    let stalled = dispatch(dispatch(newGame(), { type: "negotiate", building: 1 }).state, { type: "restore", building: 1 }).state;
    stalled = dispatch(stalled, { type: "crew", building: 1, people: [] }).state;
    expect(problemKind(presentGame(stalled).city[1])).toBe("crew");
    city = presentGame(newGame()).city;
    expect(city.filter((b) => problemKind(b))).toEqual([]);
  });
});
