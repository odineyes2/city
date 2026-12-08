// PC 대열 전투 화면(2026-12-08, 다키스트 던전식 4:4 대열 · 어두운 전투 톤). 휴대폰은 주사위 판정(ClaimCheck).
// 규칙은 src/combat/battle.ts가 정하고, 이 화면은 그 사건(BattleEvent)을 차례로 연출한다.
// 화면은 1600×900 논리 크기의 무대를 창에 맞춰 줄이고 늘린다. 우리 편은 가운데에서 왼쪽으로 자리 1→4,
// 상대는 오른쪽으로 1→4. 인물은 대기 동작이 계속 돌고, 공격·피격·회복 때 동작 프레임으로 바뀐다.
// 연출: 근접은 돌진+베기 호, 원거리는 총알 궤적, 맞으면 붉은 번쩍·불꽃·밀림, 치명타는 위아래 검은 띠+확대+
// 나머지 어둡게, 필살기는 띠에 기술 이름, 상대 간부 특수 기술은 붉은 DANGER. 동작 줄이기 설정이면 흔들림·확대를 끈다.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  alive,
  createBattle,
  flee,
  inPosition,
  MOVE_BACK,
  MOVE_FRONT,
  moves,
  outcomeOf,
  PASS,
  rankOf,
  runToEnd,
  skillRanks,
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
import { CLASS_INFO, POSITION_INFO, RANGE_RANKS, type Skill } from "../../combat/kit";
import { cutoutOf, portraitOf } from "../../roster";
import { gangCutout, gangPortrait } from "../../gangs";
import type { BattleOutcome } from "../../model";
import { josa } from "../../korean";
import { spriteOf, type Backdrop, type BodyAction, type Sprite } from "./battleArt";
import "./battle.css";

const W = 1600,
  H = 900,
  GROUND = 690,
  FOOT = 35;
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const REDUCED = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const xOf = (u: Unit, rank: number) => (u.side === "ally" ? 655 - (rank - 1) * 150 : 945 + (rank - 1) * 150);

interface Floater {
  id: number;
  text: string;
  sub?: string;
  kind: "dmg" | "crit" | "heal" | "shield" | "good" | "bad";
}
interface View {
  hp: number;
  shield: number;
  down: boolean;
}

// ---------- 그림 ----------
function portraitList(u: Unit) {
  if (u.side === "ally" && u.personId) return [portraitOf(u.personId), cutoutOf(u.personId)];
  if (u.gang && u.memberId) return [gangPortrait(u.gang, u.memberId), gangCutout(u.gang, u.memberId)];
  return [];
}
function Portrait({ u, className }: { u: Unit; className?: string }) {
  const [tries, setTries] = useState(0);
  const src = portraitList(u).filter(Boolean)[tries] as string | undefined;
  if (src) return <img className={className} src={src} alt="" draggable={false} onError={() => setTries((n) => n + 1)} />;
  return (
    <svg className={`${className ?? ""} rk-silhouette`} viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="36" r="17" />
      <path d="M18 100c2-26 15-40 32-40s30 14 32 40z" />
    </svg>
  );
}

/** 대기 동작을 돌리다가 motion이 오면 그 동작을 한 번 돌리고 대기로 돌아간다 */
function Body({ sprite, motion, still }: { sprite: Sprite; motion?: { action: BodyAction; n: number; fps: number }; still: boolean }) {
  const [src, setSrc] = useState(sprite.url("idle", 0));
  const acting = useRef(false);
  useEffect(() => {
    for (const a of Object.keys(sprite.anims) as BodyAction[]) for (let i = 0; i < (sprite.anims[a]?.frames ?? 0); i++) new Image().src = sprite.url(a, i);
  }, [sprite]);
  // 대기: 9fps, 사람마다 시작 장을 달리해 같이 숨 쉬지 않게
  useEffect(() => {
    const idle = sprite.anims.idle!;
    if (still || REDUCED) return;
    let i = Math.floor(Math.random() * idle.frames);
    const t = window.setInterval(() => {
      if (acting.current) return;
      i = (i + 1) % idle.frames;
      setSrc(sprite.url("idle", i));
    }, 1000 / 9);
    return () => window.clearInterval(t);
  }, [sprite, still]);
  useEffect(() => {
    if (!motion) return;
    const anim = sprite.anims[motion.action];
    if (!anim) return;
    acting.current = true;
    let i = 0;
    setSrc(sprite.url(motion.action, 0));
    const t = window.setInterval(() => {
      i += 1;
      if (i >= anim.frames) {
        window.clearInterval(t);
        acting.current = false;
        setSrc(sprite.url("idle", 0));
      } else setSrc(sprite.url(motion.action, i));
    }, 1000 / motion.fps);
    return () => {
      window.clearInterval(t);
      acting.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion?.n]);
  return <img className="rk-sprite" src={src} alt="" draggable={false} />;
}

// ---------- 효과(캔버스) ----------
type Part = { t: number; life: number; draw: (p: Part) => void; [k: string]: unknown };
function useFx() {
  const ref = useRef<HTMLCanvasElement>(null);
  const parts = useRef<Part[]>([]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const cx = ref.current?.getContext("2d");
      if (cx) {
        cx.clearRect(0, 0, W, H);
        const list = parts.current;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.t++;
          if (p.t > p.life) list.splice(i, 1);
          else if (p.t >= 0) p.draw(p);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const ctx = () => ref.current!.getContext("2d")!;
  const add = (life: number, draw: (p: Part) => void, o: Record<string, unknown> = {}) => parts.current.push({ t: 0, life, draw, ...o });
  const fx = {
    sparks(x: number, y: number, color: string, n = 16, speed = 11, dir = 0, spread = 1.4) {
      for (let i = 0; i < n; i++) {
        const a = dir + (Math.random() - 0.5) * spread,
          s = speed * (0.5 + Math.random());
        add(10 + Math.random() * 10, (p) => {
          const c = ctx();
          (p.x as number) += p.vx as number;
          (p.y as number) += p.vy as number;
          (p.vy as number) += 0.5;
          (p.vx as number) *= 0.9;
          c.globalAlpha = 1 - p.t / p.life;
          c.strokeStyle = color;
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(p.x as number, p.y as number);
          c.lineTo((p.x as number) - (p.vx as number) * 1.8, (p.y as number) - (p.vy as number) * 1.8);
          c.stroke();
          c.globalAlpha = 1;
        }, { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s });
      }
    },
    blood(x: number, y: number, dir = 0, n = 12) {
      for (let i = 0; i < n; i++) {
        const a = dir + (Math.random() - 0.5) * 1.2,
          s = 4 + Math.random() * 7,
          r = 1.5 + Math.random() * 3;
        add(22 + Math.random() * 12, (p) => {
          const c = ctx();
          (p.x as number) += p.vx as number;
          (p.y as number) += p.vy as number;
          (p.vy as number) += 0.45;
          c.globalAlpha = 1 - p.t / p.life;
          c.fillStyle = "#8e1424";
          c.beginPath();
          c.arc(p.x as number, p.y as number, r, 0, 7);
          c.fill();
          c.globalAlpha = 1;
        }, { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2 });
      }
    },
    impact(x: number, y: number, color = "#f1e6cf", r = 60) {
      add(8, (p) => {
        const c = ctx(),
          k = p.t / p.life;
        c.save();
        c.translate(x, y);
        c.globalAlpha = 1 - k;
        c.fillStyle = "#fff";
        for (let i = 0; i < 6; i++) {
          c.rotate(Math.PI / 3 + 0.2);
          c.beginPath();
          c.moveTo(0, -3);
          c.lineTo(r * (1.2 - k * 0.4), 0);
          c.lineTo(0, 3);
          c.fill();
        }
        c.restore();
        c.globalAlpha = 1;
      });
      add(12, (p) => {
        const c = ctx(),
          k = p.t / p.life;
        c.globalAlpha = (1 - k) * 0.9;
        c.strokeStyle = color;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(x, y, r * (0.3 + k * 0.9), 0, 7);
        c.stroke();
        c.globalAlpha = 1;
      });
    },
    slash(x: number, y: number, color: string, flip: number, size = 110) {
      add(9, (p) => {
        const c = ctx(),
          k = p.t / p.life;
        c.save();
        c.translate(x, y);
        c.scale(flip, 1);
        c.rotate(-0.35);
        const a0 = -1.5,
          a1 = a0 + Math.min(1, k * 3) * 2.6;
        c.globalAlpha = 1 - Math.max(0, k - 0.35) / 0.65;
        c.strokeStyle = color;
        c.lineWidth = 9 * (1 - k) + 1;
        c.beginPath();
        c.arc(0, 0, size, a0, a1);
        c.stroke();
        c.strokeStyle = "#fff";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(0, 0, size - 4, a0 + 0.3, a1);
        c.stroke();
        c.restore();
        c.globalAlpha = 1;
      });
    },
    tracer(x1: number, y1: number, x2: number, y2: number) {
      add(5, (p) => {
        const c = ctx();
        c.globalAlpha = 1 - p.t / p.life;
        c.strokeStyle = "#ffe2a8";
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
        c.globalAlpha = 1;
      });
      add(4, (p) => {
        const c = ctx();
        c.globalAlpha = 1 - p.t / p.life;
        c.fillStyle = "#fff0c8";
        c.beginPath();
        c.arc(x1, y1, 14, 0, 7);
        c.fill();
        c.globalAlpha = 1;
      });
    },
    rings(x: number, y: number, color: string, flip: number) {
      for (let i = 0; i < 4; i++)
        add(30, (p) => {
          const c = ctx(),
            k = p.t / p.life;
          c.globalAlpha = (1 - k) * 0.8;
          c.strokeStyle = color;
          c.lineWidth = 3;
          c.beginPath();
          const a = flip > 0 ? -0.3 : Math.PI * 0.7;
          c.ellipse(x, y, 30 + k * 560, 20 + k * 160, 0, a, a + Math.PI * 0.6);
          c.stroke();
          c.globalAlpha = 1;
        }, { t: -i * 6 });
    },
    heal(x: number, y: number) {
      add(36, (p) => {
        const c = ctx(),
          k = p.t / p.life;
        c.globalAlpha = (1 - k) * 0.55;
        const g = c.createRadialGradient(x, y, 0, x, y, 100);
        g.addColorStop(0, "rgba(111,211,160,.8)");
        g.addColorStop(1, "rgba(111,211,160,0)");
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(x, y, 100, 32, 0, 0, 7);
        c.fill();
        c.globalAlpha = 1;
      });
      for (let i = 0; i < 14; i++)
        add(46, (p) => {
          const c = ctx();
          (p.y as number) -= p.v as number;
          c.globalAlpha = (1 - p.t / p.life) * 0.9;
          c.fillStyle = "#bfeed5";
          c.fillRect(p.x as number, p.y as number, 2, 7);
          c.globalAlpha = 1;
        }, { x: x - 70 + Math.random() * 140, y: y - Math.random() * 20, v: 1.5 + Math.random() * 2, t: -Math.random() * 12 });
    },
    glow(x: number, y: number, color: string) {
      add(30, (p) => {
        const c = ctx(),
          k = p.t / p.life;
        c.globalAlpha = (1 - k) * 0.6;
        c.strokeStyle = color;
        c.lineWidth = 3;
        c.beginPath();
        c.ellipse(x, y, 70 + k * 30, 22 + k * 8, 0, 0, 7);
        c.stroke();
        c.globalAlpha = 1;
      });
    },
  };
  return { ref, fx };
}

// ---------- 기술 아이콘 ----------
function iconOf(k: Skill) {
  if (k.ultimate) return "✸";
  const kinds = k.effects.map((e) => e.kind);
  if (kinds.includes("heal") || kinds.includes("regen")) return "✚";
  if (kinds.includes("taunt")) return "◈";
  if (kinds.includes("shield") || kinds.includes("guard")) return "⛨";
  if (kinds.includes("buff")) return "▲";
  if (kinds.includes("stun")) return "✦";
  if (kinds.includes("dot")) return "☣";
  if (kinds.includes("weaken") || kinds.includes("expose")) return "▼";
  return k.target === "enemies" ? "✺" : "⚔";
}
function Dots({ ranks, kind, reverse }: { ranks: number[]; kind: "use" | "reach"; reverse?: boolean }) {
  const list = [1, 2, 3, 4];
  return (
    <span className={`rk-dots ${kind}`}>
      {(reverse ? [...list].reverse() : list).map((r) => (
        <i key={r} className={ranks.includes(r) ? "on" : ""} />
      ))}
    </span>
  );
}

// ---------- 화면 ----------
export interface BattleScreenProps {
  allies: AllyInput[];
  enemies: EnemyInput[];
  seed: number;
  /** 상대 이름(갱단·세력) */
  foe: string;
  /** 싸우는 곳 */
  place: string;
  /** 건물 종류·시간대에 맞는 배경 그림(없으면 어두운 무대) */
  backdrop?: Backdrop | null;
  onFinish: (outcome: BattleOutcome) => void;
}

export default function BattleScreen({ allies, enemies, seed, foe, place, backdrop, onFinish }: BattleScreenProps) {
  const ref = useRef<BattleState>(createBattle(allies, enemies, seed));
  const battle = ref.current;
  const [, setTick] = useState(0);
  const rerender = () => setTick((n) => n + 1);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  const sprites = useMemo(() => Object.fromEntries(battle.units.map((u) => [u.key, spriteOf(u)])), [battle]);
  const [views, setViews] = useState<Record<string, View>>(() => Object.fromEntries(battle.units.map((u) => [u.key, { hp: u.hp, shield: u.shield, down: false }])));
  const [floaters, setFloaters] = useState<Record<string, Floater[]>>({});
  const [acting, setActing] = useState<string | null>(null);
  const [motions, setMotions] = useState<Record<string, { action: BodyAction; n: number; fps: number }>>({});
  const [offset, setOffset] = useState<Record<string, number>>({});
  const [flash, setFlash] = useState<Record<string, boolean>>({});
  const [focus, setFocus] = useState<{ keys: string[]; x: number } | null>(null);
  const [band, setBand] = useState<{ id: number; kind: "crit" | "ultimate" | "danger"; text: string } | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const [shake, setShake] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [whiteout, setWhiteout] = useState(0);
  const [redout, setRedout] = useState(0);
  const [picked, setPicked] = useState<Skill | null>(null);
  const [hover, setHover] = useState<Skill | null>(null);
  const [auto, setAuto] = useState(false);
  const [fast, setFast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fleeAsk, setFleeAsk] = useState(false);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const fastRef = useRef(fast);
  fastRef.current = fast;
  const skipRef = useRef(false);
  const motionN = useRef(1);
  const floatId = useRef(1);
  const { ref: canvasRef, fx } = useFx();

  const wait = (ms: number) => (skipRef.current ? Promise.resolve() : sleep(fastRef.current ? ms * 0.5 : ms));
  const setView = (key: string, change: (v: View) => View) => setViews((all) => ({ ...all, [key]: change(all[key]) }));
  const float = (key: string, text: string, kind: Floater["kind"], sub?: string) => {
    const id = floatId.current++;
    setFloaters((all) => ({ ...all, [key]: [...(all[key] ?? []), { id, text, kind, sub }] }));
    window.setTimeout(() => setFloaters((all) => ({ ...all, [key]: (all[key] ?? []).filter((f) => f.id !== id) })), 1300);
  };
  const motion = (key: string, action: BodyAction, fps: number) => {
    const sp = sprites[key];
    if (!sp?.anims[action]) return 0;
    setMotions((m) => ({ ...m, [key]: { action, n: motionN.current++, fps } }));
    return ((sp.anims[action]!.impact ?? 5) / fps) * 1000;
  };
  const doShake = async (power: number, ms: number) => {
    if (REDUCED) return;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      const k = 1 - (performance.now() - t0) / ms;
      setShake({ x: (Math.random() - 0.5) * power * k, y: (Math.random() - 0.5) * power * k });
      await sleep(16);
    }
    setShake({ x: 0, y: 0 });
  };
  const pulse = (set: (n: number) => void, a: number) => {
    set(a);
    window.setTimeout(() => set(0), 40);
  };
  const sync = () => {
    const s = ref.current;
    setViews(Object.fromEntries(s.units.map((u) => [u.key, { hp: u.hp, shield: u.shield, down: u.hp <= 0 }])));
    rerender();
  };
  // 화면 자리(살아 있는 사람은 지금 자리, 쓰러진 사람은 쓰러진 자리에 남는다)
  const lastX = useRef<Record<string, number>>({});
  const posX = (u: Unit) => {
    const r = rankOf(ref.current, u);
    if (r) lastX.current[u.key] = xOf(u, r);
    return lastX.current[u.key] ?? xOf(u, u.slot);
  };
  const torso = (u: Unit) => [posX(u) + (u.side === "enemy" ? -10 : 10), GROUND - 210] as const;

  /** 사건 목록을 차례로 연출한다 */
  const play = async (events: BattleEvent[]) => {
    const s = ref.current;
    let attacker: Unit | null = null;
    let critSeen = false;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (skipRef.current) break;
      if (e.t === "round") {
        setCaption(`${e.n} / ${s.maxRounds} 라운드`);
        await wait(450);
        setCaption(null);
      } else if (e.t === "turn") {
        setActing(e.unit);
        rerender();
        await wait(unitOf(s, e.unit).side === "enemy" ? 380 : 120);
      } else if (e.t === "skip") {
        float(e.unit, "기절", "bad", "차례를 넘김");
        await wait(560);
      } else if (e.t === "pass") {
        float(e.unit, "닿는 상대가 없다", "bad");
        await wait(520);
      } else if (e.t === "move") {
        const u = unitOf(s, e.unit);
        setCaption(`${u.name} · ${e.dir < 0 ? "앞으로" : "뒤로"} 자리 바꾸기`);
        rerender();
        await wait(520);
        setCaption(null);
      } else if (e.t === "tick") {
        setView(e.unit, (v) => ({ ...v, hp: e.heal ? v.hp + e.amount : v.hp - e.amount }));
        float(e.unit, `${e.heal ? "+" : "-"}${e.amount}`, e.heal ? "heal" : "bad", e.label);
        await wait(360);
      } else if (e.t === "act") {
        const u = unitOf(s, e.unit);
        attacker = u;
        critSeen = false;
        const k = u.skills.find((x) => x.id === e.skill)!;
        setActing(e.unit);
        if (e.ultimate) {
          const danger = u.side === "enemy";
          setBand({ id: Date.now(), kind: danger ? "danger" : "ultimate", text: danger ? `DANGER · ${e.name}` : e.name });
          pulse(setRedout, danger ? 1 : 0);
          await wait(900);
        } else setCaption(`${u.name} · ${e.name}`);
        const damaging = k.effects.some((x) => x.kind === "damage");
        const targets = e.targets.map((t) => unitOf(s, t));
        if (damaging && targets.length) {
          const first = targets[0];
          const melee = u.range === "melee" && targets.length === 1;
          if (melee && first.side !== u.side) {
            // 돌진: 상대 앞까지
            const dir = u.side === "ally" ? 1 : -1;
            setOffset((o) => ({ ...o, [u.key]: posX(first) - posX(u) - dir * 200 }));
            await wait(150);
          }
          const impactMs = motion(e.unit, "attack", 24);
          await wait(impactMs || 220);
        } else if (k.target === "ally" || k.target === "allies") {
          const ms = motion(e.unit, "heal", 20) || motion(e.unit, "attack", 22);
          await wait(ms || 260);
        } else {
          fx.glow(posX(u), GROUND - 6, u.side === "ally" ? "rgba(201,164,92,.9)" : "rgba(194,38,59,.9)");
          await wait(260);
        }
        if (e.ultimate && u.skills.find((x) => x.id === e.skill)?.target === "enemies") {
          const [x, y] = torso(u);
          fx.rings(x + (u.side === "ally" ? 90 : -90), y - 80, u.side === "ally" ? "#c9a45c" : "#c2263b", u.side === "ally" ? 1 : -1);
          void doShake(6, 420);
        }
      } else if (e.t === "hit") {
        const target = unitOf(s, e.target);
        const from = unitOf(s, e.from);
        const [x, y] = torso(target);
        const dir = from.side === "ally" ? 1 : -1;
        if (e.crit && !critSeen && !REDUCED) {
          critSeen = true;
          setFocus({ keys: [from.key, target.key], x: (posX(from) + posX(target)) / 2 });
          setBand({ id: Date.now(), kind: "crit", text: "CRITICAL" });
          await wait(240);
        }
        if (from.range === "ranged" && !(attacker && attacker.range === "melee")) fx.tracer(posX(from) + dir * 120, GROUND - 270, x, y);
        else if (from.range === "melee") fx.slash(x - dir * 30, y, "#d9cfbb", dir);
        fx.impact(x, y, e.crit ? "#ff4b5e" : "#d9cfbb", e.crit ? 70 : 50);
        fx.sparks(x, y, "#f1e6cf", e.crit ? 18 : 12, e.crit ? 12 : 9, dir > 0 ? 0 : Math.PI, 1.3);
        if (e.amount > 0) fx.blood(x, y, dir > 0 ? 0.2 : Math.PI - 0.2, e.crit ? 16 : 8);
        if (e.crit) {
          pulse(setWhiteout, 0.3);
          pulse(setRedout, 1);
        }
        await wait(e.crit ? 130 : 60);
        void doShake(e.crit ? 18 : 9, e.crit ? 200 : 150);
        setView(e.target, (v) => ({ ...v, hp: v.hp - e.amount, shield: Math.max(0, v.shield - e.absorbed) }));
        float(e.target, `${e.amount}`, e.crit ? "crit" : "dmg", e.crit ? "치명" : undefined);
        if (e.absorbed) float(e.target, `${e.absorbed}`, "shield", "막음");
        motion(e.target, "hit", 30);
        setFlash((f) => ({ ...f, [e.target]: true }));
        setOffset((o) => ({ ...o, [e.target]: (o[e.target] ?? 0) + dir * 30 }));
        await wait(80);
        setFlash((f) => ({ ...f, [e.target]: false }));
        setOffset((o) => ({ ...o, [e.target]: 0 }));
        await wait(next(events, i)?.t === "hit" ? 140 : 260);
      } else if (e.t === "ko") {
        setView(e.unit, (v) => ({ ...v, hp: 0, shield: 0, down: true }));
        float(e.unit, "쓰러짐", "bad");
        void doShake(10, 260);
        await wait(520);
        rerender();
      } else if (e.t === "heal") {
        const t = unitOf(s, e.target);
        fx.heal(posX(t), GROUND - 6);
        setView(e.target, (v) => ({ ...v, hp: v.hp + e.amount }));
        float(e.target, `+${e.amount}`, "heal");
        await wait(220);
      } else if (e.t === "shield") {
        const t = unitOf(s, e.target);
        fx.glow(posX(t), GROUND - 6, "rgba(183,198,214,.9)");
        setView(e.target, (v) => ({ ...v, shield: v.shield + e.amount }));
        float(e.target, `+${e.amount}`, "shield", "보호막");
        await wait(200);
      } else if (e.t === "status") {
        float(e.target, e.label, e.good ? "good" : "bad");
        await wait(150);
      } else if (e.t === "stun") {
        float(e.target, "기절!", "bad");
        await wait(280);
      } else if (e.t === "end") {
        break;
      }
      // 한 기술이 끝나면 돌진·확대·띠를 되돌린다
      const n = next(events, i);
      if (!n || n.t === "turn" || n.t === "round" || n.t === "end") {
        setOffset({});
        setFocus(null);
        setBand(null);
        setCaption(null);
        await wait(200);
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
      await play(step(s, { auto: autoRef.current }));
    }
    if (skipRef.current && !s.over) runToEnd(s);
    sync();
    setActing(s.waiting);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void run(), 600);
    return () => window.clearTimeout(t);
  }, [run]);
  useEffect(() => {
    if (auto && !busy && ref.current.waiting) void run();
  }, [auto, busy, run]);

  const waiting = !busy && battle.waiting ? unitOf(battle, battle.waiting) : null;
  const options = waiting ? usable(battle, waiting) : [];
  const targets = waiting && picked ? targetsFor(battle, waiting, picked) : [];
  const choose = async (skill: string, target: string | null) => {
    if (!waiting) return;
    setPicked(null);
    setBusy(true);
    await play(step(ref.current, { choice: { skill, target } }));
    void run();
  };
  const pickSkill = (k: Skill) => {
    if (!waiting || !options.some((o) => o.id === k.id)) return;
    if (picked?.id === k.id) return setPicked(null);
    const pool = targetsFor(battle, waiting, k);
    if (k.target === "enemy" || k.target === "ally") {
      if (pool.length === 1) return void choose(k.id, pool[0].key);
      return setPicked(k);
    }
    void choose(k.id, null);
  };
  // 키보드: 1~4 기술, Esc 취소
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (!waiting) return;
      if (ev.key === "Escape") setPicked(null);
      const n = Number(ev.key);
      if (n >= 1 && n <= waiting.skills.length) pickSkill(waiting.skills[n - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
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

  const over = battle.over && !busy;
  const won = battle.over === "won";
  const enemyGauge = alive(battle, "enemy").some((u) => u.skills.some((k) => k.ultimate));
  const actor = acting ? unitOf(battle, acting) : null;
  const panelUnit = waiting ?? actor;
  const shown = hover ?? picked;
  // 다음 차례 순서: 지금 사람 + 남은 순서(이번 라운드)
  const order = [...(acting && !battle.order.includes(acting) ? [acting] : []), ...battle.order].map((k) => unitOf(battle, k)).filter((u) => u.hp > 0).slice(0, 9);
  const zoom = focus && !REDUCED;
  const worldStyle: CSSProperties = {
    transform: `translate(${shake.x}px, ${shake.y}px) ${zoom ? "scale(1.3)" : ""}`,
    transformOrigin: focus ? `${focus.x}px 520px` : undefined,
  };
  const rim = backdrop?.rim ?? ["rgba(201,164,92,.5)", "rgba(194,38,59,.4)"];

  return createPortal(
    <div className={`rk-root ${zoom ? "crit" : ""} ${band ? `band-${band.kind}` : ""}`} role="dialog" aria-modal="true" aria-label={`${place} 전투`}>
      <div className="rk-stage" style={{ transform: `scale(${scale})`, left: (window.innerWidth - W * scale) / 2, top: (window.innerHeight - H * scale) / 2 }}>
        <div className="rk-world" style={worldStyle}>
          <div className={`rk-bg ${backdrop ? "" : "empty"}`} style={backdrop ? { backgroundImage: `url(${backdrop.url})` } : undefined} />
          <div className="rk-pool" />
          {battle.units.map((u) => {
            const v = views[u.key];
            const sp = sprites[u.key];
            const r = rankOf(battle, u);
            const x = posX(u) + (offset[u.key] ?? 0);
            const isTarget = !!picked && targets.some((t) => t.key === u.key);
            const dim = focus && !focus.keys.includes(u.key);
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
            const filter = `brightness(.82) contrast(1.08) saturate(.85) drop-shadow(${u.side === "ally" ? 2 : -2}px -1px 0 ${rim[0]}) drop-shadow(${u.side === "ally" ? -2 : 2}px 0 0 ${rim[1]})`;
            return (
              <button
                key={u.key}
                type="button"
                className={`rk-unit ${u.side} ${acting === u.key ? "active" : ""} ${isTarget ? "target" : ""} ${v.down ? "down" : ""} ${dim ? "dim" : ""} ${flash[u.key] ? "flash" : ""} ${u.rank === "boss" ? "boss" : ""}`}
                style={{ left: x - 144, top: GROUND - 416 + FOOT, zIndex: v.down ? 1 : acting === u.key ? 40 : 10 + (5 - (r || 5)) }}
                disabled={!isTarget}
                onClick={() => isTarget && picked && void choose(picked.id, u.key)}
                aria-label={`${u.name} 자리 ${r} 체력 ${Math.max(0, Math.round(v.hp))}/${u.maxHp}`}
              >
                <i className="rk-shadow" />
                <i className="rk-mark" />
                <span className="rk-body" style={{ filter }}>
                  {sp ? <Body sprite={sp} motion={motions[u.key]} still={v.down} /> : <Portrait u={u} className="rk-bust" />}
                </span>
                {isTarget && <i className="rk-arrow">▼</i>}
                <span className="rk-plate">
                  <span className="rk-hp">
                    <i className="lag" style={{ width: `${Math.max(0, v.hp / u.maxHp) * 100}%` }} />
                    <i className="cur" style={{ width: `${Math.max(0, v.hp / u.maxHp) * 100}%` }} />
                    {v.shield > 0 && <i className="shield" style={{ width: `${Math.min(1, v.shield / u.maxHp) * 100}%` }} />}
                  </span>
                  <span className="rk-name">
                    {r > 0 && <em>{r}</em>}
                    {u.name}
                  </span>
                  {chips.length > 0 && !v.down && (
                    <span className="rk-chips">
                      {chips.slice(0, 3).map((c) => (
                        <em key={c.t} className={c.good ? "" : "bad"}>
                          {c.t}
                        </em>
                      ))}
                    </span>
                  )}
                </span>
                <span className="rk-floaters" aria-hidden>
                  {(floaters[u.key] ?? []).map((f) => (
                    <b key={f.id} className={f.kind}>
                      {f.sub && <small>{f.sub}</small>}
                      {f.text}
                    </b>
                  ))}
                </span>
              </button>
            );
          })}
          <canvas ref={canvasRef} className="rk-fx" width={W} height={H} />
        </div>
        <i className="rk-vignette" />
        <i className="rk-redout" style={{ opacity: redout, transition: redout ? "none" : "opacity .7s" }} />
        <i className="rk-whiteout" style={{ opacity: whiteout, transition: whiteout ? "none" : "opacity .2s" }} />
        <i className="rk-bar top" />
        <i className="rk-bar bottom" />
        {band && (
          <div className={`rk-band ${band.kind}`} key={band.id}>
            {band.text}
          </div>
        )}
        <header className="rk-top">
          <div className="rk-loc">
            <b>{place}</b>
            <span>
              {foe} · {battle.round > 0 ? `${battle.round} / ${battle.maxRounds} 라운드` : "대치"}
            </span>
          </div>
          <div className="rk-turns" aria-label="행동 순서">
            {order.map((u, i) => (
              <span key={u.key + i} className={`${u.side} ${i === 0 && acting === u.key ? "now" : ""}`} title={u.name}>
                <Portrait u={u} />
              </span>
            ))}
          </div>
          <div className="rk-gauges">
            <span>기세</span>
            <div className={battle.gauge.ally >= 100 ? "full" : ""}>
              <i className="ally" style={{ width: `${battle.gauge.ally}%` }} />
            </div>
            {enemyGauge && (
              <>
                <span>상대 기세</span>
                <div className={battle.gauge.enemy >= 100 ? "full" : ""}>
                  <i className="enemy" style={{ width: `${battle.gauge.enemy}%` }} />
                </div>
              </>
            )}
          </div>
        </header>
        <div className="rk-tools">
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
        {caption && <div className="rk-caption">{caption}</div>}
        {shown && waiting && (
          <div className="rk-desc">
            <b>{shown.name}</b> — {shown.desc}
            {shown.cooldown > 0 && <em> · 다시 쓰기 {shown.cooldown}턴</em>}
            {(shown.target === "enemy" || shown.target === "enemies") && <em> · {RANGE_RANKS[shown.range ?? waiting.range].name}</em>}
          </div>
        )}
        {panelUnit && !over && (
          <div className={`rk-panel ${panelUnit.side}`}>
            <div className="rk-who">
              <Portrait u={panelUnit} />
              <div>
                <b>{panelUnit.name}</b>
                <span>
                  {panelUnit.title}
                  {panelUnit.cls ? ` · ${CLASS_INFO[panelUnit.cls].name}` : ""} · {POSITION_INFO[panelUnit.position].name} · {RANGE_RANKS[panelUnit.range].name} · 자리 {rankOf(battle, panelUnit)}
                </span>
                {panelUnit.item && <small>{`${panelUnit.item.name} · ${panelUnit.item.desc}`}</small>}
                {panelUnit.cls && CLASS_INFO[panelUnit.cls].passive && <small className="passive">{CLASS_INFO[panelUnit.cls].passive}</small>}
              </div>
            </div>
            {waiting ? (
              <>
                <div className="rk-skills">
                  {waiting.skills.map((k, i) => {
                    const ok = options.some((o) => o.id === k.id);
                    const cd = waiting.cd[k.id] ?? 0;
                    const ranks = skillRanks(waiting, k);
                    const why = ok ? "" : cd > 0 ? `${cd}턴` : k.ultimate && battle.gauge.ally < 100 ? `기세 ${Math.floor(battle.gauge.ally)}` : !inPosition(battle, waiting, k) ? "자리" : "대상 없음";
                    return (
                      <button
                        key={k.id}
                        type="button"
                        className={`rk-skill ${k.ultimate ? "ult" : ""} ${picked?.id === k.id ? "picked" : ""} ${ok ? "" : "off"}`}
                        onClick={() => pickSkill(k)}
                        onMouseEnter={() => setHover(k)}
                        onMouseLeave={() => setHover(null)}
                        aria-disabled={!ok}
                        title={k.desc}
                      >
                        <span className="ic">
                          {iconOf(k)}
                          <kbd>{i + 1}</kbd>
                          {why && <small>{why}</small>}
                        </span>
                        <b>{k.name}</b>
                        <Dots ranks={ranks.use} kind="use" reverse />
                        {ranks.reach.length > 0 && <Dots ranks={ranks.reach} kind="reach" />}
                      </button>
                    );
                  })}
                </div>
                <div className="rk-acts">
                  <button type="button" disabled={!moves(battle, waiting).includes(-1)} onClick={() => void choose(MOVE_FRONT, null)} title="앞 사람과 자리 바꾸기">
                    ◀<small>앞으로</small>
                  </button>
                  <button type="button" disabled={!moves(battle, waiting).includes(1)} onClick={() => void choose(MOVE_BACK, null)} title="뒷사람과 자리 바꾸기">
                    ▶<small>뒤로</small>
                  </button>
                  <button type="button" onClick={() => void choose(PASS, null)} title="이번 차례를 넘긴다">
                    ✕<small>넘기기</small>
                  </button>
                </div>
              </>
            ) : (
              <div className="rk-wait">{panelUnit.side === "enemy" ? "상대 차례…" : "…"}</div>
            )}
            {picked && <p className="rk-hint">{picked.target === "ally" ? "아군" : "상대"}를 누르세요 · Esc 취소</p>}
          </div>
        )}
        {over && (
          <div className={`rk-end ${won ? "won" : "lost"}`}>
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
      </div>
    </div>,
    document.body,
  );
}

const next = (events: BattleEvent[], i: number) => events[i + 1];
