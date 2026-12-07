// 명부 사람의 직업·나라·안드로이드 표시(주민 프로필·방문자 카드·새 게임 부하 카드가 같이 쓴다)
import type { RosterInfo } from "../../model";
import { JOBS, jobName, rosterById } from "../../roster";
import { ANDROID } from "../../config";
import "./roster-line.css";

// 직업은 모두 '전 직업'이다: 무너진 도시에서 합류하는 사람은 지금은 모두 무직이고, 실제로 하는 일은 일터 배정이다.
export default function RosterLine({ person }: { person: RosterInfo & { id?: string } }) {
  const job = jobName(person.job);
  // 전직 갱단원이면 어느 조직이었는지(명부)
  const formerGang = person.id ? rosterById(person.id)?.formerGang : undefined;
  if (!job && !person.nation && !person.android) return null;
  return (
    <>
      <p className="resident-origin">
        {job && (
          <>
            <span className="roster-label">전 직업</span>
            <b title={person.job ? JOBS[person.job].description : undefined}>{job}</b>
          </>
        )}
        {person.nation && !person.android && <span>{job ? " · " : ""}{person.nation}</span>}
        {person.android && <em className="android-badge">{job ? " " : ""}안드로이드</em>}
        {formerGang && <span> · {formerGang} 출신</span>}
      </p>
      {person.android && (
        <p className="resident-trait android">
          먹고 마시지 않음 · 생활 전력 {ANDROID.power}/h · 부상은 자재로 수리 · 사기 {ANDROID.morale} 고정
        </p>
      )}
    </>
  );
}
