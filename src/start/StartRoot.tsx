// 게임 입구: 불러오는 중 → 로그인(nightshift 회원) → 시작 화면(이어하기·새 게임·로그아웃)
// → 새 게임 마법사(맵 → 지도자 프로필 → 부하 2명 뽑기) → 게임 → "시작 화면으로"로 다시 시작 화면.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GameState } from "../model";
import { newGame } from "../data";
import GlassStage from "./GlassStage";
import {
  clearLegacySaves,
  deleteSave,
  fetchSave,
  login,
  logout,
  me,
  openSave,
  putSave,
  register,
  type CityUser,
} from "../account";
import { decodeSave } from "../save";
import { formatClock } from "../daytime";
import NewGameWizard from "./NewGameWizard";
import MessageDialog from "../MessageDialog";
import "./start.css";

const App = lazy(() => import("../App"));

interface SaveSummary {
  raw: string;
  /** 유리벽 뒤 배경으로만 쓰는 저장 상태(진행 계산 없음) */
  state: GameState;
  leader: string;
  hour: number;
  people: number;
  ended: boolean;
}
function summarize(raw: string | null): SaveSummary | null {
  if (!raw) return null;
  try {
    const s = decodeSave(raw);
    return {
      raw,
      state: s,
      leader: s.people.find((p) => p.id === s.leader)?.name ?? "지도자",
      hour: s.hour,
      people: s.people.filter((p) => p.alive).length,
      ended: s.ended,
    };
  } catch {
    return null;
  }
}

type Phase = "loading" | "auth" | "title" | "wizard" | "game";

export default function StartRoot() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [user, setUser] = useState<CityUser | null>(null);
  const [save, setSave] = useState<SaveSummary | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  /** 열려 있는 안내 창: 새 게임(덮어쓰기)·저장 기록 지우기 */
  const [ask, setAsk] = useState<"new" | "delete" | null>(null);
  const [error, setError] = useState("");
  // 유리벽 무대(시작 화면 내내 켜져 있고, 게임에 들어갈 때 걷힌다)와 게임 UI 등장 단계
  const [glass, setGlass] = useState(true);
  const [entry, setEntry] = useState<"hold" | "reveal" | "done">("done");
  const demo = useMemo(() => newGame(727, 0, "backdrop"), []);
  const play = (g: GameState) => {
    setGame(g);
    setEntry("hold");
    setGlass(true);
    setPhase("game");
  };
  useEffect(() => {
    if (entry !== "reveal") return;
    // 등장 연출이 끝나면 표식을 지워, 나중에 다시 생기는 UI가 연출을 반복하지 않게 한다.
    const t = window.setTimeout(() => setEntry("done"), 1800);
    return () => window.clearTimeout(t);
  }, [entry]);

  const enter = async (u: CityUser) => {
    setUser(u);
    setSave(summarize(await fetchSave().catch(() => null)));
    setPhase("title");
  };
  useEffect(() => {
    clearLegacySaves();
    me().then(
      (u) => (u ? enter(u) : setPhase("auth")),
      () => setPhase("auth"),
    );
  }, []);

  // 게임에 들어가는 동안에도 마지막 카드를 남겨 두어 유리 위에서 사라지게 한다.
  const lastCard = useRef<ReactNode>(null);
  if (phase !== "game") lastCard.current = renderCard();
  return (
    <>
      {phase === "game" && game && (
        <div className="game-entry" data-entry={entry}>
          <Suspense
            fallback={
              <div className="start-screen">
                <p className="start-loading" role="status">도시를 불러오는 중…</p>
              </div>
            }
          >
            <App
              key={game.campaignId}
              start={game}
              onExit={(g) => {
                setSave(summarize(JSON.stringify(g)));
                setGame(null);
                setEntry("done");
                setGlass(true);
                setPhase("title");
              }}
            />
          </Suspense>
        </div>
      )}
      {glass && (
        <GlassStage
          backdrop={game ?? save?.state ?? demo}
          leaving={phase === "game"}
          onReveal={() => setEntry("reveal")}
          onGone={() => setGlass(false)}
        >
          {lastCard.current}
        </GlassStage>
      )}
    </>
  );

  function renderCard(): ReactNode {
  if (phase === "loading")
    return (
      <div className="start-screen">
        <p className="start-loading" role="status">불러오는 중…</p>
      </div>
    );
  if (phase === "auth") return <AuthScreen onLogin={enter} />;
  if (phase === "wizard")
    return (
      <NewGameWizard
        onCancel={() => setPhase("title")}
        onStart={async (g) => {
          await putSave(g);
          play(g);
        }}
      />
    );
  return (
    <div className="start-screen">
      <div className="start-card title-card">
        <h1 className="start-logo">
          ASHEN <b>CITY</b>
        </h1>
        <p className="start-tagline">폐허에서 메가빌딩 귀족까지</p>
        <p className="start-user">
          <b>{user?.username}</b> 님
        </p>
        {save && (
          <button
            className="start-primary"
            onClick={() => {
              try {
                play(openSave(save.raw));
              } catch {
                setError("저장을 열지 못했습니다. 새 게임을 시작하세요.");
              }
            }}
          >
            이어하기
            <small>
              {save.leader}의 공동체 · {formatClock(save.hour)} · {save.people}명
              {save.ended ? " · 여정 종료" : ""}
            </small>
          </button>
        )}
        <button
          className={save ? "start-secondary" : "start-primary"}
          onClick={() => {
            if (save) setAsk("new");
            else setPhase("wizard");
          }}
        >
          새 게임
        </button>
        {save && (
          <button
            className="start-link danger"
            onClick={() => setAsk("delete")}
          >
            저장 기록 지우기
          </button>
        )}
        <button
          className="start-link"
          onClick={async () => {
            await logout().catch(() => {});
            setUser(null);
            setSave(null);
            setPhase("auth");
          }}
        >
          로그아웃
        </button>
        {error && <p className="start-error">{error}</p>}
      </div>
      {ask && save && (
        <MessageDialog
          icon={ask === "new" ? "restart" : "trash"}
          tone={ask === "new" ? "normal" : "danger"}
          title={ask === "new" ? "새 게임을 시작할까요?" : "저장 기록을 지울까요?"}
          message={
            ask === "new" ? (
              <>
                지금 저장된 공동체 기록을 덮어씁니다.
                <br />
                덮어쓴 기록은 되돌릴 수 없습니다.
              </>
            ) : (
              <>
                공동체 기록이 서버에서 사라집니다.
                <br />
                되돌릴 수 없습니다.
              </>
            )
          }
          detail={`${save.leader}의 공동체 · ${formatClock(save.hour)} · ${save.people}명`}
          onDismiss={() => setAsk(null)}
          cancel={{ label: "취소", onClick: () => setAsk(null) }}
          confirm={{
            label: ask === "new" ? "새로 시작" : "지우기",
            onClick: async () => {
              const what = ask;
              setAsk(null);
              if (what === "new") setPhase("wizard");
              else {
                await deleteSave().catch(() => {});
                setSave(null);
              }
            },
          }}
        />
      )}
    </div>
  );
  }
}

function AuthScreen({ onLogin }: { onLogin: (u: CityUser) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "login") onLogin(await login(username.trim(), password));
      else {
        setMessage(await register(username.trim(), email.trim(), password));
        setMode("login");
        setPassword("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "요청이 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="start-screen">
      <form className="start-card auth-card" onSubmit={submit}>
        <h1 className="start-logo">
          ASHEN <b>CITY</b>
        </h1>
        <p className="start-tagline">nightshift 계정으로 로그인하세요</p>
        <div className="auth-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}>
            로그인
          </button>
          <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => setMode("register")}>
            가입 신청
          </button>
        </div>
        <label>
          아이디
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        {mode === "register" && (
          <label>
            이메일
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
        )}
        <label>
          비밀번호
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
          />
        </label>
        <button className="start-primary" disabled={busy}>
          {busy ? "확인 중…" : mode === "login" ? "로그인" : "가입 신청 보내기"}
        </button>
        {mode === "register" && <p className="start-hint">관리자가 승인하면 로그인할 수 있어요. nightshift와 같은 계정입니다.</p>}
        {message && <p className="start-message">{message}</p>}
        {error && <p className="start-error">{error}</p>}
      </form>
    </div>
  );
}
