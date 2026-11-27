// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { newGame } from "../src/engine";
import GameHUD from "../src/game/hud/GameHUD";

afterEach(cleanup);

describe("현황판", () => {
  it("자원 옆에 인원(현재/수용)과 사기를 보여 주고, 꽉 차거나 사기가 낮으면 표시한다", () => {
    const s = newGame();
    const { container, rerender } = render(<GameHUD game={s} act={() => {}} step={() => {}} />);
    const people = container.querySelector(".world-people")!,
      morale = container.querySelector(".world-morale")!;
    expect(people.textContent).toBe("인원10/10");
    expect(people.getAttribute("data-full")).toBe("true"); // 쉘터 정원 10명이 찼다
    expect(morale.textContent).toBe("사기78");
    expect(morale.getAttribute("data-low")).toBe("false");
    const sad = structuredClone(s);
    sad.people.forEach((p) => (p.morale = 30));
    sad.people[9].alive = false;
    sad.people[9].health = 0;
    rerender(<GameHUD game={sad} act={() => {}} step={() => {}} />);
    expect(container.querySelector(".world-people")!.textContent).toBe("인원9/10");
    expect(container.querySelector(".world-people")!.getAttribute("data-full")).toBe("false");
    expect(container.querySelector(".world-morale")!.getAttribute("data-low")).toBe("true");
  });
});

describe("무리 명단", () => {
  it("인원을 누르면 살아 있는 주민 명단이 펼쳐지고, 고르면 그 주민 프로필을 연다", () => {
    const s = newGame();
    s.people[3].alive = false;
    s.people[3].health = 0;
    const open = vi.fn();
    render(<GameHUD game={s} act={() => {}} step={() => {}} onOpenResident={open} />);
    fireEvent.click(screen.getByRole("button", { name: /무리 명단 보기/ }));
    const roster = screen.getByRole("dialog", { name: "무리 명단" });
    expect(roster.querySelectorAll("li")).toHaveLength(9);
    expect(roster.textContent).toContain("지도자"); // 윤서(p0)
    fireEvent.click(screen.getByRole("button", { name: "하린 프로필 보기" }));
    expect(open).toHaveBeenCalledWith("p2");
    expect(screen.queryByRole("dialog", { name: "무리 명단" })).toBeNull();
  });
});
