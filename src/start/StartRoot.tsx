// 게임 입구: 불러오는 중 → 로그인(nightshift 회원) → 시작 화면(이어하기·새 게임·로그아웃)
// → 새 게임 마법사(맵 → 지도자 프로필 → 부하 2명 뽑기) → 게임 → "시작 화면으로"로 다시 시작 화면.
import { lazy, Suspense, useEffect, useState } from "react";
import type { GameState } from "../model";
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
import "./start.css";

const App = lazy(() => import("../App"));

interface SaveSummary {
  raw: string;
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
  const [error, setError] = useState("");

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
          setGame(g);
          setPhase("game");
        }}
      />
    );
  if (phase === "game" && game)
    return (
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
            setPhase("title");
          }}
        />
      </Suspense>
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
                setGame(openSave(save.raw));
                setPhase("game");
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
            if (save && !window.confirm("새 게임을 시작하면 지금 저장된 공동체 기록을 덮어씁니다. 계속할까요?")) return;
            setPhase("wizard");
          }}
        >
          새 게임
        </button>
        {save && (
          <button
            className="start-link danger"
            onClick={async () => {
              if (!window.confirm("저장된 공동체 기록을 지울까요? 되돌릴 수 없습니다.")) return;
              await deleteSave().catch(() => {});
              setSave(null);
            }}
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
    </div>
  );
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
