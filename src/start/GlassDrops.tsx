// 유리창에 맺힌 빗방울: 작은 물방울이 맺혔다 마르고, 가끔 큰 방울이 흘러내리며
// 길에 있던 방울을 삼키고 뒤에 잔방울을 남긴다. 2D 캔버스 하나로 그린다.
import { useEffect, useRef } from "react";

interface Bead {
  x: number;
  y: number;
  r: number;
  life: number;
}
interface Runner {
  x: number;
  y: number;
  r: number;
  vy: number;
  hold: number;
  trail: number;
}

/** 물방울 하나의 모습(렌즈처럼 가장자리는 어둡고, 아래쪽 테두리와 왼쪽 위 반짝임은 밝다) */
function makeSprite() {
  const size = 64,
    c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!,
    m = size / 2,
    r = m - 2;
  const body = g.createRadialGradient(m, m - r * 0.2, r * 0.1, m, m, r);
  body.addColorStop(0, "rgba(255,255,255,0.05)");
  body.addColorStop(0.7, "rgba(20,28,26,0.18)");
  body.addColorStop(1, "rgba(0,0,0,0.42)");
  g.fillStyle = body;
  g.beginPath();
  g.arc(m, m, r, 0, Math.PI * 2);
  g.fill();
  // 아래쪽으로 모이는 빛(굴절)
  g.strokeStyle = "rgba(235,245,240,0.38)";
  g.lineWidth = r * 0.16;
  g.beginPath();
  g.arc(m, m, r * 0.8, Math.PI * 0.18, Math.PI * 0.82);
  g.stroke();
  // 반짝임
  g.fillStyle = "rgba(255,255,255,0.75)";
  g.beginPath();
  g.ellipse(m - r * 0.38, m - r * 0.42, r * 0.2, r * 0.13, -0.6, 0, Math.PI * 2);
  g.fill();
  return c;
}

export default function GlassDrops({ intensity }: { intensity: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strength = useRef(intensity);
  strength.current = intensity;
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!,
      sprite = makeSprite(),
      still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let w = 0,
      h = 0,
      dpr = 1,
      frame = 0,
      last = performance.now();
    const beads: Bead[] = [],
      runners: Runner[] = [];
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    const target = () => Math.round((w * h) / 2600) * (0.35 + 0.65 * strength.current);
    const addBead = (life = 1) =>
      beads.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.7 + Math.random() ** 2.4 * 3.4,
        life,
      });
    // 처음부터 어느 정도 맺혀 있게
    for (let i = 0; i < target() * 0.8; i++) addBead(Math.random());
    const draw = (x: number, y: number, r: number, stretch = 1) => {
      const s = r * 2;
      ctx.drawImage(sprite, x - r, y - r * stretch, s, s * stretch);
    };
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const k = strength.current;
      // 새 방울이 맺히고, 오래된 방울은 천천히 마른다
      if (beads.length < target()) for (let i = 0; i < 3; i++) addBead(0.01);
      for (const b of beads) b.life = Math.min(1, b.life + dt * 0.8);
      if (Math.random() < dt * 0.25) beads.splice(Math.floor(Math.random() * beads.length), 1);
      // 큰 방울이 흘러내린다
      if (runners.length < 3 + 7 * k && Math.random() < dt * (0.5 + 1.6 * k))
        runners.push({
          x: Math.random() * w,
          y: -10 + Math.random() * h * 0.6,
          r: 3 + Math.random() * 3.5,
          vy: 0,
          hold: Math.random() * 0.8,
          trail: 0,
        });
      for (let i = runners.length - 1; i >= 0; i--) {
        const d = runners[i];
        // 멈칫거리며 내려온다(붙었다 미끄러졌다)
        if (d.hold > 0) d.hold -= dt;
        else {
          d.vy = Math.min(d.vy + dt * 260, 60 + d.r * 22);
          if (Math.random() < dt * 0.9) {
            d.hold = Math.random() * 0.5;
            d.vy = 0;
          }
        }
        const dy = d.vy * dt;
        d.y += dy;
        d.x += (Math.random() - 0.5) * dy * 0.35;
        d.trail += dy;
        // 지나간 자리에 잔방울
        if (d.trail > 9 + Math.random() * 14) {
          d.trail = 0;
          if (Math.random() < 0.7)
            beads.push({ x: d.x + (Math.random() - 0.5) * 2, y: d.y - d.r * 1.4, r: 0.6 + Math.random() * 1.1, life: 1 });
          d.r = Math.max(2.4, d.r - 0.06);
        }
        // 길에 있던 방울을 삼킨다
        for (let j = beads.length - 1; j >= 0; j--) {
          const b = beads[j];
          if (Math.abs(b.x - d.x) < d.r + b.r && Math.abs(b.y - d.y) < d.r + b.r && b.y > d.y - d.r) {
            d.r = Math.min(8, Math.sqrt(d.r * d.r + b.r * b.r * 0.6));
            beads.splice(j, 1);
          }
        }
        if (d.y - d.r * 2 > h) runners.splice(i, 1);
      }
      ctx.clearRect(0, 0, w, h);
      for (const b of beads) draw(b.x, b.y, b.r * b.life);
      for (const d of runners) draw(d.x, d.y, d.r, d.vy > 1 ? 1.3 : 1.08);
      if (!still) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} className="glass-drops" aria-hidden />;
}
