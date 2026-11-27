// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { newGame } from "../src/engine";
import { presentGame } from "../src/game/presentation/GamePresentation";
import CityGridMap from "../src/game/city/CityGridMap";
import { operate } from "./rooms-helpers";

afterEach(cleanup);

describe("그리드 보기", () => {
  it("20개 블록을 격자로 그리고 미탐사 블록의 소유는 숨긴다", () => {
    const s = newGame();
    render(
      <CityGridMap buildings={presentGame(s).city} selected={0} onSelect={() => {}} />,
    );
    const tiles = screen.getAllByRole("button");
    expect(tiles).toHaveLength(20);
    // 블록 9(검문 초소)는 흰탑 소유지만 아직 미탐사다.
    const hidden = tiles[8].getAttribute("aria-label")!;
    expect(hidden).toContain("소유 미확인");
    expect(hidden).not.toContain("흰탑");
    expect(screen.getByText("본부")).toBeTruthy();
  });

  it("다음 개척지·층·칸 개발 정도를 보여 주고 누르면 그 블록을 선택한다", () => {
    const s = operate(newGame(), 1, ["farm", null]);
    s.buildings[1].level = 2;
    s.buildings[1].rooms.push(
      { facility: null, build: { target: "pump", progress: 10, workRequired: 50, paidMaterials: 8 } },
      { facility: null, build: null },
    );
    const onSelect = vi.fn();
    const { container } = render(
      <CityGridMap buildings={presentGame(s).city} selected={0} onSelect={onSelect} />,
    );
    expect(screen.getByText("2층")).toBeTruthy();
    expect(screen.getByText(/칸 1\/4 · 공사 1/)).toBeTruthy();
    expect(container.querySelectorAll(".grid-room.built")).toHaveLength(1);
    expect(container.querySelectorAll(".grid-room.building")).toHaveLength(1);
    expect(container.querySelectorAll(".grid-room.empty")).toHaveLength(2);
    // 쉘터·식료품점에 맞닿은 정비소(6)는 이미 발견 → 확보 가능
    expect(screen.getAllByText("확보 가능").length).toBeGreaterThan(0);
    expect(screen.getAllByText("탐색 가능").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button")[5]);
    expect(onSelect).toHaveBeenCalledWith(5);
  });
});
