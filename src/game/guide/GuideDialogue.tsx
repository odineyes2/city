// 서린의 첫 안내: 새 게임을 시작하면 지도 아래 대사창으로 5단계를 보여 주고, 끝내거나 건너뛰면 그 판에서는 사라진다.
// 진행은 캠페인별로 브라우저 UI 저장소에만 둔다(GameState·게임 저장은 바꾸지 않는다).
import { useEffect, useRef, useState } from "react";
import { X, ChevronRight } from "lucide-react";
import type { GameState } from "../../model";
import { guideMessage, LESSON_COUNT } from "./guide";
import SeorinPortrait from "./SeorinPortrait";
import { useTyping } from "../dialogue/useTyping";
import "./guide.css";

const INTRO_OBJECTIVES = [
  "도시 둘러보기",
  "첫 쉘터 살펴보기",
  "구역 되찾기와 수리",
  "주민과 자원 확인",
  "공동체의 다음 목표",
] as const;

const KEY = "ashen-city-guide-v1";
/** 저장된 안내 진행이 없는 판에서 첫 안내를 보여 주는 기간(새 게임 첫날) */
const NEW_GAME_HOURS = 24;
interface GuideSession { campaign: string; step: number; done: boolean }
function restore(game: GameState): GuideSession {
  const campaign = game.campaignId;
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "null");
    if (v?.campaign === campaign) {
      // 옛 저장: 첫 안내를 넘겨 "물어보기"로 가 있던 판은 끝난 것으로 본다
      const done = v.done === true || (typeof v.topic === "string" && v.topic !== "intro");
      const step = Number.isInteger(v.step) && v.step >= 0 && v.step < LESSON_COUNT ? v.step : 0;
      return { campaign, step, done };
    }
  } catch { /* 저장 접근 실패는 게임을 막지 않는다. */ }
  // 기록이 없으면 새 게임 첫날에만 보여 준다(오래 진행한 판을 다른 기기에서 열면 보이지 않게)
  return { campaign, step: 0, done: game.hour >= NEW_GAME_HOURS };
}
export default function GuideDialogue({game,active,onNavigate}: {game:GameState;active:boolean;onNavigate:(view:"management"|"building")=>void}) {
  const [session,setSession] = useState(() => restore(game));
  const [portraitFailed,setPortraitFailed] = useState(false);
  const [touch] = useState(() => { try { return window.matchMedia?.("(pointer: coarse)").matches ?? false; } catch { return false; } });
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if(session.campaign !== game.campaignId) setSession(restore(game)); },[game,session.campaign]);
  useEffect(() => { if(session.campaign===game.campaignId) try {window.localStorage.setItem(KEY,JSON.stringify(session));} catch { /* UI 설정 저장 실패만 무시한다. */ } },[session,game.campaignId]);
  const showing = !session.done && active;
  const message = guideMessage(session.step,touch);
  const typed = useTyping(showing ? message.text : "");
  const finish = () => setSession(s=>({...s,done:true}));
  const next = () => setSession(s=>s.step+1<LESSON_COUNT?{...s,step:s.step+1}:{...s,done:true});
  // 짚는 화면 요소에 빛나는 테두리를 두른다(지도는 가리지 않는다).
  const spot = showing ? message.spot : undefined;
  useEffect(() => {
    if (!spot) return;
    const el = document.querySelector(spot);
    el?.classList.add("guide-spot");
    return () => el?.classList.remove("guide-spot");
  }, [spot]);
  // 첫 단계는 직접 지도를 움직여 보면 손을 뗀 뒤 다음 안내로 넘어간다.
  const waitMap = showing && session.step === 0;
  useEffect(() => {
    if (!waitMap) return;
    let moved = false, timer = 0;
    const onMap = (e: Event) => e.target instanceof Element && !!e.target.closest(".city-foundation");
    const down = (e: Event) => { if (onMap(e)) moved = true; };
    const up = () => { if (moved) { window.clearTimeout(timer); timer = window.setTimeout(() => setSession(s=>!s.done&&s.step===0?{...s,step:1}:s), 900); } };
    const wheel = (e: Event) => { if (onMap(e)) { moved = true; up(); } };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("wheel", wheel, {capture:true,passive:true});
    return () => { window.clearTimeout(timer); document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointerup", up, true); document.removeEventListener("wheel", wheel, true); };
  }, [waitMap]);
  if (session.done) return null;
  return <aside className="guide-host guide-host--strip" hidden={!active} aria-label="서린의 안내">
    <section className="guide-dialogue guide-dialogue--strip" aria-labelledby="seorin-name" onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();finish();}}}>
      {!portraitFailed && <SeorinPortrait className="guide-strip-portrait" expression={message.expression} talking={typed.typing} onFail={()=>setPortraitFailed(true)}/>}
      <div className="guide-strip-body">
        <header>
          <span><b id="seorin-name">서린</b><small>공동체 안내자</small><em className="guide-strip-goal" aria-label="현재 안내">{INTRO_OBJECTIVES[session.step]}</em></span>
          <button ref={closeButton} onClick={finish} aria-label="서린 안내 끝내기" title="안내 끝내기"><X size={18}/></button>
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
          <button onClick={finish}>안내 건너뛰기</button>
          <button className="guide-strip-next" onClick={next}>{session.step+1<LESSON_COUNT?"다음":"도시 살펴보기"}<ChevronRight size={15}/></button>
        </div>
      </div>
    </section>
  </aside>;
}
