// 게임 전용 안내 메시지 창(브라우저 confirm 대신): 가운데 위 아이콘, 제목·안내, 아래는 취소·확인 반반.
// 바깥을 누르거나 Esc면 취소. 위험한 일(tone="danger")은 붉은색이고 처음 초점을 취소에 둔다.
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import "./dialog.css";

export type DialogIcon = "restart" | "trash" | "warning";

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
};

export default function ConfirmDialog({
  icon = "warning",
  title,
  message,
  detail,
  confirmLabel = "확인",
  cancelLabel = "취소",
  tone = "normal",
  onConfirm,
  onCancel,
}: {
  icon?: DialogIcon;
  title: string;
  message: ReactNode;
  /** 무엇에 대한 일인지 한 줄로(예: 저장된 공동체 요약) */
  detail?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "normal" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null),
    confirmRef = useRef<HTMLButtonElement>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  useEffect(() => {
    (tone === "danger" ? cancelRef : confirmRef).current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [tone]);
  return (
    <div className="ac-dialog-backdrop" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        className={`ac-dialog ${tone === "danger" ? "danger" : ""}`}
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
        <div className="ac-dialog-actions">
          <button ref={cancelRef} className="ac-dialog-cancel" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button ref={confirmRef} className="ac-dialog-confirm" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
