// 화면 사이 작은 신호(운영실 → 지도 셸): 방문자 결정 카드 열기, 지도 탭 다시 누르면 구역 건물 목록 열고 닫기.
type Handler<T> = (value: T) => void;
function channel<T>() {
  const subs = new Set<Handler<T>>();
  return {
    emit: (value: T) => subs.forEach((f) => f(value)),
    on: (f: Handler<T>) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
  };
}
/** 운영실 주민 탭의 합류 대기에서 "결정"을 누르면 지도로 돌아가 그 사람의 결정 카드를 연다 */
export const visitorCard = channel<string>();
/** 지도 화면에서 하단 "지도" 탭을 다시 누르면 구역 건물 목록을 열고 닫는다 */
export const buildingList = channel<void>();
