// 발견한 건물을 확보하는 두 길: 정복 전투·평화 협상.
// 버튼을 누르면 바로 확보되지 않고, 우리 진영과 상대(갱단·세력)를 비교하는 창이 뜬다.
// 정복 전투는 전투원 1~5명을 골라 내보내고, 갱단 건물이면 상대 조직원의 초상화와 전투력이 보인다.
// 정복 전투는 '싸우기'를 누르면 턴제 전투 화면(BattleScreen)으로 넘어가 결과를 엔진에 넘긴다(비교 창엔 예상 승률).
// 평화 협상은 맞굴림: 우리 d20 + 보정 > 상대 d20. 주사위를 누르면 둘이 같이 구르고, 엔진이 정한 눈(lastCheck)으로 결과를 보여 준다.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Handshake, Swords } from "lucide-react";
import MessageDialog from "../../MessageDialog";
import {
  actionInfo,
  battleOdds,
  battleSides,
  combatants,
  gangAt,
  negotiationOdds,
  party,
  personPower,
  type CheckOdds,
  type EnemyUnit,
} from "../../engine";
import { ACTIONS, LIBERATION } from "../../config";
import { facilityName, ROLE_NAMES } from "../../data";
import { bestOldFacility } from "../../buildings";
import { TRAITS } from "../../origins";
import { cutoutOf, jobName, portraitOf } from "../../roster";
import { GANGS, gangCutout, gangPortrait } from "../../gangs";
import type { Command, GameState, Person } from "../../model";
import ResidentPortrait from "../building/ResidentPortrait";
import ResidentDuty from "../ResidentDuty";
import CandidateOrder, { orderCandidates, useCandidateOrder } from "../CandidateOrder";
import { residentDutyReader } from "../../residentDuty";
import { masteryLevel } from "../../residents";
import { josa } from "../../korean";
import RecruitScene from "./RecruitScene";
import GangScene, { pendingGangScene, type PendingScene } from "./GangScene";
import type { Outcome } from "../../gangs";
import BattleScreen from "../battle/BattleScreen";
import { battleBackground, isNightPhase } from "../battle/battleArt";
import { gamePhase } from "../../daytime";
import { BAL, estimateWin } from "../../combat/battle";
import { CLASS_INFO, kitOf, POSITION_INFO } from "../../combat/kit";
import type { BattleOutcome } from "../../model";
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

export { josa };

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
  // 이긴 그 자리에서 합류를 청한 사람(판정 창을 닫으면 대화 장면으로 이어진다)
  const [recruit, setRecruit] = useState<{ visitor: string; gang: string } | null>(null);
  // 판정 뒤 결과 장면(처음 맞닥뜨린 시도, 또는 행동대장·두목을 이겼을 때)
  const [scene, setScene] = useState<{ kind: Kind; scene: PendingScene; after: Outcome } | null>(null);
  // 결과 장면 뒤에 이어 보여 줄 합류 요청
  const [nextRecruit, setNextRecruit] = useState<{ visitor: string; gang: string } | null>(null);
  // 비교 창을 먼저 연다. 처음 맞닥뜨리는 장면은 비교 창에서 "싸우기"·"협상하기"(또는 주사위)를 누르면 나오고,
  // 장면이 끝나면 비교 창으로 돌아와 주사위를 눌러 굴린다.
  const start = (kind: Kind) => setOpen(kind);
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
                  onClick={() => start(kind)}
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
          onClose={(info) => {
            const kind = open;
            setOpen(null);
            // 결과 장면: 앞 장면을 본 시도면 승패와 상관없이, 아니면 행동대장·두목을 이겼을 때
            const speaker = info?.intro ?? (info?.outcome?.endsWith("Won") && info.leader ? info.leader : null);
            if (info?.outcome && speaker) {
              setScene({ kind, scene: speaker, after: info.outcome });
              setNextRecruit(info.recruit ?? null);
            } else if (info?.recruit) setRecruit(info.recruit);
          }}
        />
      )}
      {scene && (
        <GangScene
          game={game}
          act={act}
          building={building}
          kind={scene.kind}
          scene={scene.scene}
          after={scene.after}
          onDone={() => {
            setScene(null);
            if (nextRecruit) setRecruit(nextRecruit);
            setNextRecruit(null);
          }}
        />
      )}
      {recruit && (
        <RecruitScene game={game} act={act} visitor={recruit.visitor} gang={recruit.gang} onClose={() => setRecruit(null)} />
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

/** 상대 조직원 한 명. 행동대장·두목은 테두리와 계급 표시 */
function EnemyCard({ u }: { u: EnemyUnit }) {
  const [failed, setFailed] = useState(false);
  const leader = u.member.rank !== "grunt";
  return (
    <li className={`claim-unit enemy ${u.member.rank}`} title={u.member.description}>
      {!failed ? (
        <img
          src={gangPortrait(u.gang, u.member.id)}
          alt={`${u.member.name} 초상화`}
          width={52}
          height={52}
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="claim-unit-blank" aria-hidden />
      )}
      {leader && <em>{u.member.title}</em>}
      <span className="claim-unit-name">{u.member.alias ?? u.member.name}</span>
      <b>{u.power}</b>
    </li>
  );
}
/** 대전 무대의 한쪽 얼굴(명부 사람은 초상화 그림, 아니면 SVG 초상) */
function StagePerson({ p }: { p: Person }) {
  // 배경을 지운 그림 → 원본 초상화 → SVG 초상 순서
  const [tries, setTries] = useState(0);
  const photo = [cutoutOf(p.id), portraitOf(p.id)][tries] ?? null;
  if (photo)
    return (
      <img
        className={`vs-face ${tries === 0 ? "cut" : ""}`}
        src={photo}
        alt={`${p.name} 초상화`}
        draggable={false}
        onError={() => setTries((n) => n + 1)}
      />
    );
  return (
    <span className="vs-face svg">
      <ResidentPortrait id={p.id} name={p.name} gender={p.gender} role={p.role} morale={p.morale} injured={p.injury > 0} look={p.look} size={130} bare />
    </span>
  );
}
function StageEnemy({ u }: { u: EnemyUnit }) {
  const [tries, setTries] = useState(0);
  const src = [gangCutout(u.gang, u.member.id), gangPortrait(u.gang, u.member.id)][tries];
  if (!src) return <span className="vs-face blank" />;
  return (
    <img
      className={`vs-face mirror ${tries === 0 ? "cut" : ""}`}
      src={src}
      alt={`${u.member.name} 초상화`}
      draggable={false}
      onError={() => setTries((n) => n + 1)}
    />
  );
}
/** 대전 무대: 우리 대표(가장 강한 출전자)와 상대 대표(간부, 없으면 가장 강한 조직원)가 대각선으로 마주 본다 */
function VsStage({ game, odds, theirName }: { game: GameState; odds: CheckOdds; theirName: string }) {
  const ours = [...odds.team].sort((a, b) => personPower(game, b) - personPower(game, a))[0];
  const theirs =
    odds.squad.find((u) => u.member.rank === "boss") ??
    odds.squad.find((u) => u.member.rank === "lieutenant") ??
    [...odds.squad].sort((a, b) => b.power - a.power)[0];
  const trait = ours?.trait ? TRAITS[ours.trait]?.name : null;
  return (
    <div className="vs-stage">
      <div className="vs-half ours">
        {ours && <StagePerson p={ours} />}
        {ours && (
          <div className="vs-cap">
            <b>{ours.name}</b> · 대장
            <small>{[jobName(ours.job) ?? ROLE_NAMES[ours.role], trait].filter(Boolean).join(" · ")}</small>
          </div>
        )}
      </div>
      <div className="vs-half theirs">
        {theirs ? <StageEnemy u={theirs} /> : <span className="vs-face blank" />}
        <div className="vs-cap">
          <b>{theirs ? (theirs.member.alias ?? theirs.member.name) : theirName}</b>
          {theirs && theirs.member.rank !== "grunt" && ` · ${theirs.member.title}`}
          <small>{theirs ? `${theirName} · ${theirs.member.style}` : "세력 수비대"}</small>
        </div>
      </div>
      <div className="vs-badge" aria-hidden>
        VS
      </div>
    </div>
  );
}
/** 우리·상대 출전자 작은 초상화 줄. 우리 쪽은 눌러서 출전자 고르기를 연다 */
function VsRows({
  game,
  odds,
  canPick,
  onPick,
}: {
  game: GameState;
  odds: CheckOdds;
  canPick: boolean;
  onPick: () => void;
}) {
  const empty = Math.max(0, ACTIONS.maxTeam - odds.team.length);
  return (
    <div className="vs-rows">
      <ul className="vs-row ours" aria-label="우리 출전자">
        {odds.team.map((p) => (
          <li key={p.id}>
            <button type="button" className="vs-mini" disabled={!canPick} onClick={onPick} title="출전자 바꾸기">
              <ResidentPortrait id={p.id} name={p.name} gender={p.gender} role={p.role} morale={p.morale} injured={p.injury > 0} look={p.look} size={34} />
              <b>{personPower(game, p)}</b>
              <span>{p.name}</span>
              <small className={`vs-pos ${kitOf(p).position}`}>{POSITION_INFO[kitOf(p).position].name}</small>
            </button>
          </li>
        ))}
        {empty > 0 && (
          <li>
            <button type="button" className="vs-mini empty" disabled={!canPick} onClick={onPick} aria-label="출전자 추가">
              <i aria-hidden>+</i>
              <span>+{empty}</span>
            </button>
          </li>
        )}
      </ul>
      <ul className="vs-row theirs" aria-label="상대">
        {odds.squad.map((u, i) => (
          <li key={`${u.member.id}${i}`} className={`vs-mini enemy ${u.member.rank}`} title={u.member.description}>
            <img src={gangPortrait(u.gang, u.member.id)} alt="" width={34} height={34} draggable={false} />
            <b>{u.power}</b>
            <span>{u.member.alias ?? u.member.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 휴대폰처럼 터치가 기본이거나 좁은 화면이면 주사위 전투(턴제 전투 화면은 PC용) */
const phoneBattle = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse), (max-width: 760px)").matches;
/** 전투 구성 한 줄: 직업 · 계열 · 포지션 */
const kitLine = (p: Person) => {
  const k = kitOf(p);
  return `${jobName(p.job) ?? ROLE_NAMES[p.role]} · ${CLASS_INFO[k.cls].name} · ${POSITION_INFO[k.position].name}`;
};
/** 출전자 고르기: 나갈 수 있는 사람 목록, 1~5명 */
function TeamPicker({
  game,
  team,
  onChange,
}: {
  game: GameState;
  team: string[];
  onChange: (team: string[]) => void;
}) {
  const people = combatants(game), dutyFor = residentDutyReader(game);
  const sort = useCandidateOrder();
  const sorted = orderCandidates(people, sort.order, {
    dutyFor,
    specialty: (a, b) => masteryLevel(b, "guard") - masteryLevel(a, "guard") ||
      personPower(game, b) - personPower(game, a),
  });
  return (
    <>
    <CandidateOrder control={sort} basis="경비 숙련 · 전투력 순" />
    <ul className="claim-picker" aria-label="출전자 고르기">
      {sorted.map((p) => {
        const on = team.includes(p.id);
        const full = !on && team.length >= ACTIONS.maxTeam;
        const last = on && team.length <= 1;
        return (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={on}
              disabled={full || last}
              title={full ? `최대 ${ACTIONS.maxTeam}명` : last ? "최소 1명은 나가야 합니다" : undefined}
              onClick={() => onChange(on ? team.filter((id) => id !== p.id) : [...team, p.id])}
            >
              <span className="claim-check" aria-hidden>{on ? "✓" : ""}</span>
              <ResidentPortrait
                id={p.id}
                name={p.name}
                gender={p.gender}
                role={p.role}
                morale={p.morale}
                injured={p.injury > 0}
                look={p.look}
                size={34}
              />
              <span className="claim-picker-name">
                {p.name}
                <small>
                  {kitLine(p)} · 체력 {Math.round(p.health)}
                </small>
                <small>현재: <ResidentDuty duty={dutyFor(p)} /></small>
              </span>
              <b>{personPower(game, p)}</b>
            </button>
          </li>
        );
      })}
    </ul>
    </>
  );
}

function Die({
  phase,
  face,
  tone,
  label,
  won,
  lost,
  onClick,
}: {
  phase: "ready" | "rolling" | "done";
  face: number | null;
  tone: "ours" | "theirs";
  label: string;
  won: boolean;
  lost: boolean;
  onClick?: () => void;
}) {
  return (
    <div className={`claim-die-slot ${tone}`}>
      <button
        type="button"
        className={`claim-die ${tone} ${phase} ${won ? "won" : ""} ${lost ? "lost" : ""}`}
        onClick={onClick}
        disabled={phase !== "ready" || !onClick}
        aria-label={phase === "ready" ? `${label} d20 주사위 굴리기` : `${label} 주사위 ${face ?? ""}`}
      >
        <svg viewBox="0 0 100 100" aria-hidden>
          <polygon className="die-face" points="50,4 92,28 92,72 50,96 8,72 8,28" />
          <polygon className="die-inner" points="50,22 76,66 24,66" />
          <path
            className="die-edge"
            d="M50 4 50 22M92 28 76 66M92 72 76 66M50 96 76 66M50 96 24 66M8 72 24 66M8 28 24 66M8 28 50 22M92 28 50 22"
          />
        </svg>
        <span className="die-number">{face ?? "d20"}</span>
      </button>
      <span className="claim-die-label">{label}</span>
    </div>
  );
}

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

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
  /** 판정 뒤: 결과, 합류를 청한 사람, 결과 장면에서 말할 행동대장·두목 */
  onClose: (info?: {
    outcome?: Outcome;
    recruit?: { visitor: string; gang: string };
    leader?: PendingScene;
    /** 이번 시도에서 본 앞 장면(결과 장면도 같은 사람이 말한다) */
    intro?: PendingScene;
  }) => void;
}) {
  const b = game.buildings[building];
  const secure = kind === "secure";
  // 휴대폰(터치·좁은 화면)은 턴제 전투 화면 대신 예전 주사위 맞굴림으로 자동 전투를 대신한다(임시, 2026-12-08 사용자 결정).
  // 턴제 전투 화면은 PC 화면을 기준으로 다시 만든다.
  const [diceBattle] = useState(() => secure && phoneBattle());
  const turnBattle = secure && !diceBattle;
  const [phase, setPhase] = useState<"ready" | "rolling" | "done">("ready");
  const [faces, setFaces] = useState<[number, number]>([20, 20]);
  const [team, setTeam] = useState<string[]>(() => party(game).map((p) => p.id));
  const [picking, setPicking] = useState(false);
  // 턴제 전투 화면을 띄운 중(양쪽 구성과 씨앗을 붙잡아 둔다)
  const [fight, setFight] = useState<{ sides: ReturnType<typeof battleSides>; seed: number } | null>(null);
  const startN = useRef(game.lastCheck?.n ?? 0);
  // 처음 맞닥뜨리는 장면(창을 열 때 정한다). staging: 장면을 띄운 중, introDone: 이번 시도에서 봤음
  const [intro] = useState(() => pendingGangScene(game, building, kind));
  const [staging, setStaging] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  // 굴리기 직전 수치를 붙잡아 둔다(확보 뒤엔 건물 주인이 바뀌어 수치가 달라진다)
  const live = useMemo(
    () => (secure ? battleOdds(game, b, team) : negotiationOdds(game, b)),
    [game, b, team, secure],
  );
  const [frozen, setFrozen] = useState<CheckOdds | null>(null);
  const odds = frozen ?? live;
  // 갱단·세력 이름도 굴리기 전 것으로 붙잡는다
  const [names] = useState(() => {
    const owner = game.factions.find((f) => f.id === b?.owner);
    const g = b ? gangAt(game, b) : null;
    return { faction: owner?.name ?? null, gang: g ? (GANGS[g.id]?.name ?? LOCAL_GANG) : LOCAL_GANG };
  });
  const result =
    game.lastCheck && game.lastCheck.n > startN.current ? game.lastCheck : null;
  // 양쪽 다 자동으로 싸웠을 때의 예상 승률(출전자를 바꾸면 다시 계산)
  const sides = useMemo(() => (secure && b ? battleSides(game, b, team) : null), [game, b, team, secure]);
  const winChance = useMemo(
    () => (sides ? estimateWin(sides.allies, sides.enemies, (game.seed ^ (building * 2654435761)) >>> 0, 100) : 0),
    [sides, game.seed, building],
  );
  useEffect(() => {
    if (phase !== "rolling") return;
    const tick = window.setInterval(
      () => setFaces([1 + Math.floor(Math.random() * 20), 1 + Math.floor(Math.random() * 20)]),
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
    if (phase !== "ready" || (secure && !odds.team.length)) return;
    // 처음 맞닥뜨리는 상대면 먼저 대치 장면(전투는 장면 끝에서 바로, 협상은 비교 창으로 돌아와 주사위)
    if (!introDone && intro) {
      setStaging(true);
      return;
    }
    if (turnBattle) startFight();
    else doRoll();
  };
  const startFight = () => {
    if (!sides || !sides.allies.length) return;
    setFrozen(live);
    setPicking(false);
    setFight({ sides, seed: (game.seed ^ (building * 2654435761) ^ (game.hour * 40503)) >>> 0 });
  };
  const finishFight = (outcome: BattleOutcome) => {
    setFight(null);
    startN.current = game.lastCheck?.n ?? 0;
    setPhase("done");
    act({ type: "secure", building, team: (fight?.sides.allies ?? []).map((a) => a.person.id), result: outcome });
  };
  const doRoll = () => {
    startN.current = game.lastCheck?.n ?? 0;
    setFrozen(live);
    setPicking(false);
    setPhase("rolling");
    act(secure ? { type: "secure", building, team: live.team.map((p) => p.id) } : { type: "negotiate", building });
  };
  const theirName = names.faction ?? names.gang;
  const gangHere = gangAt(game, b);
  const done = phase === "done" && result;
  const ourFace = done ? result.die : phase === "ready" ? null : faces[0];
  const theirFace = done ? (result.enemyDie ?? null) : phase === "ready" ? null : faces[1];
  const chance = Math.round((turnBattle ? winChance : odds.chance) * 100);
  // 되찾은 뒤 남은 원래 주민(싸워서 되찾으면 겁을 먹어 신뢰가 낮다)
  const stayed = b.locals?.count ?? 0;
  const stayNote = stayed
    ? secure
      ? ` 원래 주민 ${stayed}명이 남았지만 아직 겁을 먹고 있습니다.`
      : ` 원래 주민 ${stayed}명이 남아 우리를 지켜봅니다.`
    : "";
  const stakesOld = b.owner !== "player" ? (b.oldFacility ?? bestOldFacility(b)) : null;
  const won = !!done && result.won;
  const recruitNote = done && result.recruit ? " 원래 주민 한 명이 그 자리에서 합류를 청합니다." : "";
  const tributeShare = b.tribute ? Math.round(b.tribute.share * 100) : 0;
  const tributeNote = done && !secure && result.won && tributeShare ? ` 대신 이 건물 생산의 ${tributeShare}%를 갱단이 무너질 때까지 상납합니다.` : "";
  const lost = !!done && !result.won;
  const leaders = odds.squad.filter((u) => u.member.rank !== "grunt");
  const speaking = leaders.find((u) => u.member.rank === "boss" && u.member.lines) ?? leaders.find((u) => u.member.lines);
  const outcome: Outcome | null = done ? (secure ? (result.won ? "battleWon" : "battleLost") : result.won ? "negotiateWon" : "negotiateLost") : null;
  // 결과 장면이 이어지면(앞 장면을 봤거나 간부를 이겼으면) 창 안 한마디는 생략
  const sceneFollows = done && ((introDone && !!intro) || (result.won && !!speaking?.member.lines));
  // 창을 닫을 때 넘길 것: 결과, 합류를 청한 사람, 결과 장면에서 말할 간부
  const closeInfo = () =>
    done && outcome
      ? {
          outcome,
          recruit:
            result.recruit && game.visitors.some((v) => v.id === result.recruit)
              ? { visitor: result.recruit, gang: names.faction ?? names.gang }
              : undefined,
          leader: speaking?.member.lines
            ? { key: "", gang: speaking.gang, speaker: speaking.member, lines: speaking.member.lines[secure ? "battle" : "negotiate"] }
            : undefined,
          intro: introDone && intro ? intro : undefined,
        }
      : undefined;
  const afterLine =
    done && !sceneFollows && speaking?.member.lines
      ? {
          gang: speaking.gang,
          member: speaking.member,
          text: speaking.member.lines.after[
            secure ? (result.won ? "battleWon" : "battleLost") : result.won ? "negotiateWon" : "negotiateLost"
          ],
        }
      : null;
  const leaderNote = leaders.length
    ? ` ${leaders.map((u) => `${u.member.title} ${u.member.name}`).join("·")}${josa(leaders[leaders.length - 1].member.name, "이", "가").slice(leaders[leaders.length - 1].member.name.length)} 지키고 있습니다.`
    : "";
  const message = done
    ? won
      ? secure
        ? (names.faction
            ? `${josa(b.name, "을", "를")} 무력으로 확보했습니다.`
            : `${josa(names.gang, "을", "를")} 몰아내고 ${josa(b.name, "을", "를")} 되찾았습니다.`) + stayNote + recruitNote
        : `${josa(theirName, "이", "가")} 조건을 받아들여 ${josa(b.name, "을", "를")} 넘겨주었습니다.` + tributeNote + stayNote + recruitNote
      : secure
        ? "공격이 막혔습니다. 출전한 사람들이 부상을 입고 물러났습니다."
        : "협상이 결렬되었습니다. 성의 표시로 보급 절반을 썼습니다."
    : secure
      ? names.faction
        ? `${josa(b.name, "을", "를")} 공격합니다. 내보낼 사람을 고르고 주사위를 굴리세요.`
        : `${josa(b.name, "을", "를")} 차지한 ${josa(names.gang, "을", "를")} 몰아냅니다.${leaderNote}`
      : `${josa(theirName, "과", "와")} ${josa(b.name, "을", "를")} 두고 평화 협상을 엽니다.${leaderNote}`;
  const resultLine = done
    ? result.battle
      ? `${result.battle.perfect ? "대승 · " : ""}${result.battle.rounds}라운드 전투 · 쓰러진 출전자 ${result.battle.down}명`
      : `${result.die === 20 ? "대성공 · " : result.die === 1 ? "대실패 · " : ""}우리 ${result.die}${signed(result.mod ?? 0)} = ${result.die + (result.mod ?? 0)} 대 상대 ${result.enemyDie ?? "-"}`
    : `성공 확률 ${chance}% · 보정 ${signed(odds.mod)}`;
  return (
    <MessageDialog
      icon={secure ? "swords" : "handshake"}
      tone={lost ? "danger" : "normal"}
      title={done ? `${CLAIM_LABEL[kind]} ${won ? "성공" : "실패"}` : CLAIM_LABEL[kind]}
      message={message}
      wide
      onDismiss={phase === "rolling" || fight ? undefined : () => onClose(closeInfo())}
      cancel={phase === "ready" ? { label: "물러나기", onClick: () => onClose() } : undefined}
      confirm={
        phase === "ready"
          ? { label: secure ? "싸우기" : "협상하기", onClick: roll, disabled: secure && !odds.team.length }
          : {
              label: done && result.recruit && game.visitors.some((v) => v.id === result.recruit) ? "확인 · 합류 요청 보기" : "확인",
              onClick: () => onClose(closeInfo()),
              disabled: phase === "rolling",
            }
      }
    >
      {secure ? (
        <div className="claim-battle vs">
          <VsStage game={game} odds={odds} theirName={theirName} />
          <div className="vs-gauge" aria-label={`전투력 ${odds.oursTotal} 대 ${odds.theirsTotal}`}>
            <strong className="ours">{odds.oursTotal}</strong>
            <div className="vs-bar">
              <i className="ours" style={{ width: `${(odds.oursTotal / Math.max(1, odds.oursTotal + odds.theirsTotal)) * 100}%` }} />
              <i className="theirs" />
            </div>
            <strong className="theirs">{odds.theirsTotal}</strong>
          </div>
          <VsRows game={game} odds={odds} canPick={phase === "ready"} onPick={() => setPicking((v) => !v)} />
          {picking && phase === "ready" && <TeamPicker game={game} team={team} onChange={setTeam} />}
        </div>
      ) : (
        <>
          <div className="claim-compare">
            <Side title="우리 진영" rows={odds.ours} total={odds.oursTotal} totalLabel="협상력" />
            <div className="claim-vs" aria-hidden>
              VS
            </div>
            <Side title={theirName} rows={odds.theirs} total={odds.theirsTotal} totalLabel="경계심" />
          </div>
          {phase === "ready" && !names.faction && gangHere && gangHere.hq !== building && (
            <p className="claim-tribute">성공하면 이 건물 생산의 {Math.round(LIBERATION.tributeShare * 100)}%를 갱단이 무너질 때까지 상납해요</p>
          )}
          {odds.squad.length > 0 && (
            <ul className="claim-units negotiators" aria-label="협상 상대">
              {odds.squad
                .filter((u, i) => u.member.rank !== "grunt" || i === 0)
                .slice(0, 3)
                .map((u, i) => (
                  <EnemyCard key={`${u.member.id}${i}`} u={u} />
                ))}
            </ul>
          )}
        </>
      )}
      <div className={`claim-dice ${secure ? "with-ring" : ""} ${turnBattle ? "battle" : ""}`}>
        {!turnBattle && <Die phase={phase} face={ourFace} tone="ours" label={`우리 ${signed(odds.mod)}`} won={won} lost={lost} onClick={roll} />}
        {secure && (
          <div
            className={`vs-ring ${won ? "won" : ""} ${lost ? "lost" : ""}`}
            style={{ "--p": `${done ? 100 : chance}%` } as CSSProperties}
          >
            <div>
              {done ? (
                <>
                  <b>{won ? "승리" : "패배"}</b>
                  <span>{result.battle ? `${result.battle.rounds}라운드` : `${result.die + (result.mod ?? 0)} 대 ${result.enemyDie ?? "-"}`}</span>
                </>
              ) : (
                <>
                  <span>{turnBattle ? "예상 승률" : "성공"}</span>
                  <b>{chance}%</b>
                  <span>{turnBattle ? "자동으로 싸우면" : `보정 ${signed(odds.mod)}`}</span>
                </>
              )}
            </div>
          </div>
        )}
        {!turnBattle && <Die phase={phase} face={theirFace} tone="theirs" label="상대" won={false} lost={false} onClick={roll} />}
      </div>
      {secure && phase === "ready" && (
        <ul className="vs-chips" aria-label="걸린 것">
          <li>식량 {odds.team.length * ACTIONS.battleFoodPerPerson}</li>
          <li className="risk">지면 큰 부상</li>
          <li>이기면 자재 +{b.loot}</li>
          {stakesOld && <li>낡은 {facilityName(stakesOld)} 가동</li>}
          {stayed > 0 && <li>원래 주민 {stayed}</li>}
        </ul>
      )}
      {(!secure || done) && <p className="claim-need">{resultLine}</p>}
      {done && afterLine && (
        // 행동대장·두목이 결과 뒤 남기는 한마디
        <div className="claim-after">
          <img src={gangCutout(afterLine.gang, afterLine.member.id)} alt="" />
          <p>
            <b>{afterLine.member.alias ?? afterLine.member.name}</b>
            “{afterLine.text}”
          </p>
        </div>
      )}
      {won && <Fanfare big={result?.die === 20} />}
      {staging && intro && (
        <GangScene
          game={game}
          act={act}
          building={building}
          kind={kind}
          scene={intro}
          onDone={(go) => {
            setStaging(false);
            setIntroDone(true);
            // 장면이 끝나면 전투는 바로 시작하고, 협상은 비교 창으로 돌아온다(주사위를 눌러 굴린다)
            if (!go) onClose();
            else if (turnBattle) startFight();
          }}
        />
      )}
      {fight && (
        <BattleScreen
          allies={fight.sides.allies}
          enemies={fight.sides.enemies}
          seed={fight.seed}
          foe={theirName}
          place={b.name}
          backdrop={battleBackground(b.type, isNightPhase(gamePhase(game)))}
          onFinish={finishFight}
        />
      )}
      {phase === "ready" && (
        <p className="claim-hint">
          {turnBattle
            ? `출전자를 눌러 바꾸기 · 싸우기를 누르면 턴제 전투 · ${BAL.maxRounds}라운드 안에 몰아내야 이겨요`
            : secure
            ? `출전자를 눌러 바꾸기 · ${introDone ? "주사위를 눌러 굴리세요" : "주사위를 눌러도 시작"} · 우리 눈 20 대성공 · 1 대실패 · 같으면 지키는 쪽 승`
            : `${introDone ? "주사위를 눌러 굴리세요 · " : "주사위를 눌러도 시작 · "}우리 눈 20 대성공 · 1 대실패 · 같으면 지키는 쪽 승`}
        </p>
      )}
    </MessageDialog>
  );
}
