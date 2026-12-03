// 현황판 자원(식량·식수·전력) 아이콘을 누르면 뜨는 수지 요약: 어디서 얼마나 나오고, 누가 얼마나 쓰는지.
import MessageDialog from "../../MessageDialog";
import { ECONOMY } from "../../config";
import { FACILITIES, RESOURCE_NAMES, facilityName } from "../../data";
import { economy, type EconomyFlow } from "../../economy";
import { living, storage } from "../../engine";
import { foodFactor } from "../../origins";
import type { GameState } from "../../model";

export type SummaryResource = "food" | "water" | "power";
export interface SummaryRow {
  label: string;
  note?: string;
  amount: number;
}
export interface ResourceSummary {
  production: SummaryRow[];
  consumption: SummaryRow[];
  produced: number;
  needed: number;
  /** 실제로 못 받은 양(부족) */
  unmet: number;
  /** 다음 한 시간의 실제 변화(창고 상한 반영) */
  delta: number;
  stock: number;
  cap: number;
  /** 지금 속도로 바닥나기(줄 때)·가득 차기(늘 때)까지 게임 시간 */
  hoursTo: number | null;
}

/** 화면과 떨어진 순수 계산(시험에서도 쓴다) */
export function summarize(s: GameState, key: SummaryResource, flow: EconomyFlow = economy(s)): ResourceSummary {
  const production: SummaryRow[] = [],
    consumption: SummaryRow[] = [];
  let roomsTotal = 0;
  for (const f of Object.values(flow.facilities))
    for (const r of f.rooms) {
      const v = r.output[key];
      if (v <= 1e-6) continue;
      roomsTotal += v;
      const worker = s.people.find((p) => p.id === r.worker);
      production.push({
        label: `${s.buildings[r.building].name} ${r.room + 1}번 칸 · ${facilityName(r.facility, s.buildings[r.building].rooms[r.room]?.level ?? 1)}`,
        note: [worker?.name, r.reason].filter(Boolean).join(" · ") || undefined,
        amount: v,
      });
    }
  const base = flow.production[key] - roomsTotal;
  if (base > 1e-6) {
    const crew = living(s).filter(
      (p) => flow.assignments[p.id]?.area === key && flow.assignments[p.id]?.room === undefined,
    );
    production.push({
      label: "쉘터 기초 작업",
      note: crew.length ? `${crew.length}명 · ${crew.map((p) => p.name).join(", ")}` : undefined,
      amount: base,
    });
  }
  production.sort((a, b) => b.amount - a.amount);

  const people = living(s);
  if (key === "power") {
    consumption.push({ label: "주민 생활 전력", amount: ECONOMY.consumption.power });
    const lighting = flow.livingPowerDemand - ECONOMY.consumption.power;
    if (lighting > 1e-6) consumption.push({ label: "밤 조명", note: "운영 중인 건물 수만큼", amount: lighting });
    for (const f of Object.values(flow.facilities))
      for (const r of f.rooms)
        if (r.powerDemand > 1e-6)
          consumption.push({
            label: `${s.buildings[r.building].name} ${r.room + 1}번 칸 · ${facilityName(r.facility, s.buildings[r.building].rooms[r.room]?.level ?? 1)}`,
            note: r.powerUsed < r.powerDemand - 1e-6 ? `전력 부족 · ${r.powerUsed.toFixed(2)}만 받음` : undefined,
            amount: r.powerDemand,
          });
  } else {
    const per = ECONOMY.consumption[key],
      ration = key === "food" && s.policy === "ration";
    const gluttons = key === "food" ? people.filter((p) => foodFactor(p) > 1).length : 0;
    consumption.push({
      label: `주민 ${people.length}명`,
      note: [
        `1명 ${(per * (ration ? ECONOMY.rationMultiplier : 1)).toFixed(2)}/h`,
        ration ? "절약 배급" : "",
        gluttons ? `대식가 ${gluttons}명 ×1.4` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      amount: flow.demand[key],
    });
  }
  const needed = flow.demand[key],
    stock = s.resources[key],
    cap = storage(s),
    delta = Math.min(cap, Math.max(0, stock + flow.delta[key])) - stock;
  return {
    production,
    consumption,
    produced: flow.production[key],
    needed,
    unmet: flow.unmet[key],
    delta,
    stock,
    cap,
    hoursTo:
      delta < -1e-6 ? stock / -delta : delta > 1e-6 && stock < cap ? (cap - stock) / delta : null,
  };
}

const n = (v: number) => (Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
const hoursText = (h: number) =>
  h >= 48 ? `약 ${Math.floor(h / 24)}일` : h >= 1 ? `약 ${Math.floor(h)}시간` : "1시간 안";

function Rows({ title, rows, total, empty }: { title: string; rows: SummaryRow[]; total: number; empty: string }) {
  return (
    <section className="ac-dialog-section">
      <h3>
        {title} <span className="ac-sum-total">{n(total)}/h</span>
      </h3>
      {rows.length ? (
        <ul className="ac-dialog-dead">
          {rows.map((r, i) => (
            <li key={`${r.label}-${i}`}>
              <span>
                {r.label}
                {r.note && <small className="ac-sum-note">{r.note}</small>}
              </span>
              <span>{n(r.amount)}/h</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ac-dialog-note">{empty}</p>
      )}
    </section>
  );
}

export default function ResourceSummaryDialog({
  game,
  resource,
  onClose,
}: {
  game: GameState;
  resource: SummaryResource;
  onClose: () => void;
}) {
  const sum = summarize(game, resource),
    name = RESOURCE_NAMES[resource],
    trend = Math.abs(sum.delta) < 0.01 ? "그대로" : sum.delta > 0 ? "증가" : "감소";
  return (
    <MessageDialog
      icon="info"
      wide
      title={`${name} 수지`}
      message={`보유 ${Math.floor(sum.stock)} / 창고 ${sum.cap} · 시간당 ${sum.delta >= 0 ? "+" : ""}${n(sum.delta)} ${trend}`}
      detail={
        sum.unmet > 1e-6
          ? `필요한 만큼 주지 못하고 있습니다(부족 ${n(sum.unmet)}/h).`
          : sum.hoursTo !== null
            ? sum.delta < 0
              ? `지금 속도면 ${hoursText(sum.hoursTo)} 뒤 바닥납니다.`
              : `지금 속도면 ${hoursText(sum.hoursTo)} 뒤 창고가 가득 찹니다.`
            : sum.delta > 0
              ? "창고가 가득 차서 더 쌓이지 않습니다."
              : undefined
      }
      onDismiss={onClose}
      confirm={{ label: "닫기", onClick: onClose }}
    >
      <Rows title="생산" rows={sum.production} total={sum.produced} empty="생산하는 곳이 없습니다." />
      <Rows title="소비" rows={sum.consumption} total={sum.needed} empty="쓰는 곳이 없습니다." />
    </MessageDialog>
  );
}
