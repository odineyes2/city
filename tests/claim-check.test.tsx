// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act as flush, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { dispatch, newGame } from "../src/engine";
import type { Command } from "../src/model";
import { ClaimButtons, LOCAL_GANG } from "../src/game/city/ClaimCheck";

afterEach(() => cleanup());
function Host({ seed }: { seed: number }) {
  const [game, setGame] = useState(() => newGame(seed));
  const act = (c: Command) => setGame((g) => dispatch(g, c).state ?? g);
  return <ClaimButtons game={game} act={act} building={1} className="claim-row" />;
}
describe("정복 전투 창", () => {
  it("세력 없는 건물의 상대는 토착 갱단이고, 이기면 빵빠레가 화면 위에 터진다", () => {
    vi.useFakeTimers();
    try {
      render(<Host seed={131} />);
      fireEvent.click(screen.getByRole("button", { name: /정복 전투/ }));
      expect(screen.getByRole("heading", { name: LOCAL_GANG })).toBeTruthy();
      expect(document.body.textContent).toContain(`${LOCAL_GANG}을 몰아냅니다`);
      expect(document.body.textContent).not.toContain("토착 주민");
      fireEvent.click(screen.getByRole("button", { name: "주사위 굴리기" }));
      expect(document.querySelector(".claim-fanfare")).toBeNull();
      flush(() => { vi.advanceTimersByTime(1300); });
      expect(screen.getByRole("heading", { name: "정복 전투 성공" })).toBeTruthy();
      expect(document.querySelector(".claim-fanfare")!.parentElement).toBe(document.body);
      expect(document.querySelectorAll(".claim-fanfare i").length).toBeGreaterThan(40);
      expect(document.body.textContent).toContain("되찾았습니다");
    } finally { vi.useRealTimers(); }
  });
});
