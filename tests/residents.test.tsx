// @vitest-environment jsdom
import { rosterById } from "../src/roster";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { advance, deserialize, dispatch, newGame, serialize } from "../src/engine";
import { decodeSave } from "../src/save";
import { STARTING_GENDERS, VISITOR_NAMES } from "../src/data";
import { residentLook } from "../src/game/building/residentLook";
import ResidentPortrait from "../src/game/building/ResidentPortrait";
import { presentGame } from "../src/game/presentation/GamePresentation";

afterEach(cleanup);

describe("주민 성별과 외모", () => {
  it("처음 주민은 정해 둔 성별(5:5)이고, 방문자는 명부 사람 그대로(이름·성별·외모·직업) 합류한다", () => {
    const s = newGame();
    expect(s.people.map((p) => p.gender)).toEqual(STARTING_GENDERS);
    expect(s.people.filter((p) => p.gender === "female")).toHaveLength(5);
    let t = s;
    t.buildings[3] = { ...t.buildings[3], owner: "player", status: "operating", structure: 100,
      rooms: [{ facility: "housing", build: null }, { facility: "housing", build: null }] };
    t.resources.food = t.resources.water = 150;
    for (let h = 0; h < 120 && !t.visitors.length; h++) t = advance(t);
    const v = t.visitors[0];
    expect(v).toBeTruthy();
    const entry = rosterById(v.id)!;
    expect(entry).toMatchObject({ name: v.name, gender: v.gender, role: v.role, job: v.job });
    t = dispatch(t, { type: "visitor", visitor: v.id, accept: true }).state;
    const joined = t.people.find((p) => p.id === v.id)!;
    expect(joined).toMatchObject({ name: v.name, gender: v.gender, role: v.role, job: entry.job, nation: entry.nation, look: entry.look });
    expect(presentGame(t).interior.residents.every((r) => r.gender)).toBe(true);
  });

  it("성별이 없던 저장은 채워 넣고, 잘못된 값은 거부한다", () => {
    const s = newGame();
    const raw = JSON.parse(serialize(s));
    raw.people.forEach((p: { gender?: string }) => delete p.gender);
    const loaded = deserialize(JSON.stringify(raw), s.lastSavedAt, { offline: false });
    expect(loaded.people.map((p) => p.gender)).toEqual(STARTING_GENDERS);
    raw.people[0].gender = "robot";
    expect(() => decodeSave(JSON.stringify(raw))).toThrow();
  });

  it("외모는 아이디로 정해지고 머리 모양은 성별을 따른다", () => {
    expect(residentLook("p3", "male", "guard")).toEqual(residentLook("p3", "male", "guard"));
    for (const id of ["p0", "p1", "p2", "m12", "m24-1"]) {
      expect(["long", "ponytail", "bob"]).toContain(residentLook(id, "female", "farmer").style);
      expect(["short", "crop", "swept"]).toContain(residentLook(id, "male", "farmer").style);
    }
  });

  it("초상화는 역할 모자와 부상 붕대, 사기에 따른 표정을 그린다", () => {
    const { container, rerender } = render(
      <ResidentPortrait id="p7" name="나래" gender="female" role="guard" morale={80} injured={false} />,
    );
    expect(screen.getByRole("img", { name: "나래 초상화" })).toBeTruthy();
    const plain = container.innerHTML;
    rerender(<ResidentPortrait id="p7" name="나래" gender="female" role="guard" morale={20} injured />);
    expect(container.innerHTML).not.toBe(plain);
    expect(container.querySelectorAll('rect[fill="#e9e3d0"]')).toHaveLength(1); // 붕대
  });
});
