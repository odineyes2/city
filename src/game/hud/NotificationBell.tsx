// 알림(종): 부재 중 공동체 기록과 최근 중요 기록을 한곳에서 본다.
// 안 읽은 게 있으면 숫자 배지가 붙고, 열면 읽은 것으로 친다(이 기기에 기억, 캠페인마다).
import { useEffect, useRef, useState } from "react";
import { Bell, X } from "lucide-react";
import type { GameState } from "../../model";
import { formatClock } from "../../daytime";

const CATEGORY_NAMES = { system: "운영", work: "작업", combat: "전투", diplomacy: "외교" } as const;

type Seen = { log: number; offline: string | null };
const storeKey = (campaign: string) => `ashen-bell:${campaign}`;
function readSeen(campaign: string): Seen {
  try {
    const raw = localStorage.getItem(storeKey(campaign));
    if (raw) return JSON.parse(raw) as Seen;
  } catch {
    // 저장소를 못 쓰면 매번 처음부터
  }
  return { log: -1, offline: null };
}
function writeSeen(campaign: string, seen: Seen) {
  try {
    localStorage.setItem(storeKey(campaign), JSON.stringify(seen));
  } catch {
    // 무시
  }
}

export default function NotificationBell({ game }: { game: GameState }) {
  const [open, setOpen] = useState(false),
    [seen, setSeen] = useState<Seen>(() => readSeen(game.campaignId)),
    // 열 때의 읽음 상태: 이번에 새로 온 것을 강조하는 데 쓴다
    [before, setBefore] = useState<Seen>(seen),
    root = useRef<HTMLDivElement>(null);
  useEffect(() => setSeen(readSeen(game.campaignId)), [game.campaignId]);
  const important = game.logs.filter((l) => l.important).slice(0, 40),
    offlineNew = !!game.offlineSummary && game.offlineSummary !== seen.offline,
    unread = important.filter((l) => l.id > seen.log).length + (offlineNew ? 1 : 0);
  const markRead = () => {
    const next = { log: Math.max(seen.log, ...important.map((l) => l.id)), offline: game.offlineSummary };
    setSeen(next);
    writeSeen(game.campaignId, next);
  };
  // 바깥을 누르거나 Esc면 닫는다
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="hud-bell" ref={root}>
      <button
        className="hud-bell-button"
        aria-label={unread ? `알림 ${unread}건 새로 옴` : "알림"}
        aria-expanded={open}
        title="알림 · 부재 중 기록과 중요 기록"
        onClick={() => {
          if (!open) {
            setBefore(seen);
            markRead();
          }
          setOpen((v) => !v);
        }}
      >
        <Bell size={16} />
        {unread > 0 && <i className="hud-bell-badge">{unread > 99 ? "99+" : unread}</i>}
      </button>
      {open && (
        <section className="hud-bell-panel" aria-label="알림">
          <header>
            <b>알림</b>
            <button aria-label="알림 닫기" onClick={() => setOpen(false)}>
              <X size={15} />
            </button>
          </header>
          {game.offlineSummary && (
            <div className={`hud-bell-offline ${game.offlineSummary !== before.offline ? "new" : ""}`}>
              <span>부재 중 공동체 기록</span>
              <p>{game.offlineSummary}</p>
            </div>
          )}
          {important.length ? (
            <ul>
              {important.map((l) => (
                <li key={l.id} className={l.id > before.log ? "new" : ""}>
                  <small>
                    {formatClock(l.hour)} · {CATEGORY_NAMES[l.category]}
                  </small>
                  <p>{l.text}</p>
                </li>
              ))}
            </ul>
          ) : (
            !game.offlineSummary && <p className="hud-bell-empty">아직 알림이 없습니다.</p>
          )}
        </section>
      )}
    </div>
  );
}
