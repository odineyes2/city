// 서린 초상화: 숨쉬기(CSS)와 눈 깜빡임(프레임 바꿔 끼우기). 프레임은 섞지 않고 순서대로 바꾼다(반투명 섞기는 잔상).
// 깜빡임 프레임이 하나라도 없거나 못 불러오면 깜빡임만 끄고 기본 그림은 그대로 둔다.
import { useEffect, useState } from "react";

export interface PortraitFrames { base: string; half?: string; closed?: string }
/** public/mascot/seorin-guide.json이 있으면 그 프레임을, 없으면 이 기본값을 쓴다. */
export const DEFAULT_FRAMES: PortraitFrames = { base: "/mascot/seorin-stage.webp" };
const MANIFEST = "/mascot/seorin-guide.json";
type Eye = "open" | "half" | "closed";
const BLINK: [Eye, number][] = [["half", 45], ["closed", 70], ["half", 45], ["open", 0]];

function reducedMotion() {
  try { return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; } catch { return false; }
}
function preload(src: string) {
  return new Promise<void>((ok, fail) => { const i = new Image(); i.onload = () => ok(); i.onerror = () => fail(); i.src = src; });
}

export default function SeorinPortrait({ className, onFail }: { className?: string; onFail?: () => void }) {
  const [frames, setFrames] = useState<PortraitFrames>(DEFAULT_FRAMES);
  const [canBlink, setCanBlink] = useState(false);
  const [eye, setEye] = useState<Eye>("open");
  // 프레임 목록: 새 그림을 넣을 때 코드를 고치지 않도록 public의 작은 JSON에서 읽는다.
  useEffect(() => {
    let live = true;
    if (typeof fetch !== "function") return;
    fetch(MANIFEST).then(r => r.ok ? r.json() : null).then((v: Partial<PortraitFrames> | null) => {
      if (live && v && typeof v.base === "string") setFrames({ base: v.base, half: v.half, closed: v.closed });
    }).catch(() => { /* 목록이 없으면 기본 그림 */ });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    setCanBlink(false);
    if (!frames.half || !frames.closed || reducedMotion()) return;
    Promise.all([preload(frames.half), preload(frames.closed)]).then(() => live && setCanBlink(true)).catch(() => {});
    return () => { live = false; };
  }, [frames]);
  useEffect(() => {
    if (!canBlink) return;
    let timer = 0, alive = true;
    const run = (i: number) => {
      if (!alive) return;
      const [next, wait] = BLINK[i];
      setEye(next);
      if (i + 1 < BLINK.length) timer = window.setTimeout(() => run(i + 1), wait);
      else schedule();
    };
    // 사람처럼 불규칙하게: 2.5~6초, 가끔 두 번 연달아
    const schedule = () => { timer = window.setTimeout(() => { run(0); if (Math.random() < 0.18) timer = window.setTimeout(() => run(0), 260); }, 2500 + Math.random() * 3500); };
    schedule();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [canBlink]);
  const src = eye === "half" && canBlink ? frames.half! : eye === "closed" && canBlink ? frames.closed! : frames.base;
  return <span className={`seorin-portrait ${className ?? ""}`} data-blink={canBlink ? "on" : "off"}>
    <img src={src} alt="서린" draggable={false} onError={() => { if (src === frames.base) onFail?.(); else setCanBlink(false); }} />
  </span>;
}
