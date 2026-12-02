// @vitest-environment jsdom
// 시작 화면: 로그인 → 시작 화면(이어하기·새 게임) → 마법사(맵 → 지도자 → 부하 뽑기) → 시작.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import StartRoot from "../src/start/StartRoot";
import NewGameWizard from "../src/start/NewGameWizard";
import type { GameState } from "../src/model";
import { LEADER_NAMES } from "../src/origins";
import { newGame, serialize } from "../src/engine";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("시작 화면", () => {
  it("지도자 주사위 버튼은 이름·성별·외모·역할·출신을 한꺼번에 무작위로 정한다", () => {
    render(<NewGameWizard onCancel={() => {}} onStart={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "다음 →" }));
    const input = screen.getByPlaceholderText("지도자 이름") as HTMLInputElement;
    const pressed = () =>
      screen
        .getAllByRole("button")
        .filter((b) => b.getAttribute("aria-pressed") === "true")
        .map((b) => b.textContent)
        .join("|");
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      fireEvent.click(screen.getByRole("button", { name: "지도자 무작위로 정하기" }));
      const gender = screen.getByRole("button", { name: "남성" }).getAttribute("aria-pressed") === "true" ? "male" : "female";
      expect(LEADER_NAMES[gender]).toContain(input.value);
      seen.add(pressed());
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("저장이 있을 때 새 게임·지우기는 게임 전용 안내 창으로 묻는다", async () => {
    const calls: string[] = [];
    const raw = serialize(newGame());
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? "GET"} ${url}`);
        if (url === "/api/auth/me") return json({ user: { id: 7, username: "haneul" } });
        if (url === "/api/save") return json(init?.method === "DELETE" ? {} : { save: raw });
        return json({}, 404);
      }),
    );
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    render(<StartRoot />);
    fireEvent.click(await screen.findByRole("button", { name: "새 게임" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("새 게임을 시작할까요?");
    expect(dialog.textContent).toMatch(/의 공동체 · .* · 10명/);
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "저장 기록 지우기" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "저장 기록 지우기" }));
    fireEvent.click(screen.getByRole("button", { name: "지우기" }));
    await waitFor(() => expect(calls).toContain("DELETE /api/save"));
    await waitFor(() => expect(screen.queryByText("이어하기")).toBeNull());
    expect(confirm).not.toHaveBeenCalled();
  });

  it("안내 창에서 새로 시작을 누르면 마법사로 간다", async () => {
    const raw = serialize(newGame());
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/auth/me") return json({ user: { id: 7, username: "haneul" } });
        if (url === "/api/save") return json({ save: raw });
        return json({}, 404);
      }),
    );
    render(<StartRoot />);
    fireEvent.click(await screen.findByRole("button", { name: "새 게임" }));
    fireEvent.click(screen.getByRole("button", { name: "새로 시작" }));
    await screen.findByText("맵 선택");
  });

  it("로그인 전에는 로그인 화면, 로그인하면 시작 화면(새 게임)을 보여 준다", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? "GET"} ${url}`);
        if (url === "/api/auth/me") return json({ user: null });
        if (url === "/api/auth/login") {
          const body = JSON.parse(String(init?.body));
          if (body.password !== "pw") return json({ error: "아이디 또는 비밀번호가 올바르지 않아요." }, 401);
          expect((init?.headers as Record<string, string>)["X-City-Request"]).toBe("1");
          return json({ user: { id: 7, username: "haneul" } });
        }
        if (url === "/api/save") return json({ save: null });
        return json({}, 404);
      }),
    );
    render(<StartRoot />);
    await screen.findByText("nightshift 계정으로 로그인하세요");
    fireEvent.change(screen.getByLabelText("아이디"), { target: { value: "haneul" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    await screen.findByText("아이디 또는 비밀번호가 올바르지 않아요.");
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    await screen.findByText("haneul");
    expect(screen.queryByText("이어하기")).toBeNull(); // 저장이 없으면 새 게임만
    fireEvent.click(screen.getByRole("button", { name: "새 게임" }));
    await screen.findByText("맵 선택");
    expect(screen.getByText("기본맵 1")).toBeTruthy();
    expect(calls).toContain("GET /api/save");
  });

  it("마법사: 지도자 프로필을 쓰고 부하를 다시 뽑은 뒤 3명으로 시작한다", async () => {
    let started: GameState | null = null;
    render(
      <NewGameWizard
        onCancel={() => {}}
        onStart={async (g) => {
          started = g;
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "다음 →" }));
    fireEvent.change(screen.getByPlaceholderText("지도자 이름"), { target: { value: "한별" } });
    fireEvent.click(screen.getByRole("button", { name: "남성" }));
    fireEvent.click(screen.getByRole("button", { name: "머리색 3" }));
    fireEvent.click(screen.getByRole("button", { name: /떠돌이 상인/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음 →" }));
    expect(screen.getAllByRole("button", { name: "↻ 다시 뽑기" })).toHaveLength(2);
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getAllByRole("button", { name: "↻ 다시 뽑기" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "↻ 모두 다시 뽑기" }));
    fireEvent.click(screen.getByRole("button", { name: "게임 시작" }));
    await waitFor(() => expect(started).not.toBeNull());
    const g = started as unknown as GameState;
    expect(g.people).toHaveLength(3);
    expect(g.people[0]).toMatchObject({ name: "한별", gender: "male", look: { hair: 2, style: "short" } });
    // 출신 배경은 지도자 개인 항목, 특성도 같은 틀로 하나 가진다
    expect(g.people[0].background).toBe("merchant");
    expect(g.people[0].trait).toBeTruthy();
    expect(g.background).toBeNull();
    expect(new Set(g.people.map((p) => p.name)).size).toBe(3);
  });
});
