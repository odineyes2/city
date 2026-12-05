// 새 게임 마법사: ① 맵 고르기 → ② 지도자 프로필(이름·성별·외모·역할·출신) → ③ 부하 2명 무작위 뽑기 → 시작.
import RosterLine from "../game/building/RosterLine";
import { useState } from "react";
import type { Gender, GameState, ResidentLookChoice, Role } from "../model";
import { createCampaign, ROLE_NAMES } from "../data";
import {
  BACKGROUNDS,
  DEFAULT_MAP,
  HAIR_STYLES,
  MAPS,
  randomLeaderName,
  rollFollower,
  rollSkill,
  TRAIT_IDS,
  TRAITS,
  type FollowerDraft,
  type MapId,
} from "../origins";
import type { BackgroundId, TraitId } from "../model";
import ResidentPortrait, { BACKDROP } from "../game/building/ResidentPortrait";
import { css, HAIRS, SKINS } from "../game/building/residentLook";
import { startingConstruction } from "../construction";

const STYLE_NAMES = {
  long: "긴 머리",
  ponytail: "묶은 머리",
  bob: "단발",
  short: "짧은 머리",
  crop: "스포츠",
  swept: "넘긴 머리",
} as const;
const ROLE_HINTS: Record<Role, string> = {
  farmer: "농장·식량",
  engineer: "복구·공사·발전 · 시공 0.5",
  scavenger: "탐색·자재",
  guard: "전투·방어",
};
const ROLES = Object.keys(ROLE_NAMES) as Role[];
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
  const [name, setName] = useState("");
  const [gender, setGender] = useState<Gender>("female");
  const [role, setRole] = useState<Role>("engineer");
  const [look, setLook] = useState<ResidentLookChoice>({ skin: 0, hair: 0, style: "long" });
  const [background, setBackground] = useState<BackgroundId>("engineer");
  // 지도자도 부하와 같은 틀: 특성 하나(직접 고름), 숙련은 같은 범위에서 뽑는다
  const [trait, setTrait] = useState<TraitId>("diligent");
  const [skill, setSkill] = useState(() => rollSkill());
  const [followers, setFollowers] = useState<FollowerDraft[]>(() => rollTwo(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const leaderName = name.trim() || "지도자";

  const pickGender = (g: Gender) => {
    setGender(g);
    setLook((l) => ({ ...l, style: HAIR_STYLES[g].includes(l.style as never) ? l.style : HAIR_STYLES[g][0] }));
  };
  /** 지도자를 한꺼번에 무작위로: 성별·이름·머리 모양·피부·머리색·역할·출신 배경 */
  const randomizeLeader = () => {
    const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
    const g = pick(["female", "male"] as const);
    setGender(g);
    setName(randomLeaderName(g, [name.trim(), ...followers.map((f) => f.name)]));
    setLook({ skin: Math.floor(Math.random() * SKINS.length), hair: Math.floor(Math.random() * HAIRS.length), style: pick(HAIR_STYLES[g]) });
    setRole(pick(ROLES));
    setBackground(pick(Object.keys(BACKGROUNDS) as BackgroundId[]));
    setTrait(pick(TRAIT_IDS));
    setSkill(rollSkill());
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
          leader: { name: leaderName, gender, role, look, background, trait, skill },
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
          <section className="wizard-leader">
            <div className="wizard-preview">
              <Hero id="p0" name={leaderName} gender={gender} role={role} look={look} size={150} />
              <b>{leaderName}</b>
              <small>
                지도자 · {ROLE_NAMES[role]} · {BACKGROUNDS[background].name}
              </small>
            </div>
            <div className="wizard-form">
              <div className="wizard-field">
                <label htmlFor="leader-name">이름</label>
                <div className="wizard-name-row">
                  <input
                    id="leader-name"
                    value={name}
                    maxLength={12}
                    placeholder="지도자 이름"
                    onChange={(e) => setName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="wizard-random-name"
                    aria-label="지도자 무작위로 정하기"
                    title="이름·성별·외모·역할·출신 배경을 한꺼번에 무작위로 정합니다"
                    onClick={randomizeLeader}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
                      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
                      <circle cx="8.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
                      <circle cx="15.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
                      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
                      <circle cx="8.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
                      <circle cx="15.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="wizard-field">
                성별
                <div className="wizard-chips">
                  {(["female", "male"] as Gender[]).map((g) => (
                    <button key={g} aria-pressed={gender === g} onClick={() => pickGender(g)}>
                      {g === "female" ? "여성" : "남성"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="wizard-field">
                머리 모양
                <div className="wizard-chips">
                  {HAIR_STYLES[gender].map((st) => (
                    <button key={st} aria-pressed={look.style === st} onClick={() => setLook({ ...look, style: st })}>
                      {STYLE_NAMES[st]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="wizard-field">
                피부
                <div className="wizard-swatches">
                  {SKINS.map((c, i) => (
                    <button
                      key={c}
                      aria-label={`피부 ${i + 1}`}
                      aria-pressed={look.skin === i}
                      style={{ background: css(c) }}
                      onClick={() => setLook({ ...look, skin: i })}
                    />
                  ))}
                </div>
              </div>
              <div className="wizard-field">
                머리색
                <div className="wizard-swatches">
                  {HAIRS.map((c, i) => (
                    <button
                      key={c}
                      aria-label={`머리색 ${i + 1}`}
                      aria-pressed={look.hair === i}
                      style={{ background: css(c) }}
                      onClick={() => setLook({ ...look, hair: i })}
                    />
                  ))}
                </div>
              </div>
              <div className="wizard-field">
                역할
                <div className="wizard-chips">
                  {ROLES.map((r) => (
                    <button key={r} aria-pressed={role === r} onClick={() => setRole(r)} title={ROLE_HINTS[r]}>
                      {ROLE_NAMES[r]}
                      <small>{ROLE_HINTS[r]}</small>
                    </button>
                  ))}
                </div>
              </div>
              <div className="wizard-field">
                출신 배경
                <div className="wizard-backgrounds">
                  {(Object.keys(BACKGROUNDS) as BackgroundId[]).map((id) => (
                    <button key={id} aria-pressed={background === id} onClick={() => setBackground(id)}>
                      <b>{BACKGROUNDS[id].name}</b>
                      <small>{BACKGROUNDS[id].description}</small>
                    </button>
                  ))}
                </div>
              </div>
              <div className="wizard-field">
                특성 <small className="wizard-sub">부하와 같은 특성 중 하나 · 숙련 {skill.toFixed(1)}{" "}
                  <button className="start-link" onClick={() => setSkill(rollSkill())}>↻ 숙련 다시 뽑기</button>
                </small>
                <div className="wizard-backgrounds">
                  {TRAIT_IDS.map((id) => (
                    <button key={id} aria-pressed={trait === id} onClick={() => setTrait(id)}>
                      <b className={TRAITS[id].good ? "" : "bad"}>{TRAITS[id].name}</b>
                      <small>{TRAITS[id].description}</small>
                    </button>
                  ))}
                </div>
              </div>
              {/* 시공 숙련: 쉘터 굴착은 시공 1 이상인 주민만 할 수 있다 */}
              {(() => {
                const c = startingConstruction(role, background === "engineer");
                return (
                  <p className={`wizard-construction ${c >= 1 ? "good" : ""}`}>
                    지도자 시공 숙련 <b>{Math.floor(c)}</b>
                    {c % 1 ? ` (다음 단계까지 ${Math.round((c % 1) * 100)}%)` : ""} ·{" "}
                    {c >= 1
                      ? "바로 쉘터 굴착을 할 수 있어요."
                      : "굴착하려면 시공 1이 필요해요. 기술자를 칸 공사·복구에 넣으면 오릅니다(기술자 집안이면 처음부터 1)."}
                  </p>
                );
              })()}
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
