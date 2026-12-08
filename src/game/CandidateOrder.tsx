import { useState } from "react";
import type { Person } from "../model";
import type { Duty } from "../residentDuty";
import "./candidate-order.css";

type Priorities = { expertise: boolean; idle: boolean };
type CandidateRules = {
  dutyFor: (person: Person) => Duty;
  specialty: (a: Person, b: Person) => number;
  eligible?: (person: Person) => boolean;
};

// 현재 선택과 기존 추천 순서는 유지한다. 두 옵션이 켜지면 유휴 그룹 안에서 특기순.
export function orderCandidates(
  candidates: readonly Person[], order: Priorities, { dutyFor, specialty, eligible }: CandidateRules,
) {
  if (!order.expertise && !order.idle) return candidates;
  const idle = order.idle
    ? new Set(candidates.filter((person) => dutyFor(person).kind === "idle").map((p) => p.id))
    : null;
  return [...candidates].sort((a, b) =>
    (eligible ? Number(eligible(b)) - Number(eligible(a)) : 0) ||
    (idle ? Number(idle.has(b.id)) - Number(idle.has(a.id)) : 0) ||
    (order.expertise ? specialty(a, b) : 0),
  );
}

export function useCandidateOrder() {
  const [order, setOrder] = useState<Priorities>({ expertise: false, idle: false });
  return { order, toggle: (key: keyof Priorities) => setOrder((value) => ({ ...value, [key]: !value[key] })) };
}

export default function CandidateOrder({
  control, basis,
}: { control: ReturnType<typeof useCandidateOrder>; basis: string }) {
  return (
    <div className="candidate-order" role="group" aria-label="후보 정렬">
      <button type="button" aria-pressed={control.order.expertise} onClick={() => control.toggle("expertise")}>
        특기 우선
      </button>
      <button type="button" aria-pressed={control.order.idle} onClick={() => control.toggle("idle")}>
        유휴 우선
      </button>
      {control.order.expertise && <small className="candidate-order-basis">{basis}</small>}
    </div>
  );
}
