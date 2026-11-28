// 깨진 유리창의 반짝임: 해가 낮게 깔릴 때, 해를 향한 폐건물 벽에서 남은 유리 조각이
// 해 각도와 맞는 순간만 번쩍인다. 외곽 폐허의 높은 건물 벽면에 점을 흩어 두고 셰이더로 깜빡인다.
import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  ShaderMaterial,
  Vector3,
} from "three";
import type { Weather } from "../../weather";
import { skyState } from "./CitySky";
import { noise } from "./CityGeometry";
import { outskirtsItems } from "./CityOutskirts";

const PER_FACE = 3;

function glintGeometry() {
  const positions: number[] = [],
    normals: number[] = [],
    phases: number[] = [];
  let seed = 0;
  for (const item of outskirtsItems()) {
    const [sx, sy, sz] = item.scale ?? [1, 1, 1];
    if (sy < 7) continue; // 높은 건물 벽만
    const [px, py, pz] = item.position,
      ry = item.rotation?.[1] ?? 0,
      cos = Math.cos(ry),
      sin = Math.sin(ry);
    // 네 벽면: 물체 기준 법선(±x, ±z)을 y축 회전만 반영해 세상 기준으로 돌린다.
    const faces: [number, number, number, number][] = [
      [1, 0, sx / 2, sz],
      [-1, 0, sx / 2, sz],
      [0, 1, sz / 2, sx],
      [0, -1, sz / 2, sx],
    ];
    for (const [lx, lz, half, span] of faces)
      for (let k = 0; k < PER_FACE; k++) {
        seed++;
        if (noise(seed + 12000) < 0.25) continue;
        const along = (noise(seed + 12100) - 0.5) * span * 0.85,
          height = (noise(seed + 12200) - 0.5) * sy * 0.8,
          // 물체 기준 자리: 벽에서 살짝 바깥
          ox = lx * (half + 0.06) + (lz !== 0 ? along : 0),
          oz = lz * (half + 0.06) + (lx !== 0 ? along : 0);
        positions.push(px + ox * cos + oz * sin, py + height, pz - ox * sin + oz * cos);
        normals.push(lx * cos + lz * sin, 0, -lx * sin + lz * cos);
        phases.push(noise(seed + 12300));
      }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.setAttribute("aNormal", new Float32BufferAttribute(normals, 3));
  g.setAttribute("aPhase", new Float32BufferAttribute(phases, 1));
  return g;
}

const vertexShader = /* glsl */ `
attribute vec3 aNormal;
attribute float aPhase;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uStrength;
uniform float uSize;
varying float vBright;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // 해를 향한 벽일수록, 그리고 각 유리 조각이 해 각도와 맞는 짧은 순간에만 빛난다.
  float facing = smoothstep(0.1, 0.65, dot(aNormal, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))));
  float rate = 0.35 + fract(aPhase * 7.31) * 0.9;
  float flash = pow(max(sin(uTime * rate + aPhase * 6.2832), 0.0), 28.0);
  float far = 1.0 - smoothstep(170.0, 240.0, length(position.xz));
  vBright = uStrength * facing * flash * far;
  gl_PointSize = vBright < 0.01 ? 0.0 : uSize * (0.7 + 0.8 * vBright);
}
`;
const fragmentShader = /* glsl */ `
uniform vec3 uColor;
varying float vBright;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float core = exp(-dot(p, p) * 9.0);
  // 가로·세로로 뻗는 빛살
  float rays = max(0.0, 1.0 - abs(p.y) * 10.0) * (1.0 - abs(p.x))
             + max(0.0, 1.0 - abs(p.x) * 10.0) * (1.0 - abs(p.y));
  float a = clamp((core * 1.2 + rays * 0.7) * vBright, 0.0, 1.0);
  gl_FragColor = vec4(mix(uColor, vec3(1.0), core * 0.6) * a, a);
}
`;

function weatherFactor(w: Weather) {
  const k = w.intensity;
  if (w.kind === "rain") return 1 - 0.9 * k;
  if (w.kind === "mist") return 1 - 0.6 * k;
  if (w.kind === "dust") return 1 - 0.6 * k;
  return 1;
}

export default function CityGlints({
  weather,
  paused,
}: {
  weather: Weather;
  paused: boolean;
}) {
  const dpr = useThree((s) => s.viewport.dpr),
    geometry = useMemo(glintGeometry, []),
    material = useMemo(
      () =>
        new ShaderMaterial({
          vertexShader,
          fragmentShader,
          uniforms: {
            uSunDir: { value: new Vector3(1, 0, 0) },
            uTime: { value: 0 },
            uStrength: { value: 0 },
            uSize: { value: 14 },
            uColor: { value: new Vector3(1, 0.8, 0.5) },
          },
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      [],
    );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  const factor = weatherFactor(weather);
  useFrame((_, delta) => {
    const u = material.uniforms;
    u.uStrength.value = Math.min(1, skyState.twilight * 1.6) * factor;
    if (!paused) u.uTime.value += Math.min(delta, 0.1);
    u.uSunDir.value.copy(skyState.sunDir);
    u.uColor.value.set(...skyState.sun);
    u.uSize.value = 22 * dpr;
  });
  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      raycast={() => null}
      renderOrder={6}
    />
  );
}
