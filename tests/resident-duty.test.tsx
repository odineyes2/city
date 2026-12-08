// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { advance, newGame } from "../src/engine";
import { residentDutyReader } from "../src/residentDuty";
import { orderCandidates } from "../src/game/CandidateOrder";
import { CrewPicker } from "../src/JobControls";
import RoomPeople from "../src/game/building/RoomPeople";
import { ClaimButtons } from "../src/game/city/ClaimCheck";
import { ExpeditionDialog } from "../src/game/city/ExpeditionControl";
import GameHUD from "../src/game/hud/GameHUD";
import { siteById } from "../src/sites";
import { finishWork, operate, run } from "./rooms-helpers";

afterEach(cleanup);

function fixture() {
  const s = newGame(131);
  // 같은 역할을 충분히 만들면 일부는 자동 배정에서 남는다.
  for (const p of s.people) {
    p.role = "farmer";
    p.health = 100;
    p.injury = 0;
    p.workplace = null;
  }
  s.resources.food = s.resources.water = s.resources.materials = 300;
  return s;
}

describe("주민 배정 표시", () => {
  it("유휴·특기 조합은 가능 후보를 먼저 두고 기본 후보와 선택 상태를 바꾸지 않는다", () => {
    const [busy, idleNovice, ineligible, idleExpert] = fixture().people.slice(0, 4);
    const people = [busy, idleNovice, ineligible, idleExpert];
    const score = new Map([[busy.id, 5], [idleNovice.id, 1], [ineligible.id, 10], [idleExpert.id, 3]]);
    const rules = {
      dutyFor: (p: typeof busy) => ({ kind: p === busy ? "working" : "idle", label: "" } as const),
      specialty: (a: typeof busy, b: typeof busy) => score.get(b.id)! - score.get(a.id)!,
      eligible: (p: typeof busy) => p !== ineligible,
    };
    expect(orderCandidates(people, { idle: false, expertise: false }, rules)).toBe(people);
    expect(orderCandidates(people, { idle: false, expertise: true }, rules)).toEqual([busy, idleExpert, idleNovice, ineligible]);
    expect(orderCandidates(people, { idle: true, expertise: false }, rules)).toEqual([idleNovice, idleExpert, busy, ineligible]);
    expect(orderCandidates(people, { idle: true, expertise: true }, rules)).toEqual([idleExpert, idleNovice, busy, ineligible]);
    expect(people).toEqual([busy, idleNovice, ineligible, idleExpert]);
  });
  it("실제 자동 배정·수동 배정·굴착·탐사와 해제·귀환을 따른다", () => {
    let s = fixture();
    const person = s.people.find((p) => p.id !== s.leader && residentDutyReader(s)(p).kind === "idle")!;
    const other = s.people.find((p) => residentDutyReader(s)(p).kind === "working")!;
    expect(residentDutyReader(s)(other).label).toMatch(/쉘터 · 식량 생산/);
    expect(residentDutyReader(s)(person).label).toBe("유휴");
    operate(s, 5, ["pump", null]);
    s = run(s, { type: "workplace", person: person.id, target: { building: 5, room: 0 } });
    expect(residentDutyReader(s)(person).label).toMatch(/식수 생산.*지정/);
    s = run(s, { type: "workplace", person: person.id, target: null });
    expect(residentDutyReader(s)(person).label).toBe("유휴");
    s.people.find((p) => p.id === person.id)!.construction = 1;
    s = run(s, { type: "expand", building: 0, crew: [person.id] });
    expect(residentDutyReader(s)(person).label).toMatch(/굴착/);
    s = finishWork(s);
    expect(residentDutyReader(s)(person).label).toBe("유휴");
    s = run(s, { type: "expedition", site: "reservoir", people: [person.id] });
    expect(residentDutyReader(s)(person)).toEqual({ kind: "away", label: "탐사 중 · 댐 뒤 저수지" });
    s = advance(s, s.expeditions[0].returns - s.hour);
    expect(residentDutyReader(s)(person).kind).not.toBe("away");
  });

  it("인원 클릭 시 무리 명단에 실제 숙련 배지와 수치를 보여준다", () => {
    const s = fixture();
    s.people[0].mastery = { food: 2.4, water: 0.2 };
    s.people[0].construction = 1.9;
    s.people[1].mastery = {};
    s.people[1].construction = 0;
    const view = render(<GameHUD game={s} act={() => {}} step={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /무리 명단 보기/ }));
    const roster = screen.getByRole("dialog", { name: "무리 명단" });
    const skilled = within(roster).getByRole("button", { name: s.people[0].name + " 프로필 보기" });
    expect(skilled.textContent).toContain("재배 · 2");
    expect(skilled.textContent).toContain("정수 · 0");
    expect(skilled.textContent).toContain("시공 · 1");
    expect(within(roster).getByRole("button", { name: s.people[1].name + " 프로필 보기" }).querySelector(".roster-mastery")).toBeNull();
    expect(roster.querySelector('[data-duty="idle"]')?.textContent).toBe("유휴");
    expect(view.container.querySelector('[data-duty="working"]')).not.toBeNull();
  });

  it("생산 칸·공사·정복 전투·탐사 편성 화면에서 유휴와 담당 업무를 보여준다", () => {
    const s = operate(fixture(), 5, ["pump", null]);
    s.expeditionLeader = false;
    const nop = () => {};
    function expectDuties(root: HTMLElement) {
      expect(root.querySelector('[data-duty="idle"]')?.textContent).toBe("유휴");
      expect(root.querySelector('[data-duty="working"]')?.textContent).toBeTruthy();
    }
    function expectSort(root: HTMLElement, candidates: string) {
      const rows = () => [...(root.querySelector(candidates)?.querySelectorAll<HTMLElement>("[data-duty]") ?? [])];
      const group = within(root).getByRole("group", { name: "후보 정렬" });
      const idle = within(group).getByRole("button", { name: "유휴 우선" });
      const expertise = within(group).getByRole("button", { name: "특기 우선" });
      const initial = rows();
      const checked = [...root.querySelectorAll<HTMLInputElement>("input:checked")];
      const pressed = [...root.querySelectorAll<HTMLButtonElement>(candidates + ' li button[aria-pressed="true"]')];
      expect(initial.length).toBeGreaterThan(1);
      fireEvent.click(idle);
      expect(idle.getAttribute("aria-pressed")).toBe("true");
      expect(rows()[0]?.dataset.duty).toBe("idle");
      fireEvent.click(expertise);
      expect(expertise.getAttribute("aria-pressed")).toBe("true");
      expect(rows()[0]?.dataset.duty).toBe("idle");
      expect(rows()).toHaveLength(initial.length);
      expect(checked.every((input) => input.checked)).toBe(true);
      expect(pressed.every((button) => button.getAttribute("aria-pressed") === "true")).toBe(true);
      fireEvent.click(idle);
      fireEvent.click(expertise);
      expect(rows()).toEqual(initial);
    }
    let view = render(<RoomPeople game={s} act={nop} building={s.buildings[5]} index={0} />);
    fireEvent.click(screen.getByRole("button", { name: "세우기" }));
    expectDuties(view.container);
    expectSort(view.container, ".people-picker");
    view.unmount();

    view = render(<CrewPicker game={s} selected={[]} onChange={nop} limit={2} ms={30000} />);
    expectDuties(view.container);
    expectSort(view.container, ".crew-list");
    view.unmount();

    view = render(<ClaimButtons game={s} act={nop} building={1} className="claim-row" />);
    fireEvent.click(screen.getByRole("button", { name: /정복 전투/ }));
    const mini = document.querySelector<HTMLButtonElement>('.vs-row.ours button[title="출전자 바꾸기"]')!;
    fireEvent.click(mini);
    expectDuties(screen.getByRole("list", { name: "출전자 고르기" }));
    expectSort(document.body, ".claim-picker");
    view.unmount();

    render(<ExpeditionDialog game={s} act={nop} site={siteById("reservoir")!} onClose={nop} />);
    const expedition = screen.getByRole("dialog", { name: "탐사대 보내기" });
    expectDuties(expedition);
    expectSort(expedition, ".crew-picker ul");
    expect(expedition.textContent).toContain("선택 불가: 지도자(원정 안 함)");
  });
});
