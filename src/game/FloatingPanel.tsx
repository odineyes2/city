// 모달 밖(지도 위)에 떠 있는 작은 창. 처음에는 건물 창 왼쪽 빈자리에 열리고, 손잡이를 끌어 옮긴다.
import {
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { GripHorizontal } from "lucide-react";

export interface Point {
  x: number;
  y: number;
}
/** 끌기 중 버튼·입력칸을 누른 것은 끌기로 치지 않는다 */
export const isControl = (target: EventTarget | null) =>
  !!(target as HTMLElement | null)?.closest?.(
    "button,a,input,select,textarea,label,summary,[data-no-drag]",
  );

/**
 * 포인터로 끄는 위치. start(e)를 손잡이의 onPointerDown에 연결한다.
 * clamp는 화면 밖으로 완전히 나가지 않게 위치를 고친다.
 */
export function useDrag(
  pos: Point,
  setPos: (p: Point) => void,
  clamp: (p: Point) => Point = (p) => p,
) {
  const drag = useRef<{ id: number; sx: number; sy: number; ox: number; oy: number } | null>(
    null,
  );
  const start = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || isControl(e.target)) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== d.id) return;
      setPos(clamp({ x: d.ox + ev.clientX - d.sx, y: d.oy + ev.clientY - d.sy }));
    };
    const end = (ev: PointerEvent) => {
      if (drag.current?.id !== ev.pointerId) return;
      drag.current = null;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };
  return start;
}

export default function FloatingPanel({
  className = "",
  label,
  width = 300,
  memory,
  children,
}: {
  className?: string;
  label: string;
  width?: number;
  /** 닫았다 다시 열어도 마지막 위치를 기억할 곳 */
  memory?: { current: Point | null };
  children: ReactNode;
}) {
  const anchor = useRef<HTMLSpanElement>(null),
    [host, setHost] = useState<HTMLElement | null>(null),
    [pos, setPos] = useState<Point | null>(memory?.current ?? null);
  // 오버레이(모달) 바탕에 붙인다: 건물 창이 잘라 내지 않고, 끌어서 창 밖으로도 옮길 수 있다.
  useLayoutEffect(() => {
    const container = anchor.current?.closest<HTMLElement>(".overlay-host") ?? null;
    setHost(container);
    if (!container || pos) return;
    const c = container.getBoundingClientRect(),
      s = container.querySelector(".overlay-surface")?.getBoundingClientRect() ?? c,
      w = Math.min(width, c.width - 16),
      left = s.left - c.left - w - 14;
    setPos(
      left >= 8
        ? { x: left, y: s.top - c.top + 64 }
        : { x: Math.max(8, s.left - c.left + 12), y: s.top - c.top + 64 },
    );
  }, []);
  const clamp = (p: Point): Point => {
    const c = host?.getBoundingClientRect();
    if (!c) return p;
    return {
      x: Math.min(Math.max(p.x, 40 - width), c.width - 40),
      y: Math.min(Math.max(p.y, 0), c.height - 40),
    };
  };
  const place = (p: Point) => {
    setPos(p);
    if (memory) memory.current = p;
  };
  const start = useDrag(pos ?? { x: 0, y: 0 }, place, clamp);
  const panel =
    host && pos ? (
      <aside
        className={`floating-panel ${className}`}
        aria-label={label}
        // 위쪽 손잡이와 방·주민 그림 부분을 잡고 끈다(버튼·입력칸 제외)
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest(".float-handle,.room-hero,.resident-hero"))
            start(e);
        }}
        style={{
          left: pos.x,
          top: pos.y,
          right: "auto",
          bottom: "auto",
          width: Math.min(width, host.clientWidth - 16),
          maxHeight: `calc(100% - ${Math.round(pos.y) + 12}px)`,
        }}
      >
        <div className="float-handle" title="끌어서 옮기기" aria-hidden>
          <GripHorizontal size={16} />
        </div>
        {children}
      </aside>
    ) : null;
  return (
    <>
      <span ref={anchor} hidden />
      {panel && createPortal(panel, host!)}
    </>
  );
}
