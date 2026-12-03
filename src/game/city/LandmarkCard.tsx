// 외곽 구조물 프로필 카드: 건물 카드와 같은 자리·모양. 기능 칸은 잠겨 있고, 앞으로 생길 기능 버튼은
// 숨긴 채로 둔다(기능을 열 때 hidden만 풀면 된다).
import { Construction, Droplets, Mountain, Route, Waves } from "lucide-react";
import type { Landmark } from "./landmarks";
import type { Command, GameState } from "../../model";
import { siteById, siteStock, siteVisits } from "../../sites";
import ExpeditionControl from "./ExpeditionControl";

const ICONS = {
  dam: Waves,
  water: Droplets,
  mountain: Mountain,
  road: Route,
  bridge: Construction,
};

export default function LandmarkCard({
  landmark,
  game,
  act,
}: {
  landmark: Landmark;
  game?: GameState;
  act?: (c: Command) => void;
}) {
  const Icon = ICONS[landmark.icon],
    site = siteById(landmark.id),
    // '조사' 줄: 탐사한 적이 있으면 남은 양
    visited = !!(game && site && game.siteVisits?.[site.id]),
    facts = landmark.facts.map(([label, value]) =>
      label === "조사" && game && site
        ? ([label, visited ? `탐사함 · ${siteStock(siteVisits(game, site.id))}` : value] as const)
        : ([label, value] as const),
    );
  return (
    <section
      className="city-selection landmark-selection"
      aria-label="선택한 구조물"
      data-landmark={landmark.id}
    >
      <div className="selection-hero landmark-hero">
        <Icon size={46} strokeWidth={1.2} aria-hidden />
        <div className="selection-heading">
          <span>{landmark.code}</span>
          <small>외곽 구조물</small>
        </div>
      </div>
      <h2>{landmark.name}</h2>
      <p>{landmark.kind}</p>
      <p className="landmark-summary">{landmark.summary}</p>
      <dl className="landmark-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {game && act && site && <ExpeditionControl game={game} act={act} site={site} />}
      <div className="landmark-actions" aria-disabled="true">
        {!site && <p>아직 이곳에서 할 수 있는 일이 없습니다.</p>}
        {landmark.actions.map((action) => (
          <button key={action} type="button" disabled hidden>
            {action}
          </button>
        ))}
      </div>
    </section>
  );
}
