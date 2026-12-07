// 장면 대화: 화면 아래 대사창(서린 첫 안내와 같은 계열)에 말하는 사람이 바뀌며 한 줄씩 나온다.
// 누르면 글자가 끝까지, 다시 누르면 다음 줄. 마지막 줄에서 고르기 버튼이 나온다. body 바로 아래에 그린다.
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
  /** 말하는 사람이 서는 쪽 */
  side: "left" | "right";
}
export interface SceneChoice {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

export default function SceneDialogue({
  speakers,
  lines,
  choices,
  label,
}: {
  speakers: Record<string, SceneSpeaker>;
  lines: { speaker: string; text: string }[];
  choices: SceneChoice[];
  /** 창 이름(화면 낭독기용) */
  label: string;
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
  return createPortal(
    <div className="scene-backdrop" role="dialog" aria-modal="true" aria-label={label}>
      <section className={`scene-box ${who.side}`}>
        <div className="scene-portrait" key={who.id} aria-hidden>
          <ResidentPortrait id={who.id} name={who.name} gender={who.gender} role={who.role} morale={70} injured={false} look={who.look} size={150} bare />
        </div>
        <div className="scene-body">
          <header>
            <b>{who.name}</b>
            {who.note && <small>{who.note}</small>}
          </header>
          <div className="scene-speech" data-typing={typed.typing || undefined} onClick={advance}>
            <p aria-hidden="true">{typed.shown}</p>
            <p className="scene-sr" aria-live="polite" aria-atomic="true">
              {line.text}
            </p>
          </div>
          <div className="scene-actions">
            <small aria-hidden>
              {lines.map((_, i) => (
                <i key={i} data-on={i <= index || undefined} />
              ))}
            </small>
            {last && !typed.typing ? (
              choices.map((c) => (
                <button key={c.label} className={c.primary ? "primary" : ""} onClick={c.onClick}>
                  {c.label}
                </button>
              ))
            ) : (
              <button className="primary" onClick={advance}>
                {typed.typing ? "넘기기" : "다음"}
                <ChevronRight size={15} />
              </button>
            )}
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
