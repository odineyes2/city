// 장면 대화. 두 가지 모양:
// - "novel"(평소 대화, 기본): 대사창 위로 두 사람이 좌우에 서고, 말하는 사람만 밝다. 이름표가 창 위로 솟는다.
// - "cinematic"(행동대장·두목 같은 큰 장면): 위아래 검은 띠, 말하는 사람이 크게 들어오고 상대는 흑백 잔상, 자막 대사, 큰 고르기 카드.
// 누르면 글자가 끝까지, 다시 누르면 다음 줄. 마지막 줄에서 고르기가 나온다. body 바로 아래에 그린다.
// 인물은 배경을 지운 그림(public/portraits-cut, public/gangs/<갱단>/cut)을 쓰고, 없으면 원본·SVG 초상.
import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";
import type { Gender, ResidentLookChoice, Role } from "../../model";
import ResidentPortrait from "../building/ResidentPortrait";
import { useTyping } from "./useTyping";
import "./scene-dialogue.css";

export interface SceneSpeaker {
  id: string;
  name: string;
  /** 이름 옆 작은 설명(직업 등) */
  note?: string;
  gender: Gender;
  role: Role;
  look?: ResidentLookChoice | null;
  /** 배경을 지운 그림 주소(없으면 원본 초상) */
  cutout?: string | null;
  /** 말하는 사람이 서는 쪽 */
  side: "left" | "right";
}
export interface SceneChoice {
  label: string;
  /** 고르면 어떻게 되는지 한 줄(큰 장면 카드에 보인다) */
  hint?: string;
  onClick: () => void;
  primary?: boolean;
  /** 고를 수 없으면(자재 부족 등) 흐리게, 이유는 hint */
  disabled?: boolean;
}

/** 서 있는 인물: 배경 없는 그림, 실패하면 원본 초상 */
function Figure({ who }: { who: SceneSpeaker }) {
  const [failed, setFailed] = useState(false);
  if (who.cutout && !failed)
    return <img className="scene-cut" src={who.cutout} alt="" draggable={false} onError={() => setFailed(true)} />;
  return (
    <span className="scene-cut fallback">
      <ResidentPortrait id={who.id} name={who.name} gender={who.gender} role={who.role} morale={70} injured={false} look={who.look} size={220} bare />
    </span>
  );
}

export default function SceneDialogue({
  speakers,
  lines,
  choices,
  label,
  place,
  kicker,
  variant = "novel",
}: {
  speakers: Record<string, SceneSpeaker>;
  lines: { speaker: string; text: string }[];
  choices: SceneChoice[];
  /** 창 이름(화면 낭독기용) */
  label: string;
  /** 왼쪽 위 장소 표시(예: 옛 식료품점 · 평화 협상 직후) */
  place?: string;
  /** 큰 장면의 작은 영어 제목(예: JOIN REQUEST) */
  kicker?: string;
  variant?: "novel" | "cinematic";
}) {
  const [index, setIndex] = useState(0);
  const line = lines[Math.min(index, lines.length - 1)];
  const who = speakers[line.speaker];
  const typed = useTyping(line.text);
  const last = index >= lines.length - 1;
  const advance = () => {
    if (typed.typing) typed.skip();
    else if (!last) setIndex((i) => i + 1);
  };
  const others = Object.entries(speakers).filter(([key]) => key !== line.speaker);
  const dots = (
    <small className="scene-dots" aria-hidden>
      {lines.map((_, i) => (
        <i key={i} data-on={i <= index || undefined} />
      ))}
    </small>
  );
  const sr = (
    <p className="scene-sr" aria-live="polite" aria-atomic="true">
      {who.name}: {line.text}
    </p>
  );
  const nextButton = (
    <button className="primary" onClick={advance}>
      {typed.typing ? "넘기기" : "다음"}
      <ChevronRight size={15} />
    </button>
  );
  const ready = last && !typed.typing;

  if (variant === "cinematic")
    return createPortal(
      <div className="scene-backdrop cinematic" role="dialog" aria-modal="true" aria-label={label} onClick={advance}>
        <div className="cine-slash" aria-hidden />
        {others[0] && (
          <div className={`cine-ghost ${others[0][1].side}`} aria-hidden>
            <Figure who={others[0][1]} />
          </div>
        )}
        <div className={`cine-hero ${who.side}`} key={line.speaker} aria-hidden>
          <Figure who={who} />
        </div>
        <div className="cine-bar top" aria-hidden />
        <div className="cine-bar bottom" aria-hidden />
        {place && <div className="cine-place">{place}</div>}
        <div className="cine-name">
          {(kicker || who.note) && <small>{[kicker, who.note].filter(Boolean).join(" · ")}</small>}
          {who.name}
        </div>
        <p className="cine-sub" aria-hidden="true">
          “{typed.shown}”
        </p>
        {sr}
        <div className="cine-foot" onClick={(e) => e.stopPropagation()}>
          {ready ? (
            <div className="cine-cards">
              {choices.map((c) => (
                <button key={c.label} className={c.primary ? "primary" : ""} disabled={c.disabled} onClick={c.onClick}>
                  {c.label}
                  {c.hint && <small>{c.hint}</small>}
                </button>
              ))}
            </div>
          ) : (
            <div className="scene-actions">
              {dots}
              {nextButton}
            </div>
          )}
        </div>
      </div>,
      document.body,
    );

  return createPortal(
    <div className="scene-backdrop novel" role="dialog" aria-modal="true" aria-label={label}>
      {place && <div className="scene-place">{place}</div>}
      {Object.entries(speakers).map(([key, s]) => (
        <div key={key} className={`scene-stand ${s.side} ${key === line.speaker ? "talking" : "quiet"}`} aria-hidden>
          <Figure who={s} />
        </div>
      ))}
      <section className={`scene-box ${who.side}`}>
        <div className="scene-plate">
          {who.name}
          {who.note && <small>{who.note}</small>}
        </div>
        <div className="scene-speech" data-typing={typed.typing || undefined} onClick={advance}>
          <p aria-hidden="true">{typed.shown}</p>
          {sr}
        </div>
        <div className="scene-actions">
          {dots}
          {ready
            ? choices.map((c) => (
                <button key={c.label} className={c.primary ? "primary" : ""} title={c.hint} disabled={c.disabled} onClick={c.onClick}>
                  {c.label}
                </button>
              ))
            : nextButton}
        </div>
      </section>
    </div>,
    document.body,
  );
}
