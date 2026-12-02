// 지도자의 죽음을 다루는 결정 창: 위독 경고 · 계승(사망 원인·재임 업적·후계자 고르기) · 전멸.
// 모양은 모두 MessageDialog(넓은 창은 wide + 본문)를 쓴다.
import { useState } from "react";
import MessageDialog from "./MessageDialog";
import { ROLE_NAMES } from "./data";
import { formatClock } from "./daytime";
import { needDamage } from "./needs";
import { living, owned } from "./engine";
import { TRAITS } from "./origins";
import type { Command, GameState, Person } from "./model";
import {
  DEATH_ADVICE,
  DEATH_NAMES,
  deathText,
  reignFacts,
  spanText,
} from "./reign";

/** 재임 업적 표(지금 지배 건물·작위 포함) */
function ReignSummary({ game, until }: { game: GameState; until: number }) {
  const r = game.reign,
    facts = [
      { label: "재임 기간", value: spanText(until - r.since) },
      { label: "지배 건물", value: `${owned(game).length}곳` },
      ...(game.title === "baron" ? [{ label: "작위", value: "남작" }] : []),
      ...reignFacts(r),
    ];
  return (
    <section className="ac-dialog-section">
      <h3>재임 중 업적</h3>
      <dl className="ac-dialog-facts">
        {facts.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      {r.trackedFrom !== undefined && r.trackedFrom > r.since && (
        <p className="ac-dialog-note">
          업적은 {formatClock(r.trackedFrom)}부터 기록되었습니다. 그 전 일은 집계되지 않았습니다.
        </p>
      )}
    </section>
  );
}

const heirLine = (p: Person) =>
  [
    ROLE_NAMES[p.role],
    `사기 ${Math.round(p.morale)}`,
    `체력 ${Math.round(p.health)}`,
    `숙련 ${p.skill.toFixed(1)}`,
    p.trait ? TRAITS[p.trait].name : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** 결핍으로 체력이 위험선 아래로 떨어진 지도자: 시간을 멈추고 알린다 */
export function CrisisDialog({ game, act }: { game: GameState; act: (c: Command) => void }) {
  const c = game.crisis!,
    p = game.people.find((x) => x.id === c.person);
  if (!p) return null;
  const hours = Math.max(1, Math.ceil(p.health / Math.max(0.1, needDamage(game, p))));
  return (
    <MessageDialog
      icon="warning"
      tone="danger"
      title={`${p.name}이(가) 위독합니다.`}
      message={`${DEATH_NAMES[c.cause]}으로 체력이 ${Math.round(p.health)}까지 떨어졌습니다. 이대로면 약 ${hours}시간 뒤 지도자가 사망합니다. 시간을 멈췄습니다.`}
      detail={DEATH_ADVICE[c.cause]}
      confirm={{ label: "확인하고 대처하기", onClick: () => act({ type: "ack" }) }}
    />
  );
}

/** 지도자 사망: 원인 → 재임 업적 → 후계자 고르기 → 계승 또는 여정 종료 */
export function SuccessionDialog({ game, act }: { game: GameState; act: (c: Command) => void }) {
  const leader = game.people.find((p) => p.id === game.leader)!,
    heirs = [...living(game)].sort((a, b) => b.morale - a.morale),
    preset = heirs.find((p) => p.id === game.successor)?.id ?? heirs[0]?.id ?? null,
    [pick, setPick] = useState<string | null>(preset),
    chosen = heirs.find((p) => p.id === pick) ?? heirs.find((p) => p.id === preset),
    died = leader.death?.hour ?? game.hour,
    cause = leader.death?.cause ?? "unknown";
  return (
    <MessageDialog
      icon="crown"
      wide
      title={`${leader.name}의 뒤를 이어.`}
      message={`지도자 ${leader.name}이(가) 사망했습니다. 시간은 멈췄습니다. 공동체를 이을 사람을 고르거나 여정을 끝내세요.`}
      detail={`사망 원인: ${deathText(leader)}${leader.death?.hour !== undefined ? ` · ${formatClock(leader.death.hour)}` : ""}`}
      cancel={{ label: "여정 종료", onClick: () => act({ type: "end" }) }}
      confirm={{
        label: chosen ? `${chosen.name}에게 계승` : "계승할 사람 없음",
        disabled: !chosen,
        onClick: () => chosen && act({ type: "succeed", person: chosen.id }),
      }}
    >
      {DEATH_ADVICE[cause] && <p className="ac-dialog-advice">{DEATH_ADVICE[cause]}</p>}
      <ReignSummary game={game} until={died} />
      <section className="ac-dialog-section">
        <h3>후계자 지정</h3>
        <div className="ac-dialog-heirs" role="radiogroup" aria-label="후계자">
          {heirs.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.id === chosen?.id}
              className="ac-dialog-heir"
              onClick={() => setPick(p.id)}
            >
              <span className="dot" aria-hidden />
              <span>
                <strong>{p.name}</strong>
                <small>{heirLine(p)}</small>
              </span>
              {p.id === game.successor ? (
                <span className="tag">지정 후보</span>
              ) : p.id === heirs[0].id ? (
                <span className="tag">사기 최고</span>
              ) : (
                <span />
              )}
            </button>
          ))}
        </div>
      </section>
    </MessageDialog>
  );
}

/** 여정이 끝났을 때. 생존자가 없으면 전멸 기록(누가 무엇으로 쓰러졌는지)을 보여 준다 */
export function EndedDialog({
  game,
  onExport,
  onLoad,
  onNew,
}: {
  game: GameState;
  onExport: () => void;
  onLoad: () => void;
  onNew: () => void;
}) {
  const alive = living(game),
    leader = game.people.find((p) => p.id === game.leader),
    gone = game.people.filter((p) => p.departed),
    dead = game.people
      .filter((p) => !p.alive && !p.departed)
      .sort((a, b) => (b.death?.hour ?? -1) - (a.death?.hour ?? -1)),
    wiped = alive.length === 0,
    last = dead[0],
    counts = new Map<string, number>();
  for (const p of dead) {
    const k = DEATH_NAMES[p.death?.cause ?? "unknown"];
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const until = leader?.death?.hour ?? game.hour;
  return (
    <MessageDialog
      icon="flag"
      tone={wiped ? "danger" : "normal"}
      wide
      title={wiped ? "공동체가 전멸했습니다." : "이 공동체의 기록을 마칩니다."}
      message={
        wiped
          ? `마지막 생존자${last ? ` ${last.name}이(가) ${deathText(last)}(으)로` : "가"} 쓰러졌습니다. 이 도시에 남은 사람은 없습니다.`
          : "여정이 끝났습니다. 기록을 남기거나 새로운 여정을 떠나세요."
      }
      detail={`${formatClock(game.hour)} · 생존 주민 ${alive.length}명 · 지배 건물 ${owned(game).length}곳`}
      extra={[{ label: "기록 내보내기", onClick: onExport }]}
      cancel={{ label: "저장 불러오기", onClick: onLoad }}
      confirm={{ label: "새로운 여정", onClick: onNew }}
    >
      {wiped && last?.death && DEATH_ADVICE[last.death.cause] && (
        <p className="ac-dialog-advice">{DEATH_ADVICE[last.death.cause]}</p>
      )}
      {leader && <ReignSummary game={game} until={until} />}
      {gone.length > 0 && (
        <section className="ac-dialog-section">
          <h3>떠난 사람 {gone.length}명</h3>
          <ul className="ac-dialog-dead">
            {gone.map((p) => (
              <li key={p.id}>
                <span>{p.name}</span>
                <span>{formatClock(p.departed!.hour)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dead.length > 0 && (
        <section className="ac-dialog-section">
          <h3>
            잃은 사람 {dead.length}명 ·{" "}
            {[...counts].map(([k, n]) => `${k} ${n}`).join(", ")}
          </h3>
          <ul className="ac-dialog-dead">
            {dead.map((p) => (
              <li key={p.id}>
                <span>
                  {p.name}
                  {p.id === game.leader ? " (지도자)" : ""}
                </span>
                <span>
                  {deathText(p)}
                  {p.death?.hour !== undefined ? ` · ${formatClock(p.death.hour)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </MessageDialog>
  );
}
