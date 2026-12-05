// 서린 초상화: 숨쉬기(CSS)와 눈 깜빡임(프레임 바꿔 끼우기). 프레임은 섞지 않고 순서대로 바꾼다(반투명 섞기는 잔상).
// 깜빡임 프레임을 못 불러오면 깜빡임만 끄고 기본 그림은 그대로 둔다. 다음 단계: 말할 때 입 프레임.
import { useEffect, useState } from "react";

export interface PortraitFrames { base: string; half?: string; closed?: string }
/** 기본 그림 + 같은 그림에서 눈만 고친 프레임(nightshift 지시형 편집, 얼굴 밖은 원본 그대로). */
export const FRAMES: PortraitFrames = { base: "/mascot/seorin-guide.webp", half: "/mascot/seorin-guide-half.webp", closed: "/mascot/seorin-guide-closed.webp" };
type Eye = "open" | "half" | "closed";
const BLINK: [Eye, number][] = [["half", 45], ["closed", 70], ["half", 45], ["open", 0]];

function reducedMotion() {
  try { return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; } catch { return false; }
}
function preload(src: string) {
  return new Promise<void>((ok, fail) => { const i = new Image(); i.onload = () => ok(); i.onerror = () => fail(); i.src = src; });
}

export default function SeorinPortrait({ className, onFail }: { className?: string; onFail?: () => void }) {
  const frames = FRAMES;
  const [canBlink, setCanBlink] = useState(false);
  const [eye, setEye] = useState<Eye>("open");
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
