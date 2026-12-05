// 발견한 건물을 확보하는 두 길: 정복 전투·평화 협상.
// 버튼을 누르면 바로 확보되지 않고, 우리 진영과 상대(토착 갱단·세력)의 수치를 비교하는 창과
// TRPG d20 주사위가 뜬다. 주사위를 누르면 굴러가다 멈추고, 엔진이 정한 눈(lastCheck)으로 결과를 보여 준다.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Handshake, Swords } from "lucide-react";
import MessageDialog from "../../MessageDialog";
import {
  actionInfo,
  battleOdds,
  negotiationOdds,
  type CheckOdds,
} from "../../engine";
import type { Command, GameState } from "../../model";
import "./claim-check.css";

type Act = (command: Command) => void;
type Kind = "secure" | "negotiate";

const ROLL_MS = 1200;
/** 세력이 없는 건물을 차지하고 있는 상대. 주민이 아니라 갱단이다(주민과 싸우면 약탈자처럼 보여서). */
export const LOCAL_GANG = "토착 갱단";
const FANFARE_COLORS = ["#f0c862", "#ff7a59", "#7fd6ff", "#9ef08a", "#c79bff", "#ffffff"];

/** 이겼을 때 화면 가운데에서 터지는 빵빠레(종이 조각). 대성공이면 더 많이. 동작 줄이기 설정이면 CSS가 숨긴다. */
function Fanfare({ big }: { big: boolean }) {
  const pieces = useMemo(() => Array.from({ length: big ? 90 : 56 }, (_, i) => {
    const angle = (Math.random() * 140 - 160) * (Math.PI / 180); // 위쪽 부채꼴로 튀어 오른다
    const power = 160 + Math.random() * 260;
    return {
      key: i,
      style: {
        "--dx": `${Math.cos(angle) * power}px`,
        "--dy": `${Math.sin(angle) * power}px`,
        "--fall": `${220 + Math.random() * 260}px`,
        "--rot": `${(Math.random() * 2 - 1) * 900}deg`,
        "--delay": `${Math.random() * 0.12}s`,
        "--dur": `${1.3 + Math.random() * 0.9}s`,
        background: FANFARE_COLORS[i % FANFARE_COLORS.length],
        width: `${6 + Math.random() * 6}px`,
        height: `${8 + Math.random() * 8}px`,
        borderRadius: i % 3 === 0 ? "50%" : "2px",
      } as CSSProperties,
    };
  }), [big]);
  return createPortal(
    <div className="claim-fanfare" aria-hidden>
      <span className="claim-fanfare-flash" />
      {pieces.map((p) => <i key={p.key} style={p.style} />)}
    </div>,
    document.body,
  );
}

/** 받침에 따라 조사를 고른다(을/를, 이/가, 과/와) */
export function josa(word: string, withFinal: string, without: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return word + withFinal;
  return word + (code % 28 ? withFinal : without);
}

export const CLAIM_LABEL: Record<Kind, string> = {
  secure: "정복 전투",
  negotiate: "평화 협상",
};

export function ClaimButtons({
  game,
  act,
  building,
  compact = false,
  className,
}: {
  game: GameState;
  act: Act;
  building: number;
  compact?: boolean;
  /** 버튼 두 개를 감싸는 칸의 class */
  className: string;
}) {
  // 판정 창은 건물이 확보돼 버튼이 사라진 뒤에도 결과를 보여 줘야 해서, 버튼과 따로 상태를 둔다.
  const [open, setOpen] = useState<Kind | null>(null);
  const visible = game.buildings[building]?.status === "discovered";
  return (
    <>
      {visible && (
        <div className={className}>
          {(["secure", "negotiate"] as const).map((kind) => {
            const info = actionInfo(game, { type: kind, building });
            const Icon = kind === "secure" ? Swords : Handshake;
            return (
              <div
                key={kind}
                className={`action-control claim-action ${compact ? "compact" : ""}`}
              >
                <button
                  className={`secondary-button claim-button ${kind}`}
                  title={info.reason || info.cost}
                  disabled={!info.allowed}
                  onClick={() => setOpen(kind)}
                >
                  <Icon size={16} aria-hidden />
                  {CLAIM_LABEL[kind]}
                </button>
                {(!compact || !info.allowed) && (
                  <small
                    className={
                      info.allowed ? "action-help" : "action-help negative"
                    }
                  >
                    {info.allowed ? info.cost : info.reason}
                  </small>
                )}
              </div>
            );
          })}
        </div>
      )}
      {open && (
        <ClaimCheckDialog
          game={game}
          act={act}
          building={building}
          kind={open}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function Side({
  title,
  rows,
  total,
  totalLabel,
}: {
  title: string;
  rows: CheckOdds["ours"];
  total: number;
  totalLabel: string;
}) {
  return (
    <div className="claim-side">
      <h3>{title}</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.label}>
            <span>{r.label}</span>
            <b>{r.value}</b>
          </li>
        ))}
      </ul>
      <div className="claim-total">
        <span>{totalLabel}</span>
        <strong>{total}</strong>
      </div>
    </div>
  );
}

export function ClaimCheckDialog({
  game,
  act,
  building,
  kind,
  onClose,
}: {
  game: GameState;
  act: Act;
  building: number;
  kind: Kind;
  onClose: () => void;
}) {
  const b = game.buildings[building];
  const [phase, setPhase] = useState<"ready" | "rolling" | "done">("ready");
  const [face, setFace] = useState(20);
  const startN = useRef(game.lastCheck?.n ?? 0);
  // 굴리기 직전 수치를 붙잡아 둔다(확보 뒤엔 건물 주인이 바뀌어 수치가 달라진다)
  const [odds, setOdds] = useState<CheckOdds>(() =>
    kind === "secure" ? battleOdds(game, b) : negotiationOdds(game, b),
  );
  const result =
    game.lastCheck && game.lastCheck.n > startN.current ? game.lastCheck : null;
  useEffect(() => {
    if (phase !== "ready") return;
    setOdds(kind === "secure" ? battleOdds(game, b) : negotiationOdds(game, b));
  }, [game, b, kind, phase]);
  useEffect(() => {
    if (phase !== "rolling") return;
    const tick = window.setInterval(
      () => setFace(1 + Math.floor(Math.random() * 20)),
      70,
    );
    const stop = window.setTimeout(() => setPhase("done"), ROLL_MS);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(stop);
    };
  }, [phase]);
  // 명령이 거절돼 판정이 생기지 않았으면(자원 부족 등) 창을 닫는다. 이유는 화면 알림에 뜬다.
  useEffect(() => {
    if (phase === "done" && !result) onClose();
  }, [phase, result, onClose]);
  if (!b) return null;
  const roll = () => {
    if (phase !== "ready") return;
    startN.current = game.lastCheck?.n ?? 0;
    setPhase("rolling");
    act({ type: kind, building });
  };
  const owner = game.factions.find((f) => f.id === b.owner);
  const theirName = owner ? owner.name : LOCAL_GANG;
  const shown =
    phase === "done" && result ? result.die : phase === "ready" ? null : face;
  const need = odds.need;
  const chance = Math.round(((21 - need) / 20) * 100);
  const secure = kind === "secure";
  // 되찾은 뒤 남은 원래 주민(싸워서 되찾으면 겁을 먹어 신뢰가 낮다)
  const stayed = b.locals?.count ?? 0;
  const stayNote = stayed
    ? secure
      ? ` 원래 주민 ${stayed}명이 남았지만 아직 겁을 먹고 있습니다.`
      : ` 원래 주민 ${stayed}명이 남아 우리를 지켜봅니다.`
    : "";
  const won = phase === "done" && result?.won;
  const lost = phase === "done" && result && !result.won;
  const message =
    phase === "done" && result
      ? won
        ? secure
          ? (owner
            ? `${josa(b.name, "을", "를")} 무력으로 확보했습니다.`
            : `${josa(LOCAL_GANG, "을", "를")} 몰아내고 ${josa(b.name, "을", "를")} 되찾았습니다.`) + stayNote
          : `${josa(theirName, "이", "가")} 조건을 받아들여 ${josa(b.name, "을", "를")} 넘겨주었습니다.` + stayNote
        : secure
          ? "공격이 막혔습니다. 탐사대가 부상을 입고 물러났습니다."
          : "협상이 결렬되었습니다. 성의 표시로 보급 절반을 썼습니다."
      : secure
        ? owner
          ? `탐사대로 ${josa(b.name, "을", "를")} 공격합니다. 주사위가 승패를 정합니다.`
          : `${josa(b.name, "을", "를")} 차지한 ${josa(LOCAL_GANG, "을", "를")} 몰아냅니다. 주사위가 승패를 정합니다.`
        : `${josa(theirName, "과", "와")} ${josa(b.name, "을", "를")} 두고 평화 협상을 엽니다.`;
  return (
    <MessageDialog
      icon={secure ? "swords" : "handshake"}
      tone={lost ? "danger" : "normal"}
      title={
        phase === "done" && result
          ? `${CLAIM_LABEL[kind]} ${won ? "성공" : "실패"}`
          : CLAIM_LABEL[kind]
      }
      message={message}
      wide
      onDismiss={phase === "rolling" ? undefined : onClose}
      cancel={
        phase === "ready" ? { label: "물러나기", onClick: onClose } : undefined
      }
      confirm={
        phase === "ready"
          ? { label: "주사위 굴리기", onClick: roll }
          : { label: "확인", onClick: onClose, disabled: phase === "rolling" }
      }
    >
      <div className="claim-compare">
        <Side
          title="우리 진영"
          rows={odds.ours}
          total={odds.oursTotal}
          totalLabel={secure ? "전투력" : "협상력"}
        />
        <div className="claim-vs" aria-hidden>
          VS
        </div>
        <Side
          title={theirName}
          rows={odds.theirs}
          total={odds.theirsTotal}
          totalLabel={secure ? "방어력" : "경계심"}
        />
      </div>
      <button
        type="button"
        className={`claim-die ${phase} ${won ? "won" : ""} ${lost ? "lost" : ""}`}
        onClick={roll}
        disabled={phase !== "ready"}
        aria-label={
          phase === "ready" ? "d20 주사위 굴리기" : `주사위 ${shown ?? ""}`
        }
      >
        <svg viewBox="0 0 100 100" aria-hidden>
          <polygon
            className="die-face"
            points="50,4 92,28 92,72 50,96 8,72 8,28"
          />
          <polygon className="die-inner" points="50,22 76,66 24,66" />
          <path
            className="die-edge"
            d="M50 4 50 22M92 28 76 66M92 72 76 66M50 96 76 66M50 96 24 66M8 72 24 66M8 28 24 66M8 28 50 22M92 28 50 22"
          />
        </svg>
        <span className="die-number">{shown ?? "d20"}</span>
      </button>
      <p className="claim-need">
        {phase === "done" && result
          ? `눈 ${result.die}${result.die === 20 ? " · 대성공" : result.die === 1 ? " · 대실패" : ""} · ${result.need} 이상 필요`
          : `${need} 이상이면 성공 · 확률 ${chance}%`}
      </p>
      {won && <Fanfare big={result?.die === 20} />}
      {phase === "ready" && (
        <p className="claim-hint">
          주사위를 눌러 굴리세요 · 1은 대실패, 20은 대성공
        </p>
      )}
    </MessageDialog>
  );
}
