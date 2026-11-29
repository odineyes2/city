import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useDrag, type Point } from "./FloatingPanel";
import type { OverlayType } from "./useOverlayNavigation";
import "./overlays.css";
export default function OverlayHost({
  type,
  onClose,
  onDismissDialog,
  children,
}: {
  type: OverlayType;
  onClose: () => void;
  onDismissDialog?: () => boolean;
  children: ReactNode;
}) {
  const openRef = useRef(type !== "none");
  openRef.current = type !== "none";
  const callbacks = useRef({ onClose, onDismissDialog });
  callbacks.current = { onClose, onDismissDialog };
  const ref = useRef<HTMLDivElement>(null),
    opener = useRef<HTMLElement | null>(null),
    wasOpen = useRef(false),
    backdropDown = useRef(false),
    surface = useRef<HTMLDivElement>(null),
    // 머리글을 끌어 옮긴 거리. 닫으면 가운데로 돌아간다.
    [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  useEffect(() => {
    if (type === "none") setOffset({ x: 0, y: 0 });
  }, [type]);
  // 머리글이 화면 밖으로 사라지지 않게 한다
  const clampOffset = (p: Point): Point => {
    const s = surface.current,
      h = ref.current?.getBoundingClientRect();
    if (!s || !h) return p;
    // 옮기기 전 자리(transform은 offsetLeft/Top에 영향을 주지 않는다)
    const baseLeft = h.left + s.offsetLeft,
      baseTop = h.top + s.offsetTop;
    return {
      x: Math.min(Math.max(p.x, h.left + 80 - (baseLeft + s.offsetWidth)), h.right - 80 - baseLeft),
      y: Math.min(Math.max(p.y, h.top - baseTop), h.bottom - 60 - baseTop),
    };
  };
  const startDrag = useDrag(offset, setOffset, clampOffset);
  useLayoutEffect(() => {
    const open = type !== "none";
    if (open) {
      if (!wasOpen.current)
        opener.current = document.activeElement as HTMLElement;
      ref.current?.querySelector<HTMLElement>("[data-overlay-close]")?.focus();
    } else if (wasOpen.current && opener.current?.isConnected) {
      opener.current.focus();
    }
    wasOpen.current = open;
  }, [type]);
  useEffect(() => {
    if (type === "none") return;
    const host = ref.current!;
    const scope = () =>
      [...host.querySelectorAll<HTMLElement>(
          '.modal-overlay [role="dialog"], .ac-dialog-backdrop [role="alertdialog"]',
        )]
        .filter((e) => e.getClientRects().length)
        .at(-1) ?? host;
    const buttons = (root: HTMLElement) =>
      [
        ...root.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])',
        ),
      ].filter(
        (e) => e.getClientRects().length && !e.closest("[hidden],[inert]"),
      );
    const key = (e: KeyboardEvent) => {
      if (!openRef.current || e.isComposing) return;
      const root = scope();
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (root !== host) callbacks.current.onDismissDialog?.();
        else callbacks.current.onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const all = buttons(root);
      if (!all.length) {
        e.preventDefault();
        host.focus();
        return;
      }
      const index = all.indexOf(document.activeElement as HTMLElement);
      if (
        index < 0 ||
        (e.shiftKey && index === 0) ||
        (!e.shiftKey && index === all.length - 1)
      ) {
        e.preventDefault();
        (e.shiftKey ? all[all.length - 1] : all[0]).focus();
      }
    };
    const focus = () => {
      if (!openRef.current) return;
      // 모달 밖에 그대로 보이는 현황판(속도·인원 등)은 눌러도 된다
      if ((document.activeElement as HTMLElement | null)?.closest(".hud-layer")) return;
      const root = scope();
      if (!root.contains(document.activeElement))
        (buttons(root)[0] ?? host).focus();
    };
    const observer = new MutationObserver(focus);
    observer.observe(host, { childList: true, subtree: true });
    document.addEventListener("keydown", key, true);
    document.addEventListener("focusin", focus);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("focusin", focus);
    };
  }, [type]);
  return (
    <div
      className="overlay-host"
      data-open={type !== "none"}
      data-type={type}
      ref={ref}
      role={type === "none" ? undefined : "dialog"}
      aria-modal={type === "none" ? undefined : true}
      aria-labelledby={type === "none" ? undefined : "overlay-title"}
      tabIndex={-1}
      // 라이트박스: 어두운 바깥을 눌렀다 떼면 닫는다(안에서 끌다 밖에서 뗀 경우는 제외).
      onPointerDown={(e) => {
        backdropDown.current = type !== "none" && e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDown.current && e.target === e.currentTarget)
          callbacks.current.onClose();
        backdropDown.current = false;
      }}
    >
      <div
        className="overlay-surface"
        ref={surface}
        style={
          type !== "none" && (offset.x || offset.y)
            ? { transform: `translate(${offset.x}px, ${offset.y}px)` }
            : undefined
        }
        // 창 머리글을 잡고 끌면 창 전체가 움직인다(버튼 제외)
        onPointerDown={(e) => {
          if (type !== "none" && (e.target as HTMLElement).closest(".overlay-header"))
            startDrag(e);
        }}
      >
        {children}
      </div>
    </div>
  );
}
