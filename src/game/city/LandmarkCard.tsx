// 외곽 구조물 프로필 카드: 건물 카드와 같은 자리·모양. 기능 칸은 잠겨 있고, 앞으로 생길 기능 버튼은
// 숨긴 채로 둔다(기능을 열 때 hidden만 풀면 된다).
import { Construction, Droplets, Mountain, Route, Waves } from "lucide-react";
import type { Landmark } from "./landmarks";

const ICONS = {
  dam: Waves,
  water: Droplets,
  mountain: Mountain,
  road: Route,
  bridge: Construction,
};

export default function LandmarkCard({ landmark }: { landmark: Landmark }) {
  const Icon = ICONS[landmark.icon];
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
        {landmark.facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="landmark-actions" aria-disabled="true">
        <p>아직 이곳에서 할 수 있는 일이 없습니다.</p>
        {landmark.actions.map((action) => (
          <button key={action} type="button" disabled hidden>
            {action}
          </button>
        ))}
      </div>
    </section>
  );
}
