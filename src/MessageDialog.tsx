// 게임 전용 안내 메시지 창. 묻거나 알리는 창은 모두 이것을 쓴다(브라우저 alert·confirm·prompt 금지).
// 형식: 가운데 위 둥근 아이콘 → 제목 → 안내(→ 요약 한 줄) → (덧붙는 작은 글자 버튼) → 아래 버튼 줄.
// 아래 버튼은 최대 2개: 왼쪽 cancel(보조·취소), 오른쪽 confirm(주 동작, 색 채움). 하나뿐이면 꽉 찬 한 줄.
// 버튼이 더 필요하면 extra(작은 글자 버튼)로 넣는다. onDismiss가 있으면 바깥·Esc로 닫히고, 없으면 꼭 골라야 한다.
// 위험한 일(되돌릴 수 없음)은 tone="danger": 붉은색, 처음 초점은 왼쪽 버튼. 모양은 src/dialog.css.
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import "./dialog.css";

export type DialogIcon =
  | "restart"
  | "trash"
  | "warning"
  | "info"
  | "flag"
  | "crown"
  | "door"
  | "swords"
  | "handshake";

const ICONS: Record<DialogIcon, ReactNode> = {
  restart: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
      <path d="M12 8v4l2.5 2" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M9 7V4h6v3" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3 2 20h20L12 3z" />
      <path d="M12 10v4M12 17h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5h.01" />
    </>
  ),
  flag: (
    <>
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </>
  ),
  crown: (
    <>
      <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" />
    </>
  ),
  swords: (
    <>
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
      <path d="m13 19 6-6M16 16l4 4M19 21l2-2" />
      <path d="M14.5 6.5 18 3h3v3l-3.5 3.5" />
      <path d="m5 14 4 4M7 17l-3 3M3 19l2 2" />
    </>
  ),
  handshake: (
    <>
      <path d="m11 17 2 2a1 1 0 1 0 3-3" />
      <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" />
      <path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8" />
    </>
  ),
  door: (
    <>
      <path d="M14 4h5v16h-5" />
      <path d="M10 8l-4 4 4 4" />
      <path d="M6 12h10" />
    </>
  ),
};

export interface DialogAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export default function MessageDialog({
  icon = "info",
  tone = "normal",
  title,
  message,
  detail,
  cancel,
  confirm,
  extra,
  onDismiss,
  wide = false,
  children,
}: {
  icon?: DialogIcon;
  tone?: "normal" | "danger";
  title: string;
  message: ReactNode;
  /** 무엇에 대한 일인지 한 줄로(예: 저장된 공동체 요약) */
  detail?: ReactNode;
  /** 왼쪽 버튼(취소·보조). 없으면 confirm이 한 줄을 꽉 채운다 */
  cancel?: DialogAction;
  /** 오른쪽 주 버튼 */
  confirm: DialogAction;
  /** 아래 버튼 줄 위의 작은 글자 버튼(파일 내보내기 등) */
  extra?: DialogAction[];
  /** 바깥 누르기·Esc로 닫기. 없으면 닫히지 않는다 */
  onDismiss?: () => void;
  /** 본문(children)이 큰 결정 창: 폭을 넓히고 본문을 스크롤한다 */
  wide?: boolean;
  /** 안내 아래에 들어가는 본문(요약 표·후보 고르기 등). 모양은 그대로 두고 내용만 늘린다 */
  children?: ReactNode;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null),
    confirmRef = useRef<HTMLButtonElement>(null),
    dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    ((tone === "danger" && cancelRef.current) || confirmRef.current)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss.current?.();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [tone]);
  // body 바로 아래에 그린다: 건물 카드처럼 blur·transform이 있는 부모 안에서는 position:fixed가 그 부모에 갇혀 잘린다(모바일 전투 창).
  return createPortal(
    <div
      className="ac-dialog-backdrop"
      onClick={(e) => e.target === e.currentTarget && onDismiss?.()}
    >
      <div
        className={`ac-dialog ${tone === "danger" ? "danger" : ""} ${wide ? "wide" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ac-dialog-title"
        aria-describedby="ac-dialog-message"
      >
        <div className="ac-dialog-icon" aria-hidden>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {ICONS[icon]}
          </svg>
        </div>
        <h2 id="ac-dialog-title">{title}</h2>
        <p id="ac-dialog-message">{message}</p>
        {detail && <div className="ac-dialog-detail">{detail}</div>}
        {children && <div className="ac-dialog-body">{children}</div>}
        {extra?.length ? (
          <div className="ac-dialog-extra">
            {extra.map((a) => (
              <button key={a.label} onClick={a.onClick} disabled={a.disabled}>
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="ac-dialog-actions">
          {cancel && (
            <button
              ref={cancelRef}
              className="ac-dialog-cancel"
              onClick={cancel.onClick}
              disabled={cancel.disabled}
            >
              {cancel.label}
            </button>
          )}
          <button
            ref={confirmRef}
            className="ac-dialog-confirm"
            onClick={confirm.onClick}
            disabled={confirm.disabled}
          >
            {confirm.label}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
