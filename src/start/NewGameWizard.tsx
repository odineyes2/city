// 새 게임 마법사: ① 맵 고르기 → ② 지도자 고르기(등장인물 명부 중 한 사람) → ③ 부하 2명 무작위 뽑기 → 시작.
import RosterLine from "../game/building/RosterLine";
import { useMemo, useState } from "react";
import type { Gender, GameState, ResidentLookChoice, Role } from "../model";
import { createCampaign, ROLE_NAMES } from "../data";
import { BACKGROUNDS, DEFAULT_MAP, MAPS, rollFollower, TRAITS, type FollowerDraft, type MapId } from "../origins";
import { ROSTER, rosterById, type RosterEntry } from "../roster";
import ResidentPortrait, { BACKDROP } from "../game/building/ResidentPortrait";
import { startingConstruction } from "../construction";

const ROLE_HINTS: Record<Role, string> = {
  farmer: "농장·식량",
  engineer: "복구·공사·발전 · 시공 0.5",
  scavenger: "탐색·자재",
  guard: "전투·방어",
};
const ROLES = Object.keys(ROLE_NAMES) as Role[];
type Filter = Role | "android" | "all";
const pickOne = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const STEPS = ["맵", "지도자", "부하"];

function rollTwo(leaderName: string): FollowerDraft[] {
  const first = rollFollower([leaderName]);
  return [first, rollFollower([leaderName, first.name])];
}

function Hero({
  id,
  name,
  gender,
  role,
  look,
  size,
}: {
  id: string;
  name: string;
  gender: Gender;
  role: Role;
  look: ResidentLookChoice;
  size: number;
}) {
  const [top, bottom] = BACKDROP[role];
  return (
    <div className="wizard-hero" style={{ background: `linear-gradient(180deg, ${top}, ${bottom})` }}>
      <ResidentPortrait id={id} name={name} gender={gender} role={role} look={look} morale={70} injured={false} size={size} bare />
    </div>
  );
}

export default function NewGameWizard({
  onStart,
  onCancel,
}: {
  onStart: (game: GameState) => Promise<void>;
  onCancel: () => void;
}) {
  const [step, setStep] = useState(0);
  const [mapId, setMapId] = useState<MapId>(DEFAULT_MAP);
  // 지도자: 명부에서 한 사람(처음엔 무작위). 부하는 지도자와 겹치지 않게 뽑는다.
  const [leaderId, setLeaderId] = useState(() => pickOne(ROSTER).id);
  const leader = rosterById(leaderId) as RosterEntry;
  const [filter, setFilter] = useState<Filter>("all");
  const [followers, setFollowers] = useState<FollowerDraft[]>(() => rollTwo(leader.name));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const leaderName = leader.name;
  const shown = useMemo(
    () => ROSTER.filter((e) => (filter === "all" ? true : filter === "android" ? e.android : e.role === filter)),
    [filter],
  );
  /** 지도자를 고르면, 같은 사람이 부하로 뽑혀 있던 자리만 다시 뽑는다 */
  const chooseLeader = (id: string) => {
    const e = rosterById(id)!;
    setLeaderId(id);
    setFollowers((list) => {
      const out = [...list];
      out.forEach((f, i) => {
        if (f.name === e.name) out[i] = rollFollower([e.name, ...out.filter((_, j) => j !== i).map((x) => x.name)]);
      });
      return out;
    });
  };
  const randomizeLeader = () => {
    const id = pickOne(ROSTER.filter((e) => e.id !== leaderId && !followers.some((f) => f.name === e.name))).id;
    setFilter("all");
    chooseLeader(id);
    // 고른 사람이 격자에서 보이게(격자 안에서만 스크롤)
    requestAnimationFrame(() => document.querySelector(`[data-roster="${id}"]`)?.scrollIntoView?.({ block: "nearest" }));
  };
  const reroll = (i: number) =>
    setFollowers((list) =>
      list.map((f, k) => (k === i ? rollFollower([leaderName, ...list.filter((_, j) => j !== i).map((x) => x.name)]) : f)),
    );
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await onStart(
        createCampaign({
          leader: {
            name: leader.name,
            gender: leader.gender,
            role: leader.role,
            look: leader.look,
            background: leader.background,
            trait: leader.trait,
            skill: leader.skill,
            job: leader.job,
            nation: leader.nation,
            android: leader.android || undefined,
            rosterId: leader.id,
          },
          followers,
          mapId,
          campaignId: `city-${crypto.randomUUID()}`,
        }),
      );
    } catch {
      setError("서버에 새 게임을 저장하지 못했습니다. 잠시 뒤 다시 시도하세요.");
      setBusy(false);
    }
  };

  return (
    <div className="start-screen">
      <div className="start-card wizard-card">
        <ol className="wizard-steps">
          {STEPS.map((s, i) => (
            <li key={s} data-on={i === step} data-done={i < step}>
              <span>{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <section>
            <h2>맵 선택</h2>
            <div className="wizard-maps">
              {(Object.keys(MAPS) as MapId[]).map((id) => (
                <button key={id} className="wizard-map" aria-pressed={mapId === id} onClick={() => setMapId(id)}>
                  <MapThumb />
                  <b>{MAPS[id].name}</b>
                  <small>{MAPS[id].subtitle}</small>
                  <p>{MAPS[id].description}</p>
                </button>
              ))}
              <div className="wizard-map locked" aria-disabled>
                <b>새 맵</b>
                <small>준비 중</small>
              </div>
            </div>
          </section>
        )}

        {step === 1 && (
          <section className="wizard-leader wizard-leader-roster">
            <div className="wizard-preview">
              <Hero id={leader.id} name={leader.name} gender={leader.gender} role={leader.role} look={leader.look} size={150} />
              <b>{leader.name}</b>
              <RosterLine person={leader} />
              <small>
                지도자 · {ROLE_NAMES[leader.role]} · {leader.gender === "female" ? "여성" : "남성"} ·{" "}
                {leader.android ? `가동 ${leader.age}년` : `${leader.age}세`} · 숙련 {leader.skill.toFixed(1)}
              </small>
              <p className="wizard-story">{leader.story}</p>
              <p className={`resident-trait ${TRAITS[leader.trait].good ? "good" : "bad"}`}>
                특성 <b>{TRAITS[leader.trait].name}</b> · {TRAITS[leader.trait].description}
              </p>
              {leader.background && (
                <p className="resident-trait good">
                  출신 <b>{BACKGROUNDS[leader.background].name}</b> · {BACKGROUNDS[leader.background].description}
                </p>
              )}
              {/* 시공 숙련: 쉘터 굴착은 시공 1 이상인 주민만 할 수 있다 */}
              {(() => {
                const c = startingConstruction(leader.role, leader.background === "engineer");
                return (
                  <p className={`wizard-construction ${c >= 1 ? "good" : ""}`}>
                    시공 숙련 <b>{Math.floor(c)}</b> ·{" "}
                    {c >= 1 ? "바로 쉘터 굴착을 할 수 있어요." : "굴착하려면 시공 1이 필요해요(기술자를 공사에 넣으면 오릅니다)."}
                  </p>
                );
              })()}
            </div>
            <div className="wizard-form">
              <div className="wizard-field">
                <span className="wizard-roster-head">
                  지도자 고르기 <small className="wizard-sub">명부 {ROSTER.length}명 중 한 사람</small>
                  <button type="button" className="start-link" aria-label="지도자 무작위로 정하기" onClick={randomizeLeader}>
                    🎲 무작위
                  </button>
                </span>
                <div className="wizard-chips">
                  {(["all", ...ROLES, "android"] as Filter[]).map((f) => (
                    <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} title={f in ROLE_HINTS ? ROLE_HINTS[f as Role] : undefined}>
                      {f === "all" ? "전체" : f === "android" ? "안드로이드" : ROLE_NAMES[f as Role]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="wizard-roster" role="listbox" aria-label="지도자 후보">
                {shown.map((e) => (
                  <button
                    key={e.id}
                    data-roster={e.id}
                    role="option"
                    aria-selected={e.id === leaderId}
                    aria-label={`${e.name} 지도자로 고르기`}
                    className="wizard-roster-item"
                    onClick={() => chooseLeader(e.id)}
                  >
                    <img src={`/portraits/${e.id}.webp`} alt="" loading="lazy" draggable={false} />
                    <b>{e.name}</b>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {step === 2 && (
          <section>
            <h2>
              부하 2명
              <button className="start-link" onClick={() => setFollowers(rollTwo(leaderName))}>
                ↻ 모두 다시 뽑기
              </button>
            </h2>
            <p className="start-hint">마음에 들 때까지 몇 번이든 다시 뽑을 수 있어요. 뽑을 때마다 이름·성별·역할·특성·외모가 바뀝니다.</p>
            <div className="wizard-followers">
              {followers.map((f, i) => {
                const t = TRAITS[f.trait];
                return (
                  <article key={`${i}-${f.name}-${f.trait}-${f.role}`} className="wizard-follower">
                    <Hero id={f.rosterId ?? `p${i + 1}`} name={f.name} gender={f.gender} role={f.role} look={f.look} size={110} />
                    <b>{f.name}</b>
                    <RosterLine person={f} />
                    <small>
                      {ROLE_NAMES[f.role]} · {f.gender === "female" ? "여성" : "남성"} · 숙련 {f.skill.toFixed(1)} · 시공{" "}
                      {startingConstruction(f.role, f.background === "engineer").toFixed(1)}
                    </small>
                    <p className={`resident-trait ${t.good ? "good" : "bad"}`}>
                      특성 <b>{t.name}</b> · {t.description}
                    </p>
                    {f.background && (
                      <p className="resident-trait good">
                        출신 <b>{BACKGROUNDS[f.background].name}</b> · {BACKGROUNDS[f.background].description}
                      </p>
                    )}
                    <button className="start-secondary" onClick={() => reroll(i)}>
                      ↻ 다시 뽑기
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <div className="wizard-actions">
          <button className="start-link" onClick={() => (step ? setStep(step - 1) : onCancel())} disabled={busy}>
            {step ? "← 이전" : "← 시작 화면"}
          </button>
          {step < 2 ? (
            <button className="start-primary" onClick={() => setStep(step + 1)}>
              다음 →
            </button>
          ) : (
            <button className="start-primary" onClick={start} disabled={busy}>
              {busy ? "준비 중…" : "게임 시작"}
            </button>
          )}
        </div>
        {error && <p className="start-error">{error}</p>}
      </div>
    </div>
  );
}

/** 기본맵 1 미리보기: 5×4 블록, 쉘터(초록)·세력 블록 */
function MapThumb() {
  const owners: Record<number, string> = { 0: "#8bc7ad", 7: "#c3a46c", 12: "#c3a46c", 8: "#8caebb", 13: "#8caebb", 17: "#bf7c6b", 18: "#bf7c6b" };
  return (
    <svg className="wizard-thumb" viewBox="0 0 100 80" aria-hidden>
      <rect width="100" height="80" fill="#151c18" />
      {Array.from({ length: 20 }, (_, i) => (
        <rect
          key={i}
          x={4 + (i % 5) * 19}
          y={4 + Math.floor(i / 5) * 19}
          width="16"
          height="16"
          rx="2"
          fill={owners[i] ?? "#2c3830"}
          opacity={owners[i] ? 0.85 : 1}
        />
      ))}
    </svg>
  );
}
