// 되찾는 구역의 사정: 누가 쥐고 있는지, 원래 주민 몇 명, 낡은 시설과 효율, 원래 주민의 신뢰.
// 건물 카드(지도)와 건물 정보 패널이 같이 쓴다. 규칙은 docs/design/LIBERATED_DISTRICTS.md.
import { facilityName } from "../../data";
import { LIBERATION } from "../../config";
import { needsRepair } from "../../buildings";
import type { Building, GameState } from "../../model";
import { josa, LOCAL_GANG } from "./ClaimCheck";
import { gangAt } from "../../engine";
import { GANGS } from "../../gangs";
import "./district-info.css";

export default function DistrictInfo({ game, building: b }: { game: GameState; building: Building }) {
  if (b.id === 0 || b.status === "unknown") return null;
  const locals = b.locals?.count ?? 0;
  const old = b.rooms[0]?.facility ?? b.oldFacility ?? null;
  if (b.owner !== "player") {
    const gang = gangAt(game, b);
    const ruler =
      game.factions.find((f) => f.id === b.owner)?.name ?? (gang ? GANGS[gang.id]?.name : null) ?? LOCAL_GANG;
    return (
      <div className="district-info" aria-label="구역 사정">
        <p>
          <b>{ruler}</b>{josa(ruler, "이", "가").slice(ruler.length)} {locals ? <>원래 주민 <b>{locals}명</b>을 쥐고 있어요.</> : "이 구역을 쥐고 있어요."}
        </p>
        {old && (
          <p className="district-sub">
            낡은 {josa(facilityName(old), "이", "가")} 돌고 있어요. 되찾으면 바로 조금씩 생산해요.
          </p>
        )}
      </div>
    );
  }
  const repair = needsRepair(b);
  const tribute = b.tribute;
  if (!repair && locals <= 0 && !tribute) return null;
  const trust = Math.round(b.locals?.trust ?? 0);
  return (
    <div className="district-info" aria-label="구역 사정">
      {tribute && (
        <p className="district-tribute">
          상납 중 · <b>{GANGS[tribute.gang]?.name ?? "갱단"}</b>에 생산 {Math.round(tribute.share * 100)}%
          <span className="district-sub"> — 갱단이 무너지면 끝나요.</span>
        </p>
      )}
      {repair && old && (
        <p>
          낡은 {facilityName(old)} · 효율 <b>{Math.round((b.condition ?? 1) * 100)}%</b>
          <span className="district-sub"> — 수리하면 제 효율로 돌아가고 칸이 열려요.</span>
        </p>
      )}
      {locals > 0 && (
        <div className="district-trust">
          <span>
            원래 주민 <b>{locals}명</b> · 신뢰 {trust}/{LIBERATION.joinAt}
          </span>
          <i aria-hidden>
            <em style={{ width: `${Math.min(100, (trust / LIBERATION.joinAt) * 100)}%` }} />
          </i>
          <small>
            {trust >= LIBERATION.joinAt
              ? "곧 한 명이 합류를 청해요."
              : "하루마다 쌓여요. 안정되고 수리돼 있으면 더 빨리, 식량·식수가 바닥나면 줄어요."}
          </small>
        </div>
      )}
    </div>
  );
}
