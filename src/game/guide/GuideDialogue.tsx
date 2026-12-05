// 캠페인별 안내 진행은 별도 UI 저장소에만 보관한다. GameState와 기존 저장 스키마는 바꾸지 않는다.
import { useEffect, useRef, useState } from "react";
import { MessageCircle, X, ChevronRight, RotateCcw } from "lucide-react";
import type { GameState } from "../../model";
import type { GamePresentation } from "../presentation/GamePresentation";
import { guideMessage, LESSON_COUNT, type GuideTopic } from "./guide";
import SeorinPortrait from "./SeorinPortrait";
import "./guide.css";

const INTRO_OBJECTIVES = [
  "도시 둘러보기",
  "첫 쉘터 살펴보기",
  "구역 되찾기와 수리",
  "주민과 자원 확인",
  "공동체의 다음 목표",
] as const;

const KEY = "ashen-city-guide-v1";
const TYPE_MS = 30;
/** 대사를 한 글자씩 보여 준다. 누르면 바로 끝까지. 동작 줄이기 설정이면 처음부터 전부. */
function useTyping(text: string) {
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
interface GuideSession { campaign: string; open: boolean; topic: GuideTopic; step: number }
function restore(campaign: string): GuideSession {
  const fallback: GuideSession = {campaign,open:true,topic:"intro",step:0};
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "null");
    if (v?.campaign === campaign && typeof v.open === "boolean" && ["intro","status","economy","people","diplomacy"].includes(v.topic) && Number.isInteger(v.step) && v.step >= 0 && v.step < LESSON_COUNT) return v;
  } catch { /* 저장 접근 실패는 게임을 막지 않는다. */ }
  return fallback;
}
export default function GuideDialogue({game,presentation,active,onNavigate}: {game:GameState;presentation:GamePresentation;active:boolean;onNavigate:(view:"management"|"building")=>void}) {
  const [session,setSession] = useState(() => restore(game.campaignId));
  const [portraitFailed,setPortraitFailed] = useState(false);
  const [stagePortraitFailed,setStagePortraitFailed] = useState(false);
  const [touch] = useState(() => { try { return window.matchMedia?.("(pointer: coarse)").matches ?? false; } catch { return false; } });
  const launcher = useRef<HTMLButtonElement>(null), closeButton = useRef<HTMLButtonElement>(null), openedByUser = useRef(false);
  useEffect(() => { if(session.campaign !== game.campaignId) setSession(restore(game.campaignId)); },[game.campaignId,session.campaign]);
  useEffect(() => { if(session.campaign===game.campaignId) try {window.localStorage.setItem(KEY,JSON.stringify(session));} catch { /* UI 설정 저장 실패만 무시한다. */ } },[session,game.campaignId]);
  useEffect(() => {if(active && openedByUser.current) { (session.open ? closeButton : launcher).current?.focus(); openedByUser.current=false;}},[session.open,active]);
  const message = guideMessage(game,presentation,session.topic,session.step,touch);
  const staged = session.open && session.topic === "intro";
  const typed = useTyping(session.open && active ? message.text : "");
  const close = () => {openedByUser.current=true;setSession(s=>({...s,open:false}));};
  const next = () => setSession(s=>s.step+1<LESSON_COUNT?{...s,step:s.step+1}:{...s,topic:"status"});
  // 첫 안내: 설명하는 화면 요소에 빛나는 테두리를 두른다(지도는 가리지 않는다).
  const spot = staged && active ? message.spot : undefined;
  useEffect(() => {
    if (!spot) return;
    const el = document.querySelector(spot);
    el?.classList.add("guide-spot");
    return () => el?.classList.remove("guide-spot");
  }, [spot]);
  // 첫 단계는 직접 지도를 움직여 보면 손을 뗀 뒤 다음 안내로 넘어간다.
  const waitMap = staged && active && session.step === 0;
  useEffect(() => {
    if (!waitMap) return;
    let moved = false, timer = 0;
    const onMap = (e: Event) => e.target instanceof Element && !!e.target.closest(".city-foundation");
    const down = (e: Event) => { if (onMap(e)) moved = true; };
    const up = () => { if (moved) { window.clearTimeout(timer); timer = window.setTimeout(() => setSession(s=>s.topic==="intro"&&s.step===0?{...s,step:1}:s), 900); } };
    const wheel = (e: Event) => { if (onMap(e)) { moved = true; up(); } };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("wheel", wheel, {capture:true,passive:true});
    return () => { window.clearTimeout(timer); document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointerup", up, true); document.removeEventListener("wheel", wheel, true); };
  }, [waitMap]);
  return <aside className={staged ? "guide-host guide-host--strip" : "guide-host"} hidden={!active} aria-label="서린의 안내">
    {!session.open ? <button className="guide-launcher" ref={launcher} onClick={()=>{openedByUser.current=true;setSession(s=>({...s,open:true}));}}><MessageCircle size={18}/> 서린의 안내</button> :
    staged ? <section className="guide-dialogue guide-dialogue--strip" aria-labelledby="seorin-name" onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();close();}}}>
      {!stagePortraitFailed && <SeorinPortrait className="guide-strip-portrait" expression={message.expression} talking={typed.typing} onFail={()=>setStagePortraitFailed(true)}/>}
      <div className="guide-strip-body">
        <header>
          <span><b id="seorin-name">서린</b><small>공동체 안내자</small><em className="guide-strip-goal" aria-label="현재 안내">{INTRO_OBJECTIVES[session.step]}</em></span>
          <button ref={closeButton} onClick={close} aria-label="서린 안내 접기" title="안내 접기"><X size={18}/></button>
        </header>
        <div className="guide-speech guide-strip-speech" data-typing={typed.typing||undefined} onClick={typed.skip}>
          <h2>{message.title}</h2><p aria-hidden="true" className="guide-typed">{typed.shown}</p>
          <p className="guide-sr" aria-live="polite" aria-atomic="true">{message.text}</p>
        </div>
        <div className="guide-actions guide-strip-actions">
          <small aria-label={`처음 안내 ${session.step+1} / ${LESSON_COUNT}`} title={`처음 안내 ${session.step+1} / ${LESSON_COUNT}`}>
            {Array.from({length:LESSON_COUNT},(_,i)=><i key={i} data-on={i<=session.step||undefined}/>)}
            <span>처음 안내 {session.step+1} / {LESSON_COUNT}</span>
          </small>
          {message.destination && <button className="guide-strip-go" onClick={()=>onNavigate(message.destination!)}>{message.destination==="building"?"거점 내부 살펴보기":"운영실 열기"}</button>}
          <button onClick={()=>setSession(s=>({...s,topic:"status"}))}>안내 건너뛰기</button>
          <button className="guide-strip-next" onClick={next}>{session.step+1<LESSON_COUNT?"다음":"도시 살펴보기"}<ChevronRight size={15}/></button>
        </div>
      </div>
    </section> :
    <section className="guide-dialogue" aria-labelledby="seorin-name" onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();close();}}}>
      <header><span><b id="seorin-name">서린</b><small>공동체 안내자</small></span><button ref={closeButton} onClick={close} aria-label="서린 안내 접기" title="안내 접기"><X size={18}/></button></header>
      <div className="guide-scene">
        {!portraitFailed ? <SeorinPortrait className="guide-portrait" expression={message.expression} talking={typed.typing} onFail={()=>setPortraitFailed(true)}/> : <div className="guide-portrait-unavailable">서린<br/><small>초상화를 불러오지 못했어요</small></div>}
        <div className="guide-speech" data-typing={typed.typing||undefined} onClick={typed.skip}><h2>{message.title}</h2><p aria-hidden="true" className="guide-typed">{typed.shown}</p><p className="guide-sr" aria-live="polite" aria-atomic="true">{message.text}</p></div>
      </div>
      <nav className="guide-topics" aria-label="서린에게 물어보기">{([['status','현재 상황'],['economy','자원'],['people','주민'],['diplomacy','남작 조건']] as const).map(([topic,label])=><button key={topic} aria-pressed={session.topic===topic} onClick={()=>setSession(s=>({...s,topic}))}>{label}</button>)}<button title="처음 안내 다시 보기" aria-label="처음 안내 다시 보기" onClick={()=>setSession(s=>({...s,topic:"intro",step:0}))}><RotateCcw size={15}/></button></nav>
      {message.destination && <button className="guide-destination" onClick={()=>onNavigate(message.destination!)}>{message.destination==="building"?"거점 내부 살펴보기":"운영실 열기"}</button>}
    </section>}
  </aside>;
}
