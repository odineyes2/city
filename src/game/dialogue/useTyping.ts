// 대사 한 글자씩(서린 안내·장면 대화가 같이 쓴다)
import { useEffect, useState } from "react";

const TYPE_MS = 30;
/** 대사를 한 글자씩 보여 준다. 누르면 바로 끝까지. 동작 줄이기 설정이면 처음부터 전부. */
export function useTyping(text: string) {
  const instant = (() => { try { return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; } catch { return false; } })();
  const [count, setCount] = useState(instant ? text.length : 0);
  useEffect(() => {
    if (instant) { setCount(text.length); return; }
    setCount(0);
    // 타이머가 늦게 와도(3D 화면이 바쁠 때) 흐른 시간만큼 따라잡는다
    const start = Date.now();
    const id = window.setInterval(() => { const n = Math.floor((Date.now() - start) / TYPE_MS); setCount(n); if (n >= text.length) window.clearInterval(id); }, TYPE_MS);
    return () => window.clearInterval(id);
  }, [text, instant]);
  const typing = count < text.length;
  return { shown: typing ? text.slice(0, count) : text, typing, skip: () => setCount(text.length) };
}
