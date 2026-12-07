// 전투·협상 전 이야기 장면(큰 장면 대화): 갱단 첫 대면(전투·협상 각각 한 번), 행동대장·두목과의 첫 대면.
// 한 판에 한 번만(본 장면은 게임 저장의 scenes에 기록). 비교 창에서 출전자·확률을 보고 "주사위 굴리기"를 누르면 나오고,
// 장면 끝에서 "주사위를 굴린다"를 고르면 그대로 주사위가 굴러간다. 장면이 떠 있는 동안 시간을 멈춘다.
import { useEffect, useRef } from "react";
import SceneDialogue, { type SceneSpeaker } from "../dialogue/SceneDialogue";
import { enemySquad, gangAt, gangLeadersAt } from "../../engine";
import { FIRST_AFTER, FIRST_SCENE, GANGS, gangCutout, type GangMember, type Outcome } from "../../gangs";
import { cutoutOf } from "../../roster";
import { josa } from "../../korean";
import type { Command, GameState, Speed } from "../../model";

type Kind = "secure" | "negotiate";
export interface PendingScene {
  key: string;
  gang: string;
  speaker: GangMember;
  lines: [string, string, string];
}

/** 이 건물에서 이 방식으로 처음 맞닥뜨리는 장면(없으면 null) */
export function pendingGangScene(game: GameState, buildingId: number, kind: Kind): PendingScene | null {
  const b = game.buildings[buildingId];
  const g = b ? gangAt(game, b) : null;
  if (!b || !g || !GANGS[g.id]) return null;
  const seen = new Set(game.scenes ?? []);
  const mode = kind === "secure" ? "battle" : "negotiate";
  const leaders = gangLeadersAt(game, b);
  const boss = leaders.find((m) => m.rank === "boss"),
    leader = (boss ?? leaders[0])?.lines ? (boss ?? leaders[0]) : undefined;
  if (leader?.lines) {
    const key = `${g.id}:${leader.id}`;
    return seen.has(key) ? null : { key, gang: g.id, speaker: leader, lines: leader.lines[mode] };
  }
  const key = `first-${mode}`;
  if (seen.has(key)) return null;
  const grunt =
    enemySquad(game, b).find((u) => u.member.rank === "grunt")?.member ??
    GANGS[g.id].members.find((m) => m.rank === "grunt");
  return grunt ? { key, gang: g.id, speaker: grunt, lines: FIRST_SCENE[mode] } : null;
}

export default function GangScene({
  game,
  act,
  building,
  kind,
  scene,
  after,
  onDone,
}: {
  game: GameState;
  act: (c: Command) => void;
  building: number;
  kind: Kind;
  scene: PendingScene;
  /** 있으면 판정 뒤 결과 장면(상대 한마디 → 지도자의 대답) */
  after?: Outcome;
  /** go: 판정 창으로 이어 가기, false면 물러나기(결과 장면은 늘 true) */
  onDone: (go: boolean) => void;
}) {
  // 장면 동안 시간을 멈추고, 끝나면 원래 속도로
  const resume = useRef<Speed | null>(null);
  useEffect(() => {
    if (game.clock.speed > 0) {
      resume.current = game.clock.speed;
      act({ type: "speed", speed: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const finish = (go: boolean) => {
    if (!after) act({ type: "scene", scene: scene.key });
    if (resume.current) act({ type: "speed", speed: resume.current });
    onDone(go);
  };
  const def = GANGS[scene.gang];
  const b = game.buildings[building];
  const us = game.people.find((p) => p.id === game.leader && p.alive) ?? game.people.find((p) => p.alive);
  const fill = (s: string) =>
    s
      .replaceAll("{gangTopic}", josa(def?.name ?? "갱단", "은", "는"))
      .replaceAll("{gang}", def?.name ?? "갱단")
      .replaceAll("{buildingObj}", josa(b?.name ?? "이곳", "을", "를"))
      .replaceAll("{buildingTopic}", josa(b?.name ?? "이곳", "은", "는"))
      .replaceAll("{building}", b?.name ?? "이곳")
      .replaceAll("{leader}", us?.name ?? "지도자");
  const them: SceneSpeaker = {
    id: `gang-${scene.speaker.id}`,
    name: scene.speaker.alias ? `${scene.speaker.name} "${scene.speaker.alias}"` : scene.speaker.name,
    note: `${def?.name ?? "갱단"} ${scene.speaker.title}`,
    gender: scene.speaker.gender,
    role: "guard",
    cutout: gangCutout(scene.gang, scene.speaker.id),
    side: "right",
  };
  const ours: SceneSpeaker = us
    ? { id: us.id, name: us.name, note: "지도자", gender: us.gender, role: us.role, look: us.look, cutout: cutoutOf(us.id), side: "left" }
    : { id: "leader", name: "지도자", gender: "female", role: "guard", side: "left" };
  const battle = kind === "secure";
  if (after) {
    const pair: [string, string] = scene.speaker.lines
      ? [scene.speaker.lines.after[after], scene.speaker.lines.reply[after]]
      : FIRST_AFTER[after];
    const won = after === "battleWon" || after === "negotiateWon";
    return (
      <SceneDialogue
        variant="cinematic"
        label={`${b?.name ?? ""} ${battle ? "전투" : "협상"} 뒤 대화`}
        place={`${b?.name ?? ""} · ${battle ? "정복 전투" : "평화 협상"} ${won ? (battle ? "승리" : "성공") : battle ? "패배" : "결렬"}`}
        kicker={won ? (battle ? "VICTORY" : "DEAL") : battle ? "DEFEAT" : "NO DEAL"}
        speakers={{ them, us: ours }}
        lines={[
          { speaker: "them", text: fill(pair[0]) },
          { speaker: "us", text: fill(pair[1]) },
        ]}
        choices={[{ label: "확인", primary: true, onClick: () => finish(true) }]}
      />
    );
  }
  return (
    <SceneDialogue
      variant="cinematic"
      label={`${b?.name ?? ""} ${battle ? "전투" : "협상"} 전 대화`}
      place={`${b?.name ?? ""} · ${battle ? "정복 전투" : "평화 협상"} 직전`}
      kicker={scene.speaker.rank === "boss" ? "FINAL" : scene.speaker.rank === "lieutenant" ? "LIEUTENANT" : battle ? "ENCOUNTER" : "PARLEY"}
      speakers={{ them, us: ours }}
      lines={[
        { speaker: "them", text: fill(scene.lines[0]) },
        { speaker: "us", text: fill(scene.lines[1]) },
        { speaker: "them", text: fill(scene.lines[2]) },
      ]}
      choices={[
        { label: "물러난다", hint: "비용 없이 돌아간다", onClick: () => finish(false) },
        {
          label: "주사위를 굴린다",
          hint: battle ? "정한 출전자로 싸운다" : "조건을 걸고 담판을 짓는다",
          primary: true,
          onClick: () => finish(true),
        },
      ]}
    />
  );
}
