// 비 줄기와 먼지 폭풍 입자. 안개는 CitySky의 안개 거리로만 표현한다.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
} from "three";
import { noise } from "./CityGeometry";
import type { Weather } from "../../weather";

const RAIN = 1400,
  DUST = 900,
  AREA_X = 75,
  AREA_Z = 62,
  TOP = 60;
const DROP = [0.35, -1.7, 0.12]; // 바람에 살짝 기운 빗줄기

export default function CityWeather({
  weather,
  paused,
}: {
  weather: Weather;
  paused: boolean;
}) {
  const rain = useRef<LineSegments>(null),
    dust = useRef<Points>(null);
  const rainGeometry = useMemo(() => {
    const g = new BufferGeometry(),
      a = new Float32Array(RAIN * 6);
    for (let i = 0; i < RAIN; i++) {
      const x = (noise(i + 1) * 2 - 1) * AREA_X,
        y = noise(i + 2) * TOP,
        z = (noise(i + 3) * 2 - 1) * AREA_Z;
      a.set([x, y, z, x + DROP[0], y + DROP[1], z + DROP[2]], i * 6);
    }
    g.setAttribute("position", new Float32BufferAttribute(a, 3));
    return g;
  }, []);
  const dustGeometry = useMemo(() => {
    const g = new BufferGeometry(),
      a = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++)
      a.set(
        [
          (noise(i + 11) * 2 - 1) * AREA_X,
          noise(i + 12) * 26,
          (noise(i + 13) * 2 - 1) * AREA_Z,
        ],
        i * 3,
      );
    g.setAttribute("position", new Float32BufferAttribute(a, 3));
    return g;
  }, []);
  const rainMaterial = useMemo(
      () =>
        new LineBasicMaterial({
          color: "#b9c6cf",
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      [],
    ),
    dustMaterial = useMemo(
      () =>
        new PointsMaterial({
          color: "#b8925e",
          size: 0.7,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      [],
    );
  useEffect(
    () => () => {
      rainGeometry.dispose();
      dustGeometry.dispose();
      rainMaterial.dispose();
      dustMaterial.dispose();
    },
    [rainGeometry, dustGeometry, rainMaterial, dustMaterial],
  );
  const raining = weather.kind === "rain" ? weather.intensity : 0,
    storm = weather.kind === "dust" ? weather.intensity : 0;
  useFrame((_, delta) => {
    rainMaterial.opacity = 0.32 * raining;
    dustMaterial.opacity = 0.55 * storm;
    if (rain.current) rain.current.visible = raining > 0.01;
    if (dust.current) dust.current.visible = storm > 0.01;
    if (paused) return;
    const step = Math.min(delta, 0.1);
    if (raining > 0.01) {
      const p = rainGeometry.attributes.position,
        a = p.array as Float32Array,
        fall = 48 * step;
      for (let i = 0; i < RAIN; i++) {
        const o = i * 6;
        let y = a[o + 1] - fall;
        let x = a[o] + fall * 0.2;
        if (y < 0) {
          y += TOP;
          x = (noise(i + y) * 2 - 1) * AREA_X;
        }
        if (x > AREA_X) x -= AREA_X * 2;
        a[o] = x;
        a[o + 1] = y;
        a[o + 3] = x + DROP[0];
        a[o + 4] = y + DROP[1];
      }
      p.needsUpdate = true;
    }
    if (storm > 0.01) {
      const p = dustGeometry.attributes.position,
        a = p.array as Float32Array,
        blow = 14 * step;
      for (let i = 0; i < DUST; i++) {
        const o = i * 3;
        let x = a[o] + blow * (0.7 + noise(i) * 0.6);
        if (x > AREA_X) x -= AREA_X * 2;
        a[o] = x;
        a[o + 1] += Math.sin(x * 0.1 + i) * step * 1.5;
        if (a[o + 1] < 0.3 || a[o + 1] > 28) a[o + 1] = 1 + noise(i + x) * 24;
      }
      p.needsUpdate = true;
    }
  });
  return (
    <>
      <lineSegments
        ref={rain}
        geometry={rainGeometry}
        material={rainMaterial}
        frustumCulled={false}
        visible={false}
      />
      <points
        ref={dust}
        geometry={dustGeometry}
        material={dustMaterial}
        frustumCulled={false}
        visible={false}
      />
    </>
  );
}
