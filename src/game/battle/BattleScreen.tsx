// 턴제 전투 화면. 위에 상대(간부는 가운데 크게), 아래에 우리 출전자가 마주 선다.
// 규칙은 src/combat/battle.ts가 정하고, 이 화면은 그 사건(BattleEvent)을 차례로 연출한다.
//
// 연출 등급(영상 연출 기법을 이 게임 톤으로): 평타는 돌진 + 짧은 멈춤(히트스톱) + 흔들림 + 숫자,
// 치명타는 줌인 + 비스듬한 컷인 띠, 쓰러뜨림은 화면 전체 흑백 번쩍, 필살기는 레터박스 + 큰 초상 컷인 + 집중선,
// 상대 간부 특수 기술은 붉은 DANGER 띠 + 기울어진 화면, 우리 편 체력이 바닥이면 가장자리가 붉게 뛴다.
// 동작 줄이기 설정이면 흔들림·번쩍·줌을 끈다(battle.css).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  alive,
  createBattle,
  flee,
  outcomeOf,
  runToEnd,
  step,
  targetsFor,
  unitOf,
  usable,
  type AllyInput,
  type BattleEvent,
  type BattleState,
  type EnemyInput,
  type Unit,
} from "../../combat/battle";
import { CLASS_INFO, POSITION_INFO, type Position, type Skill } from "../../combat/kit";
import { cutoutOf, portraitOf } from "../../roster";
import { gangCutout, gangPortrait } from "../../gangs";
import type { BattleOutcome, Person } from "../../model";
import ResidentPortrait from "../building/ResidentPortrait";
import { josa } from "../../korean";
import { bodyAnim, bodySprite, type Backdrop, type BodyAction } from "./battleArt";
import "./battle.css";

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const REDUCED = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

interface Floater {
  id: number;
  text: string;
  kind: "dmg" | "crit" | "heal" | "shield" | "good" | "bad";
}
interface View {
  hp: number;
  shield: number;
  down: boolean;
}
interface CutIn {
  id: number;
  kind: "crit" | "ultimate" | "danger" | "skill";
  unit: Unit;
  title: string;
  sub: string;
}

const POS_ICON: Record<Position, string> = { tank: "◆", healer: "✚", dealer: "✦" };

function Face({ u, people, big = false }: { u: Unit; people: Map<string, Person>; big?: boolean }) {
  const [tries, setTries] = useState(0);
  const p = u.personId ? people.get(u.personId) : undefined;
  const list = u.side === "ally"
    ? big ? [portraitOf(u.personId!), cutoutOf(u.personId!)] : [cutoutOf(u.personId!), portraitOf(u.personId!)]
    : u.gang && u.memberId
      ? big ? [gangPortrait(u.gang, u.memberId), gangCutout(u.gang, u.memberId)] : [gangCutout(u.gang, u.memberId), gangPortrait(u.gang, u.memberId)]
      : [];
  const src = list.filter(Boolean)[tries] as string | undefined;
  if (src) return <img className="bt-face" src={src} alt="" draggable={false} onError={() => setTries((n) => n + 1)} />;
  if (p)
    return (
      <span className="bt-face svg">
        <ResidentPortrait id={p.id} name={p.name} gender={p.gender} role={p.role} morale={p.morale} injured={false} look={p.look} size={big ? 220 : 120} bare />
      </span>
    );
  // 초상화 없는 수비대: 실루엣
  return (
    <svg className="bt-face silhouette" viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="36" r="17" />
      <path d="M18 100c2-26 15-40 32-40s30 14 32 40z" />
    </svg>
  );
}

/** 서 있는 그림 위에 동작 프레임을 같은 자리·배율로 겹쳐 돌린다(끝나면 서 있는 그림으로) */
function Figure({ u, src, motion, onError }: { u: Unit; src: string; motion?: { action: BodyAction; n: number }; onError: () => void }) {
  const [frame, setFrame] = useState<{ anim: NonNullable<ReturnType<typeof bodyAnim>>; i: number } | null>(null);
  useEffect(() => {
    if (!motion) return;
    const anim = bodyAnim(u, motion.action);
    if (!anim) return;
    if (REDUCED) return;
    const fps = motion.action === "hit" ? 30 : motion.action === "heal" ? 22 : 26;
    let i = 0;
    setFrame({ anim, i });
    const t = window.setInterval(() => {
      i += 1;
      if (i >= anim.frames) {
        window.clearInterval(t);
        setFrame(null);
      } else setFrame({ anim, i });
    }, 1000 / fps);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion?.n]);
  // 미리 받아 두기(처음 휘두를 때 비지 않게)
  useEffect(() => {
    for (const action of ["attack", "hit", "heal"] as const) {
      const anim = bodyAnim(u, action);
      if (anim) for (let i = 0; i < anim.frames; i++) new Image().src = anim.url(i);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <span className="bt-figure">
      <img className="bt-face body" src={src} alt="" draggable={false} onError={onError} style={frame ? { visibility: "hidden" } : undefined} />
      {frame && (
        <img
          className="bt-anim"
          src={frame.anim.url(frame.i)}
          alt=""
          draggable={false}
          style={{
            left: `${frame.anim.left * 100}%`,
            top: `${frame.anim.top * 100}%`,
            width: `${frame.anim.width * 100}%`,
            height: `${frame.anim.height * 100}%`,
          }}
        />
      )}
    </span>
  );
}

function UnitCard({
  u,
  view,
  floaters,
  people,
  acting,
  hit,
  targetable,
  motion,
  onPick,
}: {
  u: Unit;
  view: View;
  floaters: Floater[];
  people: Map<string, Person>;
  acting: boolean;
  hit: "" | "hit" | "crit";
  targetable: boolean;
  motion?: { action: BodyAction; n: number };
  onPick: () => void;
}) {
  const ratio = Math.max(0, view.hp / u.maxHp);
  const shield = Math.min(1, view.shield / u.maxHp);
  const st = u.status;
  const chips = [
    st.taunt > 0 && { t: "도발", good: true },
    st.guard.length > 0 && { t: "방어↑", good: true },
    st.buff.length > 0 && { t: "공격↑", good: true },
    st.regen.length > 0 && { t: "재생", good: true },
    st.weaken.length > 0 && { t: "공격↓", good: false },
    st.expose.length > 0 && { t: "약점", good: false },
    ...st.dot.slice(0, 1).map((d) => ({ t: d.label, good: false })),
    st.stunned && { t: "기절", good: false },
  ].filter(Boolean) as { t: string; good: boolean }[];
  const big = u.rank === "boss" || u.rank === "lieutenant";
  // 전신 그림이 있으면 서 있는 모습(우리 편 뒷모습·상대 앞모습), 없으면 상반신 초상화
  const body = bodySprite(u);
  const [bodyFailed, setBodyFailed] = useState(false);
  const standing = !!body && !bodyFailed;
  return (
    <button
      type="button"
      className={`bt-unit ${u.side} ${standing ? "standing" : ""} ${big ? "leader" : ""} ${u.rank ?? ""} ${acting ? "acting" : ""} ${hit} ${view.down ? "down" : ""} ${targetable ? "targetable" : ""} ${ratio < 0.3 && !view.down ? "low" : ""}`}
      disabled={!targetable}
      onClick={onPick}
      aria-label={`${u.name} 체력 ${Math.round(view.hp)}/${u.maxHp}`}
    >
      <span className="bt-ring" aria-hidden />
      {standing ? (
        <span className="bt-body">
          <Figure u={u} src={body!} motion={motion} onError={() => setBodyFailed(true)} />
        </span>
      ) : (
        <span className="bt-bust">
          <Face u={u} people={people} />
        </span>
      )}
      <span className="bt-plate">
        <span className="bt-name">
          {u.side === "ally" && <i className={`bt-pos ${u.position}`}>{POS_ICON[u.position]}</i>}
          {u.name}
        </span>
        <span className="bt-hp" aria-hidden>
          <i className="fill" style={{ width: `${ratio * 100}%` }} />
          {shield > 0 && <i className="shield" style={{ width: `${shield * 100}%` }} />}
        </span>
        <small>
          {Math.max(0, Math.round(view.hp))}
          {view.shield > 0 ? ` +${Math.round(view.shield)}` : ""}
        </small>
      </span>
      {chips.length > 0 && !view.down && (
        <span className="bt-chips">
          {chips.slice(0, 3).map((c) => (
            <em key={c.t} className={c.good ? "good" : "bad"}>
              {c.t}
            </em>
          ))}
        </span>
      )}
      <span className="bt-floaters" aria-hidden>
        {floaters.map((f) => (
          <b key={f.id} className={f.kind}>
            {f.text}
          </b>
        ))}
      </span>
    </button>
  );
}

export interface BattleScreenProps {
  allies: AllyInput[];
  enemies: EnemyInput[];
  seed: number;
  /** 상대 이름(갱단·세력) */
  foe: string;
  /** 싸우는 곳 */
  place: string;
  /** 건물 종류·시간대에 맞는 배경 그림(없으면 그림 없는 밤거리) */
  backdrop?: Backdrop | null;
  /** 끝(결과) 또는 null(창을 닫음 — 쓰지 않음) */
  onFinish: (outcome: BattleOutcome) => void;
}

export default function BattleScreen({ allies, enemies, seed, foe, place, backdrop, onFinish }: BattleScreenProps) {
  const [backdropOk, setBackdropOk] = useState(!!backdrop);
  // 배경 맞추기: 땅이 무대의 약 56% 높이에 오도록 그림을 키워 아래에 붙이고(위쪽 하늘이 잘림), 그 땅 높이에 상대를 세운다
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null);
  const [artSize, setArtSize] = useState<{ w: number; h: number } | null>(null);
  const people = useMemo(() => new Map(allies.map((a) => [a.person.id, a.person])), [allies]);
  const ref = useRef<BattleState>(createBattle(allies, enemies, seed));
  const [, setTick] = useState(0);
  const rerender = () => setTick((n) => n + 1);
  const battle = ref.current;
  const [views, setViews] = useState<Record<string, View>>(() =>
    Object.fromEntries(battle.units.map((u) => [u.key, { hp: u.hp, shield: u.shield, down: false }])),
  );
  const viewsRef = useRef(views);
  viewsRef.current = views;
  const [floaters, setFloaters] = useState<Record<string, Floater[]>>({});
  const [acting, setActing] = useState<string | null>(null);
  const [hits, setHits] = useState<Record<string, "" | "hit" | "crit">>({});
  // 동작 프레임(공격·피격) 재생 요청. n이 바뀌면 처음부터 다시
  const [motions, setMotions] = useState<Record<string, { action: BodyAction; n: number }>>({});
  const motionN = useRef(1);
  const move = (key: string, action: BodyAction) => {
    const n = motionN.current++;
    setMotions((m) => ({ ...m, [key]: { action, n } }));
    return !!bodyAnim(unitOf(ref.current, key), action);
  };
  const [fx, setFx] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState<{ x: number; y: number; k: number } | null>(null);
  const [cutin, setCutin] = useState<CutIn | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const [roundBanner, setRoundBanner] = useState<number | null>(null);
  const [picked, setPicked] = useState<Skill | null>(null);
  const [auto, setAuto] = useState(false);
  const [fast, setFast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fleeAsk, setFleeAsk] = useState(false);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const fastRef = useRef(fast);
  fastRef.current = fast;
  const skipRef = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setStageSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const unitRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const floatId = useRef(1);

  const wait = (ms: number) => (skipRef.current ? Promise.resolve() : sleep(REDUCED ? ms * 0.5 : fastRef.current ? ms * 0.5 : ms));
  const pulse = async (name: string, ms: number) => {
    setFx((f) => ({ ...f, [name]: true }));
    await wait(ms);
    setFx((f) => ({ ...f, [name]: false }));
  };
  const float = (key: string, text: string, kind: Floater["kind"]) => {
    const id = floatId.current++;
    setFloaters((all) => ({ ...all, [key]: [...(all[key] ?? []), { id, text, kind }] }));
    window.setTimeout(() => setFloaters((all) => ({ ...all, [key]: (all[key] ?? []).filter((f) => f.id !== id) })), 1100);
  };
  const setView = (key: string, change: (v: View) => View) => setViews((all) => ({ ...all, [key]: change(all[key]) }));
  const focus = (key: string, k: number) => {
    const el = unitRefs.current[key],
      stage = stageRef.current;
    if (!el || !stage || REDUCED) return;
    const a = el.getBoundingClientRect(),
      b = stage.getBoundingClientRect();
    setZoom({ x: ((a.left + a.width / 2 - b.left) / b.width) * 100, y: ((a.top + a.height / 2 - b.top) / b.height) * 100, k });
  };
  const sync = () => {
    const s = ref.current;
    setViews(Object.fromEntries(s.units.map((u) => [u.key, { hp: u.hp, shield: u.shield, down: u.hp <= 0 }])));
    rerender();
  };

  /** 사건 목록을 차례로 연출한다 */
  const play = async (events: BattleEvent[]) => {
    const s = ref.current;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (skipRef.current) break;
      if (e.t === "round") {
        setRoundBanner(e.n);
        await wait(520);
        setRoundBanner(null);
      } else if (e.t === "turn") {
        setActing(e.unit);
        if (unitOf(s, e.unit).side === "enemy") await wait(260);
      } else if (e.t === "skip") {
        float(e.unit, "기절 · 차례를 넘김", "bad");
        await wait(520);
      } else if (e.t === "tick") {
        setView(e.unit, (v) => ({ ...v, hp: e.heal ? v.hp + e.amount : v.hp - e.amount }));
        float(e.unit, `${e.label} ${e.heal ? "+" : "-"}${e.amount}`, e.heal ? "heal" : "bad");
        await wait(320);
      } else if (e.t === "act") {
        const u = unitOf(s, e.unit);
        const k = u.skills.find((x) => x.id === e.skill)!;
        setActing(e.unit);
        if (e.ultimate) {
          const danger = u.side === "enemy";
          setCutin({ id: Date.now(), kind: danger ? "danger" : "ultimate", unit: u, title: e.name, sub: danger ? `DANGER · ${u.title} 특수 기술` : `${u.title} · 필살기` });
          setFx((f) => ({ ...f, letterbox: true, lines: true, danger }));
          await wait(danger ? 1050 : 1250);
          setCutin(null);
          await pulse("ink", 110);
          setFx((f) => ({ ...f, lines: false }));
        } else if (k && k.id !== u.skills[0].id) {
          setCaption(`${u.name} · ${e.name}`);
        }
        // 돌진(공격) 또는 제자리 기술
        const attack = k?.effects.some((x) => x.kind === "damage");
        if (attack) {
          // 동작 프레임이 있으면 휘두르는 순간(약 0.3초)에 맞도록 조금 더 기다린다
          const animated = move(e.unit, "attack");
          setFx((f) => ({ ...f, [`dash-${e.unit}`]: true }));
          await wait(animated ? 300 : 180);
        } else if (k && (k.target === "ally" || k.target === "allies") && move(e.unit, "heal")) {
          // 힐러가 아군에게 손을 뻗는 동안 회복 숫자가 뜨게
          await wait(380);
        } else await wait(260);
      } else if (e.t === "hit") {
        const target = unitOf(s, e.target);
        // 히트스톱: 맞는 순간 화면을 잠깐 멈춘다(치명타는 더 길게)
        setFx((f) => ({ ...f, stop: true }));
        await wait(e.crit ? 110 : 40);
        setFx((f) => ({ ...f, stop: false }));
        setHits((h) => ({ ...h, [e.target]: e.crit ? "crit" : "hit" }));
        move(e.target, "hit");
        setView(e.target, (v) => ({ ...v, hp: v.hp - e.amount, shield: Math.max(0, v.shield - e.absorbed) }));
        float(e.target, e.crit ? `치명! ${e.amount}` : `${e.amount}`, e.crit ? "crit" : "dmg");
        if (e.absorbed) float(e.target, `막음 ${e.absorbed}`, "shield");
        if (e.crit) {
          focus(e.target, target.side === "enemy" ? 1.12 : 1.08);
          const from = unitOf(s, e.from);
          if (!cutinBusy(events, i)) setCutin({ id: Date.now(), kind: "crit", unit: from, title: "치명타", sub: from.name });
          void pulse("shakeL", 260);
          await wait(360);
          setCutin((c) => (c?.kind === "crit" ? null : c));
        } else {
          void pulse("shakeS", 160);
          await wait(next(events, i)?.t === "hit" && (next(events, i) as { target?: string }).target === e.target ? 120 : 200);
        }
        setHits((h) => ({ ...h, [e.target]: "" }));
      } else if (e.t === "ko") {
        setView(e.unit, (v) => ({ ...v, hp: 0, shield: 0, down: true }));
        focus(e.unit, 1.1);
        await pulse("ink", 90);
        void pulse("shakeL", 300);
        await wait(380);
      } else if (e.t === "heal") {
        setView(e.target, (v) => ({ ...v, hp: v.hp + e.amount }));
        float(e.target, `+${e.amount}`, "heal");
        setHits((h) => ({ ...h, [e.target]: "" }));
        await wait(260);
      } else if (e.t === "shield") {
        setView(e.target, (v) => ({ ...v, shield: v.shield + e.amount }));
        float(e.target, `보호막 +${e.amount}`, "shield");
        await wait(220);
      } else if (e.t === "status") {
        float(e.target, e.label, e.good ? "good" : "bad");
        await wait(140);
      } else if (e.t === "stun") {
        float(e.target, "기절!", "bad");
        await wait(260);
      } else if (e.t === "end") {
        break;
      }
      // 한 기술이 끝나면 돌진·줌·자막·특수 연출을 되돌린다
      const n = next(events, i);
      if (!n || n.t === "turn" || n.t === "round" || n.t === "end") {
        setFx((f) => ({ ...Object.fromEntries(Object.keys(f).filter((x) => !x.startsWith("dash-")).map((x) => [x, false])), crisis: f.crisis }));
        setZoom(null);
        setCaption(null);
        await wait(160);
      }
    }
    sync();
  };

  /** 전투 진행: 상대 차례·자동이면 계속, 우리 편이 고를 차례면 멈춘다 */
  const run = useCallback(async () => {
    setBusy(true);
    const s = ref.current;
    while (!s.over && !skipRef.current) {
      if (s.waiting && !autoRef.current) break;
      const ev = step(s, { auto: autoRef.current });
      await play(ev);
    }
    if (skipRef.current && !s.over) runToEnd(s);
    sync();
    setActing(s.waiting);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void run();
  }, [run]);
  // 자동을 켜면 기다리던 차례부터 이어 간다
  useEffect(() => {
    if (auto && !busy && ref.current.waiting) void run();
  }, [auto, busy, run]);
  // 우리 편 체력이 바닥이면 위기 연출
  const allyHp = battle.units.filter((u) => u.side === "ally").reduce((n, u) => n + Math.max(0, views[u.key]?.hp ?? 0), 0);
  const allyMax = battle.units.filter((u) => u.side === "ally").reduce((n, u) => n + u.maxHp, 0);
  const crisis = !battle.over && allyHp / Math.max(1, allyMax) < 0.33;

  const waiting = !busy && battle.waiting ? unitOf(battle, battle.waiting) : null;
  const options = waiting ? usable(battle, waiting) : [];
  const targets = waiting && picked ? targetsFor(battle, waiting, picked) : [];
  const choose = async (skill: Skill, target: string | null) => {
    if (!waiting) return;
    setPicked(null);
    setBusy(true);
    const ev = step(ref.current, { choice: { skill: skill.id, target } });
    await play(ev);
    void run();
  };
  const pickSkill = (k: Skill) => {
    if (!waiting) return;
    if (picked?.id === k.id) return setPicked(null);
    const pool = targetsFor(battle, waiting, k);
    if (k.target === "enemy" || k.target === "ally") {
      if (pool.length === 1) return void choose(k, pool[0].key);
      return setPicked(k);
    }
    void choose(k, null);
  };
  const skipAll = () => {
    skipRef.current = true;
    setPicked(null);
    if (!busy) {
      runToEnd(ref.current);
      sync();
    }
  };
  const doFlee = () => {
    if (!fleeAsk) {
      setFleeAsk(true);
      window.setTimeout(() => setFleeAsk(false), 3000);
      return;
    }
    skipRef.current = true;
    flee(ref.current);
    sync();
  };

  const enemiesU = battle.units.filter((u) => u.side === "enemy");
  const alliesU = battle.units.filter((u) => u.side === "ally");
  // 간부를 가운데에
  const enemyOrder = [...enemiesU].sort((a, b) => rankOrder(a) - rankOrder(b));
  const mid = Math.floor(enemyOrder.length / 2);
  const leaderFirst = enemyOrder.filter((u) => u.rank === "boss" || u.rank === "lieutenant");
  const rest = enemyOrder.filter((u) => !(u.rank === "boss" || u.rank === "lieutenant"));
  const arranged: Unit[] = [];
  rest.forEach((u, i) => (i % 2 ? arranged.push(u) : arranged.unshift(u)));
  arranged.splice(Math.min(arranged.length, Math.max(0, mid - Math.floor(leaderFirst.length / 2))), 0, ...leaderFirst);
  const over = battle.over && !busy;
  const won = battle.over === "won";
  const ultReady = battle.gauge.ally >= 100;
  const enemyGauge = alive(battle, "enemy").some((u) => u.skills.some((k) => k.ultimate));

  const fit = (() => {
    if (!backdrop || !backdropOk || !stageSize || !artSize || !stageSize.h) return null;
    const { w: W, h: H } = stageSize,
      { w: iw, h: ih } = artSize,
      cover = Math.max(W / iw, H / ih),
      target = H * 0.56,
      scale = Math.min(cover * 1.75, Math.max(cover, (H - target) / (ih * (1 - backdrop.ground)))),
      dw = iw * scale,
      dh = ih * scale;
    return { left: (W - dw) / 2, top: H - dh, width: dw, height: dh, ground: H - dh * (1 - backdrop.ground) + H * 0.015 };
  })();
  const rootClass = [
    "bt-root",
    backdrop && backdropOk && (backdrop.night ? "tod-night" : "tod-day"),
    fit && "grounded",
    backdrop && backdropOk && "has-art",
    fx.shakeS && "shake-s",
    fx.shakeL && "shake-l",
    fx.ink && "ink",
    fx.stop && "stop",
    fx.letterbox && "letterbox",
    fx.danger && "danger",
    fx.lines && "lines",
    crisis && "crisis",
    zoom && "zoomed",
    picked && "targeting",
  ]
    .filter(Boolean)
    .join(" ");
  const worldStyle = {
    ...(zoom ? { "--zx": `${zoom.x}%`, "--zy": `${zoom.y}%`, "--zk": zoom.k } : {}),
    ...(fit ? { "--ground-y": `${fit.ground}px` } : {}),
  } as CSSProperties;

  return createPortal(
    <div className={rootClass} role="dialog" aria-modal="true" aria-label={`${place} 전투`}>
      {backdrop && backdropOk && <img className="bt-fill" src={backdrop.url} alt="" aria-hidden draggable={false} />}
      <div className="bt-world" ref={stageRef} style={worldStyle}>
        <div className="bt-bg" aria-hidden>
          {backdrop && backdropOk ? (
            <>
              <img
                className={`art ${fit ? "fitted" : ""}`}
                src={backdrop.url}
                alt=""
                draggable={false}
                onLoad={(e) => setArtSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                onError={() => setBackdropOk(false)}
                style={fit ? { left: fit.left, top: fit.top, width: fit.width, height: fit.height } : undefined}
              />
              <i className="shade" />
            </>
          ) : (
            <>
              <i className="sky" />
              <i className="signs" />
              <i className="floor" />
            </>
          )}
        </div>
        <div className="bt-field enemies">
          {arranged.map((u) => (
            <div key={u.key} ref={(el) => { unitRefs.current[u.key] = el; }} className={`bt-slot ${fx[`dash-${u.key}`] ? "dash" : ""}`}>
              <UnitCard
                u={u}
                view={views[u.key]}
                floaters={floaters[u.key] ?? []}
                people={people}
                acting={acting === u.key}
                hit={hits[u.key] ?? ""}
                targetable={!!picked && targets.some((t) => t.key === u.key)}
                motion={motions[u.key]}
                onPick={() => picked && void choose(picked, u.key)}
              />
            </div>
          ))}
        </div>
        <div className="bt-caption" aria-live="polite">
          {caption && <span key={caption}>{caption}</span>}
        </div>
        <div className="bt-field allies">
          {alliesU.map((u) => (
            <div key={u.key} ref={(el) => { unitRefs.current[u.key] = el; }} className={`bt-slot ${fx[`dash-${u.key}`] ? "dash" : ""}`}>
              <UnitCard
                u={u}
                view={views[u.key]}
                floaters={floaters[u.key] ?? []}
                people={people}
                acting={acting === u.key}
                hit={hits[u.key] ?? ""}
                targetable={!!picked && targets.some((t) => t.key === u.key)}
                motion={motions[u.key]}
                onPick={() => picked && void choose(picked, u.key)}
              />
            </div>
          ))}
        </div>
      </div>
      <i className="bt-lines" aria-hidden />
      <i className="bt-vignette" aria-hidden />
      <i className="bt-bar top" aria-hidden />
      <i className="bt-bar bottom" aria-hidden />
      {roundBanner && (
        <div className="bt-round" key={roundBanner}>
          <small>ROUND</small>
          <b>{roundBanner}</b>
          <span>/ {battle.maxRounds}</span>
        </div>
      )}
      {cutin && (
        <div className={`bt-cutin ${cutin.kind}`} key={cutin.id}>
          <div className="band">
            <span className="portrait">
              <Face u={cutin.unit} people={people} big />
            </span>
            <span className="words">
              <small>{cutin.sub}</small>
              <b>{cutin.title}</b>
            </span>
          </div>
        </div>
      )}
      <header className="bt-hud">
        <div className="bt-title">
          <b>{place}</b>
          <small>
            {foe} · {battle.round > 0 ? `${battle.round}/${battle.maxRounds}라운드` : "대치"}
          </small>
        </div>
        <div className="bt-gauges">
          <span className={`bt-gauge ally ${ultReady ? "full" : ""}`} title="우리 기세: 차면 필살기">
            <i style={{ width: `${battle.gauge.ally}%` }} />
            <em>기세</em>
          </span>
          {enemyGauge && (
            <span className={`bt-gauge enemy ${battle.gauge.enemy >= 100 ? "full" : ""}`} title="상대 기세: 차면 간부가 특수 기술">
              <i style={{ width: `${battle.gauge.enemy}%` }} />
              <em>상대</em>
            </span>
          )}
        </div>
        <div className="bt-tools">
          <button type="button" aria-pressed={auto} className={auto ? "on" : ""} onClick={() => setAuto((v) => !v)}>
            자동
          </button>
          <button type="button" aria-pressed={fast} className={fast ? "on" : ""} onClick={() => setFast((v) => !v)}>
            ×2
          </button>
          <button type="button" onClick={skipAll} disabled={!!battle.over}>
            건너뛰기
          </button>
          <button type="button" className={fleeAsk ? "warn" : ""} onClick={doFlee} disabled={!!battle.over}>
            {fleeAsk ? "정말?" : "물러나기"}
          </button>
        </div>
      </header>
      {waiting && !over && (
        <div className="bt-commands">
          <div className="bt-actor">
            <b>{waiting.name}</b>
            <span title={waiting.cls ? (CLASS_INFO[waiting.cls].passive ?? "") : ""}>
              {waiting.title} · {waiting.cls ? CLASS_INFO[waiting.cls].name : ""} · {POSITION_INFO[waiting.position].name}
            </span>
            {waiting.cls && CLASS_INFO[waiting.cls].passive && <em className="bt-passive">{CLASS_INFO[waiting.cls].passive}</em>}
            {waiting.item && (
              <small title={waiting.item.desc}>
                {waiting.item.name} · {waiting.item.desc}
              </small>
            )}
          </div>
          <div className="bt-skills">
            {waiting.skills.map((k) => {
              const ok = options.some((o) => o.id === k.id);
              const cd = waiting.cd[k.id] ?? 0;
              return (
                <button
                  key={k.id}
                  type="button"
                  className={`bt-skill ${k.ultimate ? "ult" : ""} ${picked?.id === k.id ? "picked" : ""} ${k.ultimate && ultReady ? "ready" : ""}`}
                  disabled={!ok}
                  onClick={() => pickSkill(k)}
                  title={k.desc}
                >
                  <b>{k.name}</b>
                  <small>{k.ultimate ? (ultReady ? "필살기 · 준비됨" : `필살기 · 기세 ${Math.floor(battle.gauge.ally)}`) : !ok && cd > 0 ? `${cd}턴 뒤` : k.desc}</small>
                </button>
              );
            })}
          </div>
          <p className="bt-hint">{picked ? `${picked.name}: ${picked.target === "ally" ? "아군" : "상대"}를 누르세요 · 기술을 다시 누르면 취소` : "기술을 고르세요 · 자동을 켜면 알아서 싸워요"}</p>
        </div>
      )}
      {over && (
        <div className={`bt-end ${won ? "won" : "lost"}`}>
          <b>{won ? "승리" : battle.over === "fled" ? "물러남" : "패배"}</b>
          <span>
            {won
              ? `${battle.round}라운드 만에 ${josa(foe, "을", "를")} 몰아냈습니다`
              : battle.over === "fled"
                ? "출전자들이 다친 채 물러납니다"
                : battle.round >= battle.maxRounds && alive(battle, "ally").length
                  ? "버티는 상대를 끝내 몰아내지 못했습니다"
                  : "출전자들이 모두 쓰러졌습니다"}
          </span>
          <button type="button" className="primary-button" onClick={() => onFinish(outcomeOf(battle))}>
            계속
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}

const rankOrder = (u: Unit) => (u.rank === "boss" ? 0 : u.rank === "lieutenant" ? 1 : 2);
const next = (events: BattleEvent[], i: number) => events[i + 1];
/** 필살기 컷인이 떠 있는 기술이면 치명타 띠를 겹치지 않는다 */
function cutinBusy(events: BattleEvent[], i: number) {
  for (let j = i; j >= 0; j--) {
    const e = events[j];
    if (e.t === "act") return e.ultimate;
  }
  return false;
}
