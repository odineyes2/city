// 서린의 첫 안내(새 게임 처음에만). 끝나거나 건너뛰면 그 판에서는 다시 나오지 않는다.
// 이후 안내는 퀘스트 기능으로 옮길 예정이라, 언제든 불러 묻는 "물어보기"는 두지 않는다.
export type GuideExpression = "neutral" | "welcome" | "concern" | "explain";
export interface GuideMessage { title: string; text: string; expression: GuideExpression; destination?: "management" | "building"; /** 첫 안내에서 빛나는 테두리로 짚을 화면 요소(CSS 선택자) */ spot?: string }
const lessons: GuideMessage[] = [
  { title: "다시 불을 켜는 도시", text: "안녕하세요, 서린이에요. 이 쉘터에서 도시의 재건을 함께 살펴볼게요. 왼쪽 드래그로 이동하고, 오른쪽 드래그로 회전해 보세요. 휠로 가까이 볼 수 있어요.", expression: "welcome" },
  { title: "먼저 거점 안으로", text: "확보한 건물의 ‘내부 보기’를 열면 실제 주민과 작업을 볼 수 있어요. 건물과 운영실은 도시 위에 열리고, X나 Escape로 닫으면 같은 도시로 돌아와요. 아래 ‘지도’를 한 번 더 누르면 구역 건물 목록이 나와요.", expression: "explain", destination: "building", spot: ".world-dock button[aria-current=page]" },
  { title: "갱단에게서 구역을 되찾아요", text: "이웃 건물에는 원래 주민과 낡은 시설이 있고, 토착 갱단이 쥐고 있어요. 평화 협상이나 정복 전투로 되찾으면 낡은 시설이 바로 조금씩 돌아요. 수리하면 제 효율로 돌아가고 칸이 열려요. 원래 주민은 우리를 믿게 되면 하나둘 합류해요. 합류를 기다리는 사람은 아래 ‘주민’ 탭에 숫자로 떠요.", expression: "explain", destination: "management", spot: ".world-dock button[aria-current=page]" },
  { title: "주민과 자원의 균형", text: "위쪽 줄에서 자원과 주민을 늘 볼 수 있어요. 운영실에서는 생산·필요량·미공급을 함께 확인하세요. 주민은 우선순위에 따라 스스로 배정되고, 부상자는 작업에서 빠질 수 있어요.", expression: "neutral", destination: "management", spot: ".world-stock" },
  { title: "이 도시의 지도자가 되려면", text: "공동체를 안정시키고 귀족과 관계를 쌓으면 남작을 요청할 수 있어요. 아래 ‘외교’에서 서약과 의무를 비교해 직접 결정하세요. 저는 대신 계약하거나 전쟁을 시작하지 않아요.", expression: "explain", destination: "management", spot: ".world-dock button:last-child" },
];
export const LESSON_COUNT = lessons.length;
const TOUCH_FIRST = "안녕하세요, 서린이에요. 이 쉘터에서 도시의 재건을 함께 살펴볼게요. 한 손가락으로 끌어 지도를 옮기고, 두 손가락을 벌리거나 비틀어 확대·회전해 보세요.";
/** 첫 안내 한 단계. touch: 휴대폰·태블릿처럼 손가락으로 조작하는 화면이면 첫 단계 문구를 손가락 조작으로 바꾼다. */
export function guideMessage(step: number, touch = false): GuideMessage {
  const lesson = lessons[Math.max(0, Math.min(lessons.length - 1, Math.floor(step) || 0))];
  return touch && lesson === lessons[0] ? { ...lesson, text: TOUCH_FIRST } : lesson;
}
