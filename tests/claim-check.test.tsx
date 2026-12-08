// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act as flush, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { dispatch, newGame } from "../src/engine";
import type { Command, GameState } from "../src/model";
import { ClaimButtons } from "../src/game/city/ClaimCheck";
import { GANGS } from "../src/gangs";
const GANG = GANGS["rust-crows"].name;

afterEach(() => cleanup());
function Host({ seed }: { seed: number }) {
  // 첫 대면 장면은 이미 본 것으로(장면 흐름은 따로 확인)
  const [game, setGame] = useState<GameState>(() => ({ ...newGame(seed), scenes: ["first-battle", "first-negotiate"] }));
  const act = (c: Command) => setGame((g) => dispatch(g, c).state ?? g);
  return <ClaimButtons game={game} act={act} building={1} className="claim-row" />;
}
describe("정복 전투 창", () => {
  it("세력 없는 건물의 상대는 맵의 갱단이고, 이기면 빵빠레가 화면 위에 터진다", async () => {
    vi.useFakeTimers();
    try {
      render(<Host seed={131} />);
      fireEvent.click(screen.getByRole("button", { name: /정복 전투/ }));
      expect(document.querySelector(".vs-half.theirs")!.textContent).toContain(GANG);
      expect(document.body.textContent).toContain(`${GANG}을 몰아냅니다`);
      expect(document.body.textContent).not.toContain("토착 주민");
      expect(document.body.textContent).toContain("예상 승률");
      fireEvent.click(screen.getByRole("button", { name: "싸우기" }));
      // 턴제 전투 화면: 상대가 위, 우리 출전자가 아래. 건너뛰면 자동으로 끝까지 싸운다
      expect(document.querySelector(".bt-root .bt-field.enemies .bt-unit.enemy")).toBeTruthy();
      expect(document.querySelectorAll(".bt-field.allies .bt-unit.ally").length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
      for (let i = 0; i < 20 && !document.querySelector(".bt-end"); i++) await flush(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(document.querySelector(".bt-end")!.textContent).toContain("승리");
      expect(document.querySelector(".claim-fanfare")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "계속" }));
      expect(document.querySelector(".bt-root")).toBeNull();
      expect(screen.getByRole("heading", { name: "정복 전투 성공" })).toBeTruthy();
      expect(document.body.textContent).toContain("라운드 전투");
      expect(document.querySelector(".claim-fanfare")!.parentElement).toBe(document.body);
      expect(document.querySelectorAll(".claim-fanfare i").length).toBeGreaterThan(40);
      expect(document.body.textContent).toContain("되찾았습니다");
    } finally { vi.useRealTimers(); }
  });
});

describe("휴대폰 정복 전투", () => {
  it("터치 화면이면 턴제 전투 화면 대신 주사위 맞굴림으로 끝난다", () => {
    vi.useFakeTimers();
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      render(<Host seed={131} />);
      fireEvent.click(screen.getByRole("button", { name: /정복 전투/ }));
      expect(document.body.textContent).not.toContain("예상 승률");
      fireEvent.click(screen.getByRole("button", { name: "싸우기" }));
      expect(document.querySelector(".bt-root")).toBeNull();
      flush(() => { vi.advanceTimersByTime(1300); });
      expect(screen.getByRole("heading", { name: /정복 전투 (성공|실패)/ })).toBeTruthy();
    } finally {
      window.matchMedia = orig;
      vi.useRealTimers();
    }
  });
});

import DistrictInfo from "../src/game/city/DistrictInfo";
describe("구역 사정", () => {
  it("되찾기 전에는 쥐고 있는 쪽·원래 주민·낡은 시설을, 되찾은 뒤에는 효율·신뢰를 보여 준다", () => {
    const s = newGame(131);
    const { rerender } = render(<DistrictInfo game={s} building={s.buildings[1]} />);
    const n = s.buildings[1].locals!.count;
    expect(document.body.textContent).toContain(`${GANG}이 원래 주민 ${n}명을 쥐고 있어요`);
    expect(document.body.textContent).toContain("낡은 버섯 재배 상자가 돌고 있어요");
    s.buildings[7].status = "discovered";
    rerender(<DistrictInfo game={s} building={s.buildings[7]} />);
    expect(document.body.textContent).toContain("교각 연맹이");
    const won = dispatch(s, { type: "secure", building: 1 }).state;
    rerender(<DistrictInfo game={won} building={won.buildings[1]} />);
    expect(document.body.textContent).toContain("효율 25%");
    expect(document.body.textContent).toContain(`원래 주민 ${n}명 · 신뢰 30/70`);
  });
});
