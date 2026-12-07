// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import RosterLine from "../src/game/building/RosterLine";
import { ROSTER } from "../src/roster";

afterEach(() => cleanup());
describe("인물 정보의 직업 줄", () => {
  it("명부 직업은 '전 직업'으로, 전직 갱단원은 조직 이름을 함께 보여 준다", () => {
    const f = ROSTER.find((e) => e.name === "펠릭스")!;
    const { rerender } = render(<RosterLine person={f} />);
    expect(document.body.textContent).toContain("전 직업바운서");
    const j = ROSTER.find((e) => e.name === "준호")!;
    rerender(<RosterLine person={j} />);
    expect(document.body.textContent).toContain("스트리트 갱 출신");
  });
});
