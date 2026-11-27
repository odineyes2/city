import {
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  type ComponentRef,
} from "react";
import { MapControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, MOUSE } from "three";
const mouseButtons = {
  LEFT: MOUSE.PAN,
  MIDDLE: MOUSE.DOLLY,
  RIGHT: MOUSE.ROTATE,
};
import type { ViewSession } from "../ViewSession";
export type CameraAction =
  | "overview"
  | "focus"
  | "left"
  | "right"
  | "up"
  | "down"
  | "rotate-left"
  | "rotate-right"
  | "zoom-in"
  | "zoom-out"
  | "reset";
/** 도시 화면을 처음 열었을 때의 시점(위치·회전·확대). "처음 시점"이 여기로 돌아간다. */
export const INITIAL_CAMERA = {
  position: [10, 90, 35] as [number, number, number],
  target: [-40, 0, -30] as [number, number, number],
  zoom: 6.1,
};
export interface CameraIntent {
  action: CameraAction;
  serial: number;
}
export const clampTarget = (x: number, z: number) => ({
  x: Math.max(-65, Math.min(65, x)),
  z: Math.max(-50, Math.min(50, z)),
});
export default function CityCamera({
  intent,
  focus,
  session,
  active = true,
}: {
  intent: CameraIntent;
  focus: [number, number, number];
  session?: ViewSession;
  active?: boolean;
}) {
  const ref = useRef<ComponentRef<typeof MapControls>>(null),
    goal = useRef<{ target: Vector3; zoom: number; offset?: Vector3 } | null>(
      null,
    ),
    { camera, gl } = useThree();
  const remember = useCallback(() => {
    const c = ref.current;
    if (!c) return;
    const snapshot = {
      position: camera.position.toArray() as [number, number, number],
      target: c.target.toArray() as [number, number, number],
      zoom: camera.zoom,
    };
    if (session) session.cityCamera = snapshot;
    gl.domElement.dataset.camera = JSON.stringify(snapshot);
  }, [camera, gl, session]);
  const start = useCallback(() => {
    goal.current = null;
  }, []);
  useEffect(() => {
    const c = ref.current;
    if (c) {
      const saved = session?.cityCamera;
      if (saved) {
        camera.position.set(...saved.position);
        camera.zoom = saved.zoom;
        camera.updateProjectionMatrix();
        c.target.set(...saved.target);
      } else {
        camera.position.set(...INITIAL_CAMERA.position);
        camera.zoom = INITIAL_CAMERA.zoom;
        camera.updateProjectionMatrix();
        c.target.set(...INITIAL_CAMERA.target);
      }
      c.update();
      remember();
    }
  }, [session]);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (!active) {
      goal.current = null;
      const position = camera.position.clone(),
        target = c.target.clone(),
        zoom = camera.zoom;
      c.enableDamping = false;
      c.update();
      camera.position.copy(position);
      c.target.copy(target);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      c.update();
      remember();
    } else c.enableDamping = true;
  }, [active, camera, remember]);
  useEffect(() => {
    if (intent.serial === 0) return;
    const c = ref.current;
    if (!c) return;
    const target = c.target.clone();
    let zoom = camera.zoom;
    if (intent.action === "reset") {
      // 회전(대상에서 카메라까지의 방향)까지 처음으로 되돌린다.
      const start = new Vector3(...INITIAL_CAMERA.target);
      goal.current = {
        target: start,
        zoom: INITIAL_CAMERA.zoom,
        offset: new Vector3(...INITIAL_CAMERA.position).sub(start),
      };
      return;
    }
    if (intent.action === "overview") {
      target.set(0, 0, 0);
      zoom = 5.7;
    } else if (intent.action === "focus") {
      target.set(...focus);
      zoom = 11;
    } else if (intent.action.startsWith("rotate")) {
      const offset = camera.position.clone().sub(c.target);
      offset.applyAxisAngle(
        new Vector3(0, 1, 0),
        intent.action === "rotate-left" ? 0.25 : -0.25,
      );
      camera.position.copy(c.target).add(offset);
      c.update();
      return;
    } else if (intent.action === "zoom-in") zoom = Math.min(18, zoom * 1.2);
    else if (intent.action === "zoom-out") zoom = Math.max(4.5, zoom / 1.2);
    else {
      const amount = 7;
      if (intent.action === "left") target.x -= amount;
      if (intent.action === "right") target.x += amount;
      if (intent.action === "up") target.z -= amount;
      if (intent.action === "down") target.z += amount;
    }
    const bounded = clampTarget(target.x, target.z);
    target.set(bounded.x, 0, bounded.z);
    goal.current = { target, zoom };
  }, [intent.serial]);
  useFrame((_, delta) => {
    const c = ref.current;
    if (!c) return;
    if (goal.current) {
      const alpha = 1 - Math.exp(-Math.min(delta, 0.1) * 7),
        next = c.target.clone().lerp(goal.current.target, alpha),
        movement = next.clone().sub(c.target);
      camera.position.add(movement);
      c.target.copy(next);
      if (goal.current.offset) {
        const offset = camera.position.clone().sub(c.target);
        offset.lerp(goal.current.offset, alpha);
        camera.position.copy(c.target).add(offset);
      }
      camera.zoom += (goal.current.zoom - camera.zoom) * alpha;
      camera.updateProjectionMatrix();
      if (
        c.target.distanceTo(goal.current.target) < 0.03 &&
        Math.abs(camera.zoom - goal.current.zoom) < 0.02 &&
        (!goal.current.offset ||
          camera.position
            .clone()
            .sub(c.target)
            .distanceTo(goal.current.offset) < 0.05)
      ) {
        if (goal.current.offset) {
          camera.position.copy(c.target).add(goal.current.offset);
          c.update();
        }
        goal.current = null;
      }
    }
    const bounded = clampTarget(c.target.x, c.target.z),
      correction = new Vector3(
        bounded.x - c.target.x,
        -c.target.y,
        bounded.z - c.target.z,
      );
    camera.position.add(correction);
    c.target.add(correction);
    if (correction.lengthSq() > 1e-10) c.update();
  });
  return (
    <MapControls
      ref={ref}
      enabled={active}
      domElement={gl.domElement}
      mouseButtons={mouseButtons}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      screenSpacePanning={false}
      minPolarAngle={0.32}
      maxPolarAngle={1.05}
      minZoom={4.5}
      maxZoom={18}
      enableRotate
      onStart={start}
      onChange={remember}
    />
  );
}
