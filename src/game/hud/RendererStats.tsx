import { useSyncExternalStore } from "react";
import type { RenderMetrics } from "../performance";

// 성능(FPS) 표시는 평소 숨기고 백틱(`) 키로 켜고 끈다. 켠 상태는 이 기기에 기억한다.
// 휴대폰에서는 켜는 방법을 두지 않는다(사용자 결정). 측정값(data-*)은 숨겨도 늘 갱신돼 성능 검사가 읽는다.
const KEY = "ashen-city-fps";
let shown = (() => {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
})();
const subscribers = new Set<() => void>();
let listening = false;
function onKey(e: KeyboardEvent) {
  if (e.key !== "`" || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = e.target as HTMLElement | null;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
  shown = !shown;
  try {
    window.localStorage.setItem(KEY, shown ? "1" : "0");
  } catch {
    /* 기억 못 해도 이번 화면에서는 켜진다 */
  }
  subscribers.forEach((f) => f());
}
function subscribe(f: () => void) {
  // 키 듣기는 한 번만 붙이고 떼지 않는다(화면을 오가며 붙였다 떼면 듣는 수가 출렁인다)
  if (!listening) {
    window.addEventListener("keydown", onKey);
    listening = true;
  }
  subscribers.add(f);
  return () => {
    subscribers.delete(f);
  };
}
export default function RendererStats({
  metrics,
}: {
  metrics: RenderMetrics | null;
}) {
  const visible = useSyncExternalStore(subscribe, () => shown, () => false);
  return (
    <details
      hidden={!visible}
      className="renderer-stats"
      data-testid="renderer-stats"
      data-fps={metrics?.fps ?? 0}
      data-p95={metrics?.p95Ms ?? 0}
      data-sample={metrics?.sequence ?? 0}
    >
      <summary>
        {metrics ? `${metrics.fps} FPS` : "렌더링 측정 중"} <span>· 성능</span>
      </summary>
      <p>
        {metrics
          ? `${metrics.renderer === "three" ? "Three.js" : "PixiJS"} · 최근 ${metrics.frames}프레임 · p95 ${metrics.p95Ms}ms`
          : "장면이 준비된 후 실제 프레임을 측정합니다."}
      </p>
      {metrics && (
        <p>
          {metrics.calls >= 0
            ? `그리기 ${metrics.calls} · 도형 ${metrics.geometries} · 텍스처 ${metrics.textures}`
            : "GPU 객체·그리기 호출 수 미계측"}
        </p>
      )}
      <small>이 브라우저·현재 화면에서의 실측값입니다.</small>
    </details>
  );
}
