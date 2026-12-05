// 명부 사람의 직업·나라·안드로이드 표시(주민 프로필·방문자 카드·새 게임 부하 카드가 같이 쓴다)
import type { RosterInfo } from "../../model";
import { JOBS, jobName } from "../../roster";
import { ANDROID } from "../../config";
import "./roster-line.css";

export default function RosterLine({ person }: { person: RosterInfo }) {
  const job = jobName(person.job);
  if (!job && !person.nation && !person.android) return null;
  return (
    <>
      <p className="resident-origin">
        {job && (
          <b title={person.job ? JOBS[person.job].description : undefined}>{job}</b>
        )}
        {person.nation && !person.android && <span>{job ? " · " : ""}{person.nation}</span>}
        {person.android && <em className="android-badge">{job ? " " : ""}안드로이드</em>}
      </p>
      {person.android && (
        <p className="resident-trait android">
          먹고 마시지 않음 · 생활 전력 {ANDROID.power}/h · 부상은 자재로 수리 · 사기 {ANDROID.morale} 고정
        </p>
      )}
    </>
  );
}
