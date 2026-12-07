// 되찾은 그 자리에서 원래 주민 한 명이 합류를 청하는 장면. 대사는 src/recruitLines.ts, 받기/미루기는 방문자 명령을 쓴다.
import { useState } from "react";
import SceneDialogue from "../dialogue/SceneDialogue";
import { capacity, living } from "../../engine";
import { cutoutOf, jobName } from "../../roster";
import { ROLE_NAMES } from "../../data";
import { recruitLines } from "../../recruitLines";
import type { Command, GameState } from "../../model";

export default function RecruitScene({
  game,
  act,
  visitor,
  gang,
  onClose,
}: {
  game: GameState;
  act: (c: Command) => void;
  visitor: string;
  gang: string;
  onClose: () => void;
}) {
  // 장면을 여는 순간의 사람·대사를 붙잡는다(받아들이면 방문자 목록에서 빠진다)
  const [scene] = useState(() => {
    const v = game.visitors.find((x) => x.id === visitor);
    if (!v) return null;
    const full = living(game).length >= capacity(game);
    const home = v.from !== undefined ? game.buildings[v.from] : undefined;
    const leader = game.people.find((p) => p.id === game.leader && p.alive) ?? game.people.find((p) => p.alive);
    return {
      place: `${home?.name ?? "되찾은 구역"} · ${v.onSite === "battle" ? "정복 전투" : "평화 협상"} 직후`,
      v,
      full,
      leader,
      lines: recruitLines(v, { kind: v.onSite ?? "negotiate", building: home?.name ?? "이 구역", gang, full }),
    };
  });
  if (!scene) return null;
  const { v, full, leader, lines, place } = scene;
  return (
    <SceneDialogue
      label={`${v.name}의 합류 요청`}
      place={place}
      speakers={{
        joiner: {
          id: v.id,
          name: v.name,
          note: jobName(v.job) ?? ROLE_NAMES[v.role],
          gender: v.gender,
          role: v.role,
          look: v.look ?? null,
          cutout: cutoutOf(v.id),
          side: "right",
        },
        leader: leader
          ? { id: leader.id, name: leader.name, note: "지도자", gender: leader.gender, role: leader.role, look: leader.look, cutout: cutoutOf(leader.id), side: "left" }
          : { id: "leader", name: "지도자", gender: "female", role: "guard", side: "left" },
      }}
      lines={lines}
      choices={
        full
          ? [{ label: "알겠어요", primary: true, onClick: onClose }]
          : [
              {
                label: "다음에",
                onClick: () => {
                  act({ type: "visitor", visitor: v.id, accept: false });
                  onClose();
                },
              },
              {
                label: "받아들이기",
                primary: true,
                onClick: () => {
                  act({ type: "visitor", visitor: v.id, accept: true });
                  onClose();
                },
              },
            ]
      }
    />
  );
}
