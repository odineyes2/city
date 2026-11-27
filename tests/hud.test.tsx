// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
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
