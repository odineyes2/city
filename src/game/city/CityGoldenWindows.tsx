// 황금 창문: 해가 낮게 깔릴 때 해를 향한 폐건물 벽의 남은 유리창이 햇빛을 되비쳐 금빛으로 빛난다.
// 실제처럼 깜빡이지 않고, 창마다 수십 초~몇 분에 걸쳐 천천히 밝아졌다 어두워진다.
// 폐허라 유리가 남은 창은 드문드문, 층과 칸의 격자 자리에만 둔다.
import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import type { Weather } from "../../weather";
import { skyState } from "./CitySky";
import { noise } from "./CityGeometry";
import { outskirtsItems } from "./CityOutskirts";

const FLOOR = 2.6,
  COLUMN = 1.9,
  WINDOW_W = 1.05,
  WINDOW_H = 1.15;

function buildWindows() {
  const matrices: Matrix4[] = [],
    normals: number[] = [],
    phases: number[] = [];
  const q = new Quaternion(),
    scale = new Vector3(WINDOW_W, WINDOW_H, 1),
    pos = new Vector3(),
    n = new Vector3();
  let seed = 0;
  for (const item of outskirtsItems()) {
    const [sx, sy, sz] = item.scale ?? [1, 1, 1];
    seed++;
    if (sy < 8) continue; // 여러 층짜리 건물만
    const [px, py, pz] = item.position,
      ry = item.rotation?.[1] ?? 0,
      cos = Math.cos(ry),
      sin = Math.sin(ry);
    const faces: [number, number, number, number][] = [
      [1, 0, sx / 2, sz],
      [-1, 0, sx / 2, sz],
      [0, 1, sz / 2, sx],
      [0, -1, sz / 2, sx],
    ];
    faces.forEach(([lx, lz, half, span], f) => {
      // 벽마다 유리가 남은 정도가 다르다(아예 없는 벽도 많다).
      const intact = noise(seed * 7 + f + 20000);
      if (intact < 0.35) return;
      const keep = (intact - 0.35) * 0.55,
        cols = Math.max(1, Math.floor((span - 0.8) / COLUMN)),
        rows = Math.max(1, Math.floor((sy - 1.5) / FLOOR)),
        facePhase = noise(seed * 7 + f + 20100);
      n.set(lx * cos + lz * sin, 0, -lx * sin + lz * cos);
      q.setFromUnitVectors(new Vector3(0, 0, 1), n);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const s = seed * 1000 + f * 200 + r * 17 + c;
          if (noise(s + 21000) > keep) continue;
          const along = (c - (cols - 1) / 2) * COLUMN,
            height = py - sy / 2 + 1.6 + r * FLOOR,
            ox = lx * (half + 0.05) + (lz !== 0 ? along : 0),
            oz = lz * (half + 0.05) + (lx !== 0 ? along : 0);
          pos.set(px + ox * cos + oz * sin, height, pz - ox * sin + oz * cos);
          matrices.push(new Matrix4().compose(pos, q, scale));
          normals.push(n.x, n.y, n.z);
          // 같은 벽의 창은 비슷한 때에 빛나되 조금씩 어긋난다
          phases.push(facePhase + noise(s + 21100) * 0.25);
        }
    });
  }
  return { matrices, normals, phases };
}

const vertexShader = /* glsl */ `
attribute vec3 aNormal;
attribute float aPhase;
uniform vec3 uSunDir;
uniform vec3 uViewDir;
uniform float uTime;
uniform float uStrength;
varying float vBright;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
  // 햇빛이 창에 맞고 보는 쪽(카메라)으로 되비치는 벽일수록 밝다: 벽 법선이 해 방향과 보는 방향의 가운데에 가까울 때.
  vec2 halfDir = normalize(normalize(uSunDir.xz) + normalize(uViewDir.xz));
  float facing = smoothstep(0.45, 0.9, dot(aNormal.xz, halfDir))
               * step(0.0, dot(aNormal.xz, uSunDir.xz));
  // 아주 느린 밝기 변화(주기 1~3분): 해가 조금씩 움직이며 반사각이 바뀌는 느낌
  float slow = 0.5 + 0.5 * sin(uTime * (0.035 + fract(aPhase * 5.7) * 0.05) + aPhase * 6.2832);
  float far = 1.0 - smoothstep(180.0, 245.0, length(world.xz));
  vBright = uStrength * facing * (0.25 + 0.75 * slow * slow) * far;
}
`;
const fragmentShader = /* glsl */ `
uniform vec3 uColor;
varying float vBright;
varying vec2 vUv;
void main() {
  // 가장자리가 부드러운 사각 창
  vec2 d = abs(vUv - 0.5) * 2.0;
  float edge = (1.0 - smoothstep(0.55, 1.0, d.x)) * (1.0 - smoothstep(0.5, 1.0, d.y));
  float a = clamp(edge * vBright, 0.0, 1.0);
  gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.93, 0.78), 0.35) * a, a);
}
`;

function weatherFactor(w: Weather) {
  const k = w.intensity;
  if (w.kind === "rain") return 1 - 0.85 * k;
  if (w.kind === "mist") return 1 - 0.5 * k;
  if (w.kind === "dust") return 1 - 0.5 * k;
  return 1;
}

export default function CityGoldenWindows({
  weather,
  paused,
}: {
  weather: Weather;
  paused: boolean;
}) {
  const mesh = useMemo(() => {
    const { matrices, normals, phases } = buildWindows(),
      geometry = new PlaneGeometry(1, 1),
      material = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uSunDir: { value: new Vector3(1, 0, 0) },
          uViewDir: { value: new Vector3(0.6, 0, 0.8) },
          uTime: { value: 0 },
          uStrength: { value: 0 },
          uColor: { value: new Vector3(1, 0.8, 0.5) },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
    geometry.setAttribute("aNormal", new InstancedBufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("aPhase", new InstancedBufferAttribute(new Float32Array(phases), 1));
    const m = new InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    m.frustumCulled = false;
    m.raycast = () => null;
    m.renderOrder = 6;
    return m;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial).dispose();
    },
    [mesh],
  );
  const factor = weatherFactor(weather),
    camera = useThree((s) => s.camera);
  useFrame((_, delta) => {
    const u = (mesh.material as ShaderMaterial).uniforms;
    const strength = Math.min(1, skyState.twilight * 1.2) * factor;
    mesh.visible = strength > 0.02;
    u.uStrength.value = 0.85 * strength;
    if (!paused) u.uTime.value += Math.min(delta, 0.1);
    u.uSunDir.value.copy(skyState.sunDir);
    camera.getWorldDirection(u.uViewDir.value).negate();
    u.uColor.value.set(...skyState.sun);
  });
  return <primitive object={mesh} />;
}
