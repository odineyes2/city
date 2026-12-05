// 서린 초상화: 표정별 기본 그림 위에 눈 조각·입 조각을 바꿔 끼운다(반투명 섞기는 잔상이라 금지).
// 숨쉬기는 CSS, 깜빡임은 불규칙 타이머, 말하기는 talking 동안 입 조각을 돌린다.
// 조각은 scripts/seorin-patches.py가 nightshift 편집 결과에서 잘라 seorinFrames.json에 적는다.
// 없는 표정은 neutral을, 없는 조각은 그 움직임만 끈다.
import { useEffect, useState } from "react";
import type { GuideExpression } from "./guide";
import frameData from "./seorinFrames.json";

export interface Patch { src: string; x: number; y: number; w: number; h: number }
export interface ExpressionSet { base: string; eyes?: { half: Patch; closed: Patch }; mouth?: Patch[] }
export const FRAMES = frameData as Partial<Record<GuideExpression, ExpressionSet>> & { neutral: ExpressionSet };
type Eye = "open" | "half" | "closed";
const BLINK: [Eye, number][] = [["half", 45], ["closed", 70], ["half", 45], ["open", 0]];

function reducedMotion() {
  try { return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; } catch { return false; }
}
function preload(srcs: string[]) {
  return Promise.all(srcs.map(src => new Promise<void>((ok, fail) => { const i = new Image(); i.onload = () => ok(); i.onerror = () => fail(); i.src = src; })));
}
const place = (p: Patch) => ({ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%` });

export default function SeorinPortrait({ className, expression = "neutral", talking = false, onFail }:
  { className?: string; expression?: GuideExpression; talking?: boolean; onFail?: () => void }) {
  const set = FRAMES[expression] ?? FRAMES.neutral;
  const [ready, setReady] = useState<string | null>(null);   // 조각을 다 불러온 표정의 base
  const [eye, setEye] = useState<Eye>("open");
  const [mouth, setMouth] = useState(-1);
  useEffect(() => {
    let live = true;
    setReady(null); setEye("open"); setMouth(-1);
    if (reducedMotion()) return;
    const parts = [...(set.eyes ? [set.eyes.half.src, set.eyes.closed.src] : []), ...(set.mouth ?? []).map(m => m.src)];
    if (!parts.length) return;
    preload(parts).then(() => { if (live) setReady(set.base); }).catch(() => {});
    return () => { live = false; };
  }, [set]);
  const live = ready === set.base;
  const canBlink = live && !!set.eyes;
  const canTalk = live && !!set.mouth?.length;
  useEffect(() => {
    if (!canBlink) return;
    let timer = 0, alive = true;
    const run = (i: number, then: () => void) => {
      if (!alive) return;
      const [next, wait] = BLINK[i];
      setEye(next);
      timer = window.setTimeout(() => (i + 1 < BLINK.length ? run(i + 1, then) : then()), wait);
    };
    // 사람처럼 불규칙하게: 2.5~6초, 가끔 두 번 연달아
    const schedule = () => { timer = window.setTimeout(() => run(0, () => (Math.random() < 0.18 ? run(0, schedule) : schedule())), 2500 + Math.random() * 3500); };
    schedule();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [canBlink]);
  useEffect(() => {
    if (!canTalk || !talking) { setMouth(-1); return; }
    const count = set.mouth!.length;
    let timer = 0, prev = -1;
    // 닫힘(-1)과 벌림 조각을 번갈아, 같은 모양이 연달아 나오지 않게
    const tick = () => {
      let next = prev === -1 ? Math.floor(Math.random() * count) : (Math.random() < 0.55 ? -1 : Math.floor(Math.random() * count));
      if (next === prev) next = -1;
      prev = next; setMouth(next);
      timer = window.setTimeout(tick, 90 + Math.random() * 70);
    };
    tick();
    return () => { window.clearTimeout(timer); setMouth(-1); };
  }, [canTalk, talking, set]);
  const eyePatch = canBlink && eye !== "open" ? set.eyes![eye] : null;
  const mouthPatch = canTalk && mouth >= 0 ? set.mouth![mouth] : null;
  return <span className={`seorin-portrait ${className ?? ""}`} data-blink={canBlink ? "on" : "off"} data-talk={canTalk && talking ? "on" : "off"}>
    <span className="seorin-frame">
      <img className="seorin-base" src={set.base} alt="서린" draggable={false} onError={onFail} />
      {eyePatch && <img className="seorin-patch" src={eyePatch.src} alt="" draggable={false} style={place(eyePatch)} />}
      {mouthPatch && <img className="seorin-patch" src={mouthPatch.src} alt="" draggable={false} style={place(mouthPatch)} />}
    </span>
  </span>;
}
