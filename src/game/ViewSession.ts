// 화면 세션 전용이다. GameState/직렬화/경제/시간 계산에 포함하지 않는다.
export interface CityCameraState {
  position: [number, number, number];
  target: [number, number, number];
  zoom: number;
}
export interface InteriorCameraState {
  x: number;
  y: number;
  scale: number;
  /** 창 너비 맞춤 대비 확대 배율(1 = 맞춤) */
  zoom?: number;
}
export interface InteriorSession {
  camera?: InteriorCameraState;
  room: string;
  person: string;
}
export interface ViewSession {
  cityCamera?: CityCameraState;
  /** 도시 화면의 그리드(전략 지도) 보기 */
  cityGrid?: boolean;
  /** 도시 화면 조작 막대를 접어 두었는지 */
  cityToolbarFolded?: boolean;
  interiors: Record<number, InteriorSession>;
}
export const createViewSession = (): ViewSession => ({ interiors: {} });
