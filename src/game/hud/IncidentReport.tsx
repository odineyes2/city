// 칸에 고장·침수가 새로 생기면 담당자가 장면 대화로 보고한다(그 칸 일꾼 → 같은 건물 일꾼 → 서린).
// 대화창 안에서 바로 대응(수리·임시 수리·배수·봉쇄)을 고르거나 "나중에"로 미룬다(지도 "!"·건물 안에서 계속 고칠 수 있다).
// 보고가 떠 있는 동안은 시간을 멈추고, 닫으면 원래 속도로 돌린다. 한 번에 하나씩, 다른 창이 떠 있으면 기다린다.
import { useEffect, useMemo, useRef, useState } from "react";
import SceneDialogue, { type SceneSpeaker } from "../dialogue/SceneDialogue";
import { economy } from "../../economy";
import { complexMain } from "../../buildings";
import { roomName } from "../../data";
import { CHOICE_NAMES, incidentChoices, incidentCost } from "../../incidents";
import { incidentLines } from "../../incidentLines";
import { cutoutOf, jobName } from "../../roster";
import { ROLE_NAMES } from "../../data";
import type { Command, GameState, Incident, Person, Speed } from "../../model";

const REPORTED: Incident["kind"][] = ["breakdown", "flood"];
const SEORIN: SceneSpeaker = {
  id: "seorin",
  name: "서린",
  note: "공동체 안내자",
  gender: "female",
  role: "engineer",
  cutout: "/mascot/seorin/concern.webp",
  side: "left",
};
/** 다른 창(판정·장면 대화·안내·메시지)이 떠 있으면 보고를 미룬다 */
const busy = () =>
  typeof document !== "undefined" &&
  !!document.querySelector(".ac-dialog-backdrop, .scene-backdrop, .guide-dialogue");

export default function IncidentReport({
  game,
  act,
  active,
  blocked,
}: {
  game: GameState;
  act: (c: Command) => void;
  /** 지도 화면이 앞에 있을 때만(운영실·건물 화면이 열려 있으면 기다린다) */
  active: boolean;
  /** 방문자 결정 카드처럼 다른 결정이 열려 있으면 기다린다 */
  blocked: boolean;
}) {
  const flow = useMemo(() => economy(game), [game]);
  // 칸마다 마지막으로 일하던 사람(고장이 나면 그 칸에서 빠지므로 직전 근무자를 기억해 둔다)
  const lastWorker = useRef(new Map<string, string>());
  useEffect(() => {
    for (const f of Object.values(flow.facilities))
      for (const r of f.rooms) if (r.worker) lastWorker.current.set(`${r.building}:${r.room}`, r.worker);
  }, [flow]);
  // 이미 있던 사건은 보고하지 않는다(불러온 판·화면 새로 열기)
  const seen = useRef(new Set(game.incidents.map((i) => i.id)));
  const [queue, setQueue] = useState<number[]>([]);
  useEffect(() => {
    const fresh = game.incidents.filter((i) => REPORTED.includes(i.kind) && !seen.current.has(i.id));
    for (const i of game.incidents) seen.current.add(i.id);
    if (fresh.length) setQueue((q) => [...q, ...fresh.map((i) => i.id)]);
  }, [game.incidents]);
  const [current, setCurrent] = useState<{ id: number; resume: Speed | null } | null>(null);
  // 다음 보고 꺼내기: 해결된 사건은 건너뛰고, 다른 창이 없을 때 시간을 멈추고 연다.
  // 게임 상태는 매 순간 바뀌므로 최신 값을 참조로 읽는다(의존에 넣으면 타이머가 계속 다시 걸린다)
  const latest = useRef({ game, act });
  latest.current = { game, act };
  const ending = game.ended || !!game.pendingSuccession;
  useEffect(() => {
    if (current || !queue.length || !active || blocked || ending) return;
    const timer = window.setInterval(() => {
      if (busy()) return;
      window.clearInterval(timer);
      const { game: g, act: run } = latest.current;
      const [id, ...rest] = queue;
      setQueue(rest);
      if (!g.incidents.some((i) => i.id === id)) return;
      const speed = g.clock.speed;
      if (speed > 0) run({ type: "speed", speed: 0 });
      setCurrent({ id, resume: speed > 0 ? speed : null });
    }, 400);
    return () => window.clearInterval(timer);
  }, [current, queue, active, blocked, ending]);
  const finish = (command?: Command) => {
    if (command) act(command);
    if (current?.resume) act({ type: "speed", speed: current.resume });
    setCurrent(null);
  };
  const incident = current ? game.incidents.find((i) => i.id === current.id) : undefined;
  // 대화 도중 다른 곳에서 해결됐으면 닫고 시간을 돌린다
  const gone = !!current && !incident;
  useEffect(() => {
    if (gone) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);
  if (!current || !incident) return null;
  const b = game.buildings[incident.building];
  const room = b?.rooms[incident.room];
  const where = `${b?.name ?? "건물"} ${room?.facility ? roomName(room) : `${incident.room + 1}번 칸`}`;
  // 보고자: 그 칸 일꾼 → 같은 단지 일꾼 → 서린
  const alive = (id?: string) => game.people.find((p) => p.id === id && p.alive) ?? null;
  const main = b ? complexMain(game, b) : null;
  const reporter: Person | null =
    alive(lastWorker.current.get(`${incident.building}:${incident.room}`)) ??
    (main ? (flow.facilities[main.id]?.workers.map((id) => alive(id)).find(Boolean) ?? null) : null);
  const spread =
    incident.kind === "flood" &&
    game.incidents.some((x) => x.id !== incident.id && x.building === incident.building && (x.kind === "flood" || x.kind === "sealed"));
  const lines = incidentLines(incident, {
    where,
    facility: room?.facility ?? null,
    spread,
    reporter: reporter ? reporter.trait : "seorin",
  });
  const speaker: SceneSpeaker = reporter
    ? {
        id: reporter.id,
        name: reporter.name,
        note: jobName(reporter.job) ?? ROLE_NAMES[reporter.role],
        gender: reporter.gender,
        role: reporter.role,
        look: reporter.look,
        cutout: cutoutOf(reporter.id),
        side: "left",
      }
    : SEORIN;
  const costText = (c: { materials: number; power: number }) =>
    [c.power ? `전력 ${c.power}` : "", c.materials ? `자재 ${c.materials}` : ""].filter(Boolean).join(" · ") || "비용 없음";
  return (
    <SceneDialogue
      key={incident.id}
      label={`${where} ${incident.kind === "flood" ? "침수" : "고장"} 보고`}
      place={`${where} · ${incident.kind === "flood" ? "침수" : "고장"} 보고`}
      speakers={{ reporter: speaker }}
      lines={lines.map((text) => ({ speaker: "reporter", text }))}
      choices={[
        { label: "나중에", hint: "지도 표시와 건물 안에서 계속 고칠 수 있어요", onClick: () => finish() },
        ...incidentChoices(incident).map((choice, i) => {
          const cost = incidentCost(game, incident, choice);
          const short = game.resources.materials < cost.materials || game.resources.power < cost.power;
          return {
            label: `${CHOICE_NAMES[choice]} · ${costText(cost)}`,
            hint: short ? "자원이 모자라요" : undefined,
            disabled: short,
            primary: i === 0,
            onClick: () => finish({ type: "incident", incident: incident.id, choice }),
          };
        }),
      ]}
    />
  );
}
