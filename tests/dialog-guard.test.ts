// 지킴이: 묻거나 알리는 창은 게임 전용 MessageDialog만 쓴다(docs/design/MESSAGE_DIALOG.md).
// 브라우저 alert·confirm·prompt가 다시 들어오면 실패한다.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

describe("안내 메시지 창 규칙", () => {
  it("src에 브라우저 alert·confirm·prompt가 없다", () => {
    const bad = files("src").flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => ({ f, i: i + 1, line }))
        .filter(({ line }) => !/^\s*(\/\/|\*)/.test(line))
        .filter(({ line }) => /(^|[^\w.])(window\.)?(alert|confirm|prompt)\s*\(/.test(line))
        .map(({ f, i, line }) => `${f}:${i} ${line.trim()}`),
    );
    expect(bad).toEqual([]);
  });
});
