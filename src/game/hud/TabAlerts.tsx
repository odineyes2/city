// 운영실 탭 맨 위 카드: 쉘터 운영 탭의 운영 경고, 주민 탭의 합류 대기(지도 위에 떠 있던 창 대신, 하단 탭 배지와 짝).
import { constructionLevel } from "../../construction";
import { ROLE_NAMES } from "../../data";
import { jobName } from "../../roster";
import type { GameState } from "../../model";
import ResidentPortrait from "../building/ResidentPortrait";
import { visitorCard } from "./hudEvents";
import "./tab-alerts.css";

export function WarningCard({ warnings }: { warnings: string[] }) {
  if (!warnings.length) return null;
  return (
    <section className="tab-alert warn" aria-label="운영 경고">
      <h3>
        운영 경고 <em>{warnings.length}건</em>
      </h3>
      {warnings.map((w) => (
        <p key={w}>⚠ {w}</p>
      ))}
    </section>
  );
}

export function VisitorQueueCard({ game }: { game: GameState }) {
  if (!game.visitors.length) return null;
  return (
    <section className="tab-alert visitors" aria-label="합류 대기">
      <h3>
        합류 대기 <em>{game.visitors.length}명</em>
        <small>답하지 않으면 시간이 지나 떠나요</small>
      </h3>
      {game.visitors.map((v) => {
        const home = v.from !== undefined ? game.buildings[v.from] : undefined;
        return (
          <div className="tab-alert-row" key={v.id}>
            <ResidentPortrait id={v.id} name={v.name} gender={v.gender} role={v.role} morale={60} injured={false} look={v.look ?? null} size={36} />
            <span>
              <b>{v.name}</b>
              <small>
                {jobName(v.job) ?? ROLE_NAMES[v.role]} · 숙련 {v.skill.toFixed(1)}
                {constructionLevel(v) > 0 && ` · 시공 ${constructionLevel(v)}`}
                {home && ` · ${home.name} 원래 주민`}
              </small>
            </span>
            <em>{Math.max(0, v.leaves - game.hour)}시간</em>
            <button onClick={() => visitorCard.emit(v.id)} aria-label={`${v.name} 합류 결정`}>
              결정
            </button>
          </div>
        );
      })}
    </section>
  );
}
