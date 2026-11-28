// 빛줄기: 해 뜨고 질 무렵, 낮게 깔린 햇빛이 스모그를 뚫고 폐허 사이로 길게 뻗는다.
// 진짜 빛 산란 계산 대신 해 방향으로 누운 반투명 띠 몇 장(더하기 혼합)으로 흉내 낸다.
// 깊이 검사를 하므로 건물이 띠를 가려, 건물 틈으로 새어 나오는 것처럼 보인다.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { Weather } from "../../weather";
import { skyState } from "./CitySky";
import { noise } from "./CityGeometry";

const COUNT = 9;

/** 띠 무늬: 땅 쪽 끝(아래)은 부드럽게 시작해 해 쪽(위)으로 갈수록 옅어지고, 가로는 가운데가 진하다. */
function shaftTexture() {
  const w = 64,
    h = 256,
    c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!,
    img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const t = 1 - y / (h - 1); // 0 = 땅 쪽, 1 = 해 쪽
    const along = Math.min(1, t / 0.12) * Math.pow(1 - t, 1.4);
    for (let x = 0; x < w; x++) {
      const u = (x / (w - 1)) * 2 - 1,
        across = Math.exp(-u * u * 3.2),
        streak = 0.75 + 0.25 * Math.sin(u * 9 + 1.3) * Math.sin(u * 23),
        a = Math.max(0, along * across * streak),
        i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 날씨별 빛줄기 세기: 옅은 안개·먼지에서 잘 보이고, 비에는 거의 없다 */
function weatherFactor(w: Weather) {
  const k = w.intensity;
  if (w.kind === "rain") return 1 - 0.9 * k;
  if (w.kind === "mist") return 0.8 + 0.4 * k;
  if (w.kind === "dust") return 0.9;
  return 0.75;
}

export default function CityLightShafts({
  weather,
  paused,
}: {
  weather: Weather;
  paused: boolean;
}) {
  const ref = useRef<InstancedMesh>(null),
    camera = useThree((s) => s.camera),
    texture = useMemo(shaftTexture, []),
    material = useMemo(
      () =>
        new MeshBasicMaterial({
          map: texture,
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          side: DoubleSide,
          fog: false,
          toneMapped: false,
        }),
      [texture],
    ),
    clock = useRef(0);
  // 띠마다 땅 쪽 끝의 자리·길이·폭·흔들림
  const shafts = useMemo(
    () =>
      Array.from({ length: COUNT }, (_, i) => ({
        x: -75 + noise(i + 300) * 150,
        z: -62 + noise(i + 310) * 124,
        length: 90 + noise(i + 320) * 90,
        width: 5 + noise(i + 330) * 11,
        phase: noise(i + 340) * 6.28,
        speed: 0.15 + noise(i + 350) * 0.25,
        drift: 2 + noise(i + 360) * 4,
      })),
    [],
  );
  useEffect(
    () => () => {
      texture.dispose();
      material.dispose();
    },
    [texture, material],
  );
  useLayoutEffect(() => {
    ref.current?.instanceMatrix.setUsage(DynamicDrawUsage);
  }, []);
  const factor = weatherFactor(weather);
  const tmp = useMemo(
    () => ({
      view: new Vector3(),
      side: new Vector3(),
      up: new Vector3(),
      normal: new Vector3(),
      center: new Vector3(),
      matrix: new Matrix4(),
      color: new Color(),
    }),
    [],
  );
  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    const strength = skyState.twilight * factor;
    mesh.visible = strength > 0.02;
    if (!mesh.visible) return;
    if (!paused) clock.current += Math.min(delta, 0.1);
    const t = clock.current,
      dir = skyState.sunDir;
    material.color.setRGB(...skyState.sun, SRGBColorSpace);
    // 띠는 해 방향(dir)으로 눕히고, 카메라를 향해 돌려 늘 넓게 보이게 한다.
    camera.getWorldDirection(tmp.view);
    tmp.side.crossVectors(dir, tmp.view).normalize();
    tmp.normal.crossVectors(tmp.side, dir).normalize();
    // 해를 가로지르는 방향으로 천천히 흘러 빛이 일렁이게
    const across = tmp.up.set(-dir.z, 0, dir.x).normalize();
    shafts.forEach((s, i) => {
      const sway = Math.sin(t * s.speed + s.phase) * s.drift;
      tmp.center
        .set(s.x + across.x * sway, 0.5, s.z + across.z * sway)
        .addScaledVector(dir, s.length / 2);
      tmp.matrix.makeBasis(
        tmp.side.clone().multiplyScalar(s.width),
        dir.clone().multiplyScalar(s.length),
        tmp.normal,
      );
      tmp.matrix.setPosition(tmp.center);
      mesh.setMatrixAt(i, tmp.matrix);
      // 띠마다 밝기가 천천히 숨 쉬듯 변한다
      const pulse = 0.55 + 0.45 * Math.sin(t * s.speed * 1.7 + s.phase * 2);
      mesh.setColorAt(i, tmp.color.setScalar(0.22 * strength * pulse));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, material, COUNT]}
      frustumCulled={false}
      raycast={() => null}
      renderOrder={5}
      visible={false}
    >
      <planeGeometry args={[1, 1]} />
    </instancedMesh>
  );
}
