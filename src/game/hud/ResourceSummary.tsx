// 현황판 자원 아이콘을 누르면 뜨는 창.
// 식량·식수·전력·자재: 수지 요약(어디서 얼마나 나오고 누가 얼마나 쓰는지). 자재는 '앞으로 쓸 곳'을 덧붙인다.
// 부품: 시간당 흐름이 없어 '얻는 곳(탐사·의뢰) / 쓸 곳(업그레이드)'. 합성 알코올: 화학 창고 생산 / 게시판에 쓰는 양.
import MessageDialog from "../../MessageDialog";
import { ECONOMY, ROOMS } from "../../config";
import { FACILITIES, RESOURCE_NAMES, facilityName } from "../../data";
import { economy, type EconomyFlow } from "../../economy";
import { living, storage } from "../../engine";
import { atMaxLevel, expandQuote, nextExpandLevel } from "../../buildings";
import { expeditionPreview, scavengeable, upgradeBlocker, upgradeQuote } from "../../progression";
import { ALCOHOL, alcoholPostings } from "../../requests";
import { foodFactor } from "../../origins";
import type { GameState } from "../../model";

export type SummaryResource = "food" | "water" | "power" | "materials";
/** 현황판에서 누를 수 있는 모든 항목 */
export type SummaryTarget = SummaryResource | "parts" | "alcohol";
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
  } else if (key === "materials") {
    for (const f of Object.values(flow.facilities))
      for (const r of f.rooms)
        if ((r.materialDemand ?? 0) > 1e-6)
          consumption.push({
            label: `${s.buildings[r.building].name} ${r.room + 1}번 칸 · ${facilityName(r.facility, s.buildings[r.building].rooms[r.room]?.level ?? 1)}`,
            note: r.materialUsed < (r.materialDemand ?? 0) - 1e-6 ? `자재 부족 · ${r.materialUsed.toFixed(2)}만 받음` : "칸 유지",
            amount: r.materialDemand ?? 0,
          });
    consumption.sort((a, b) => b.amount - a.amount);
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

/** 업그레이드할 수 있는 칸(설계도·노트가 있고 최고 단계가 아닌 칸) */
export function upgradeTargets(s: GameState) {
  const out: { label: string; materials: number; parts: number }[] = [];
  for (const b of s.buildings) {
    if (b.owner !== "player" || b.status !== "operating") continue;
    b.rooms.forEach((r, i) => {
      if (!r.facility || upgradeBlocker(s, b, i)) return;
      const q = upgradeQuote(b, i);
      if (q)
        out.push({
          label: `${b.name} ${i + 1}번 칸 ${facilityName(r.facility, r.level ?? 1)} → ${facilityName(r.facility, q.next)}`,
          materials: q.materials,
          parts: q.parts,
        });
    });
  }
  return out;
}
/** 자재: 지금 모은 것으로 할 수 있는 큰 지출(참고) */
export function materialPlans(s: GameState) {
  const rows: { label: string; note?: string; amount: number }[] = [];
  const shelter = s.buildings[0];
  if (shelter && !shelter.project && !atMaxLevel(s, shelter))
    rows.push({ label: `쉘터 지하 ${nextExpandLevel(shelter) - 1}층 굴착`, note: "칸 1개", amount: expandQuote(s, shelter).materials });
  for (const b of s.buildings) {
    if (b.owner !== "player" || b.status !== "operating") continue;
    const empty = b.rooms.filter((r) => !r.facility && !r.build).length;
    if (empty)
      rows.push({
        label: `${b.name} 빈 칸 개척`,
        note: `${empty}칸 · 1칸 기준(적합도에 따라 ±15%)`,
        amount: Math.ceil(ROOMS.buildCost * b.repairDifficulty),
      });
  }
  const ups = upgradeTargets(s);
  if (ups.length)
    rows.push({
      label: `업그레이드할 수 있는 칸 ${ups.length}개 모두`,
      note: `부품 ${ups.reduce((n, u) => n + u.parts, 0)}도 필요`,
      amount: ups.reduce((n, u) => n + u.materials, 0),
    });
  return rows;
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
      {resource === "materials" && <PlanRows game={game} />}
    </MessageDialog>
  );
}

/** 자재 창의 '앞으로 쓸 곳': 한꺼번에 나가는 공사비(참고) */
function PlanRows({ game }: { game: GameState }) {
  const rows = materialPlans(game);
  return (
    <section className="ac-dialog-section">
      <h3>앞으로 쓸 곳 <span className="ac-sum-total">한 번에</span></h3>
      {rows.length ? (
        <ul className="ac-dialog-dead">
          {rows.map((r) => (
            <li key={r.label}>
              <span>
                {r.label}
                {r.note && <small className="ac-sum-note">{r.note}</small>}
              </span>
              <span>{r.amount}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ac-dialog-note">지금 자재를 크게 쓸 공사가 없습니다.</p>
      )}
    </section>
  );
}

function List({ title, total, rows, empty }: { title: string; total?: string; rows: { label: string; note?: string; value: string }[]; empty: string }) {
  return (
    <section className="ac-dialog-section">
      <h3>
        {title} {total && <span className="ac-sum-total">{total}</span>}
      </h3>
      {rows.length ? (
        <ul className="ac-dialog-dead">
          {rows.map((r, i) => (
            <li key={`${r.label}-${i}`}>
              <span>
                {r.label}
                {r.note && <small className="ac-sum-note">{r.note}</small>}
              </span>
              <span>{r.value}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ac-dialog-note">{empty}</p>
      )}
    </section>
  );
}

/** 부품: 얻는 곳(탐사·의뢰) / 쓸 곳(업그레이드) */
export function partsSummary(s: GameState) {
  const sources: { label: string; note?: string; value: string }[] = [];
  for (const b of s.buildings)
    if (scavengeable(b)) {
      const p = expeditionPreview(s, b, 1),
        busy = s.expeditions.some((e) => e.building === b.id);
      sources.push({
        label: `${b.name} 탐사`,
        note: `${busy ? "탐사대가 가 있음 · " : ""}1명 ${p.hours}시간 · 인원이 많을수록 더`,
        value: `약 ${p.parts}개`,
      });
    }
  for (const r of [...(s.requests ?? []), ...(s.board ?? [])])
    if (r.reward.kind === "parts")
      sources.push({
        label: `픽서 의뢰 · ${s.factions.find((f) => f.id === r.faction)?.name ?? "의뢰"}`,
        note: r.accepted ? "받은 의뢰" : "게시판에 걸림",
        value: `${r.reward.amount}개`,
      });
  const ups = upgradeTargets(s),
    need = ups.reduce((n, u) => n + u.parts, 0);
  return {
    stock: s.parts,
    sources,
    uses: ups.map((u) => ({ label: u.label, note: `자재 ${u.materials}`, value: `${u.parts}개` })),
    need,
    short: Math.max(0, need - s.parts),
  };
}

export function PartsDialog({ game, onClose }: { game: GameState; onClose: () => void }) {
  const p = partsSummary(game);
  return (
    <MessageDialog
      icon="info"
      wide
      title="부품"
      message={`보유 ${p.stock}개 · 시간마다 생기지 않고 탐사·의뢰로만 얻습니다`}
      detail={
        p.uses.length
          ? p.short
            ? `업그레이드할 수 있는 칸을 모두 올리려면 부품 ${p.need}개, ${p.short}개가 모자랍니다.`
            : `업그레이드할 수 있는 칸을 모두 올릴 만큼 있습니다(필요 ${p.need}개).`
          : undefined
      }
      onDismiss={onClose}
      confirm={{ label: "닫기", onClick: onClose }}
    >
      <List title="얻는 곳" rows={p.sources} empty="지금 부품을 얻을 곳이 없습니다. 도시를 탐색해 폐허를 찾거나 술집 게시판을 확인하세요." />
      <List
        title="쓸 곳"
        total={p.uses.length ? `합계 ${p.need}개` : undefined}
        rows={p.uses}
        empty="업그레이드할 수 있는 칸이 없습니다. 설계도가 있는 시설만 올릴 수 있습니다."
      />
    </MessageDialog>
  );
}

/** 합성 알코올: 화학 창고 생산 / 게시판에 쓰는 양 */
export function alcoholSummary(s: GameState, flow: EconomyFlow = economy(s)) {
  const stock = s.alcohol ?? 0,
    production = Object.values(flow.facilities).flatMap((f) =>
      f.rooms
        .filter((r) => (r.alcohol ?? 0) > 1e-6)
        .map((r) => ({
          label: `${s.buildings[r.building].name} ${r.room + 1}번 칸 · ${facilityName(r.facility, s.buildings[r.building].rooms[r.room]?.level ?? 1)}`,
          value: `${n(r.alcohol ?? 0)}/h`,
        })),
    );
  return { stock, perHour: flow.alcohol, production, extra: alcoholPostings(s) };
}

export function AlcoholDialog({ game, onClose }: { game: GameState; onClose: () => void }) {
  const a = alcoholSummary(game),
    full = a.stock >= ALCOHOL.max - 1e-6;
  return (
    <MessageDialog
      icon="info"
      wide
      title="합성 알코올"
      message={`보유 ${Math.floor(a.stock)} / 최대 ${ALCOHOL.max} · 시간당 +${n(full ? 0 : a.perHour)}`}
      detail={full ? "가득 찼습니다. 더 만들어도 쌓이지 않습니다." : undefined}
      onDismiss={onClose}
      confirm={{ label: "닫기", onClick: onClose }}
    >
      <List
        title="생산"
        total={`${n(a.perHour)}/h`}
        rows={a.production}
        empty="만드는 곳이 없습니다. 화학 창고 칸에 기술 주민을 배치하세요."
      />
      <List
        title="쓰는 곳"
        rows={[
          {
            label: "술집 게시판 갱신",
            note: `의뢰 한 건을 더 걸 때마다 ${ALCOHOL.perPosting} · 최대 ${ALCOHOL.maxExtra}건`,
            value:
              a.extra < 0 ? "알코올 없음 · 손님이 적다" : a.extra === 0 ? "더 걸 만큼 없음" : `다음 갱신 +${a.extra}건`,
          },
        ]}
        empty=""
      />
    </MessageDialog>
  );
}
