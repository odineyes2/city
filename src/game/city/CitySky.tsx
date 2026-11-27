// 하루의 빛. 하늘은 보이지 않으므로 배경·안개 색, 해/달의 방향과 색, 창빛 세기로 시간대를 보여 준다.
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Material,
  Mesh,
  SRGBColorSpace,
  Vector3,
} from "three";
import { HAZE, setHaze } from "./CityOutskirts";
import type { Weather } from "../../weather";

/** 이번 프레임의 밤 강조(0–1). 빛 번짐·창빛이 읽는다. */
export const skyState = { glow: 0 };
type Sky = ReturnType<typeof skyAt> & { fogNear: number; fogFar: number };
const tint = (
  c: [number, number, number],
  to: string,
  t: number,
): [number, number, number] => {
  const target = rgb(to);
  return c.map((v, i) => mix(v, target[i], t)) as [number, number, number];
};
/** 날씨가 하늘 값을 바꾼다: 안개는 가깝고 희게, 비는 어둡고 푸르게, 먼지는 누렇고 탁하게. */
export function applyWeather(base: ReturnType<typeof skyAt>, w: Weather): Sky {
  const k = w.intensity,
    day = Math.min(1, base.sunI / 2.4),
    sky: Sky = { ...base, fogNear: 85, fogFar: 230 };
  if (w.kind === "mist") {
    // 도시(카메라에서 약 100–160)는 보이게 두고 외곽부터 희게 잠기게 한다.
    sky.haze = tint(base.haze, day > 0.3 ? "#c3c8bb" : "#3a4350", 0.35 * k);
    sky.fogNear = 85 + 25 * k;
    sky.fogFar = 230 - 45 * k;
    sky.sunI *= 1 - 0.25 * k;
  } else if (w.kind === "rain") {
    sky.haze = tint(base.haze.map((v) => v * (1 - 0.35 * k)) as Sky["haze"], "#3e4a57", 0.35 * k);
    sky.sun = tint(base.sun, "#b8c4cc", 0.5 * k);
    sky.sunI *= 1 - 0.6 * k;
    sky.hemiI *= 1 - 0.25 * k;
    sky.fogFar = 230 - 30 * k;
    sky.glow = Math.min(1, base.glow + 0.35 * k);
  } else if (w.kind === "dust") {
    sky.haze = tint(base.haze, day > 0.3 ? "#a3855a" : "#4a3b2c", 0.65 * k);
    sky.sun = tint(base.sun, "#e0a060", 0.6 * k);
    sky.sunI *= 1 - 0.5 * k;
    sky.fogNear = 85 + 10 * k;
    sky.fogFar = 230 - 55 * k;
    sky.glow = Math.min(1, base.glow + 0.2 * k);
  }
  return sky;
}

type Key = {
  at: number;
  haze: string;
  sun: string;
  sunI: number;
  sky: string;
  ground: string;
  hemiI: number;
  ambient: number;
  /** 창빛·간판의 밤 강조(0 낮 – 1 밤) */
  glow: number;
};
// 밤: 칠흑 대신 달빛. 차갑고 푸른 달빛이 건물 윤곽·그림자를 만들고, 하늘빛이 지붕과 바닥을
// 은은하게 비춘다. 창빛(발광)은 여전히 가장 밝게 남도록 낮의 1/3 정도에서 멈춘다.
const NIGHT = {
  haze: "#283347",
  sun: "#b4c8ea",
  sunI: 0.8,
  sky: "#8094ba",
  ground: "#1f2836",
  hemiI: 0.62,
  ambient: 0.17,
  glow: 1,
};
// 16시 값이 기존 도시의 고정 조명과 같다.
export const SKY_KEYS: Key[] = [
  { at: 0, ...NIGHT },
  { at: 4.2, ...NIGHT },
  { at: 5.3, haze: "#5b6574", sun: "#d6b9b4", sunI: 0.9, sky: "#a9b2c2", ground: "#323a3a", hemiI: 0.75, ambient: 0.18, glow: 0.6 },
  { at: 7, haze: "#8a9286", sun: "#f0dcb4", sunI: 2.0, sky: "#d7ddc4", ground: "#404b3e", hemiI: 1.15, ambient: 0.27, glow: 0.1 },
  { at: 12.5, haze: "#97a191", sun: "#fff3dc", sunI: 2.7, sky: "#e2e7d0", ground: "#47523f", hemiI: 1.4, ambient: 0.32, glow: 0 },
  { at: 16, haze: HAZE, sun: "#ecd5ab", sunI: 2.4, sky: "#d7ddc4", ground: "#404b3e", hemiI: 1.3, ambient: 0.3, glow: 0 },
  { at: 18.6, haze: "#b08060", sun: "#f08a4b", sunI: 1.7, sky: "#d9b79a", ground: "#4a3e35", hemiI: 0.85, ambient: 0.22, glow: 0.35 },
  { at: 19.9, haze: "#3d3749", sun: "#9a7aa0", sunI: 0.6, sky: "#7a6f8e", ground: "#1d1a22", hemiI: 0.45, ambient: 0.14, glow: 0.8 },
  { at: 21.2, ...NIGHT },
  { at: 24, ...NIGHT },
];
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixHex = (a: string, b: string, t: number) => {
  const x = rgb(a),
    y = rgb(b);
  return x.map((v, i) => mix(v, y[i], t)) as [number, number, number];
};
/** 시계 시각의 하늘 값(sRGB 0–1 색과 세기) */
export function skyAt(clock: number) {
  const c = ((clock % 24) + 24) % 24;
  let i = SKY_KEYS.findIndex((k) => k.at > c) - 1;
  if (i < 0) i = SKY_KEYS.length - 2;
  const a = SKY_KEYS[i],
    b = SKY_KEYS[i + 1],
    t = (c - a.at) / Math.max(1e-6, b.at - a.at),
    s = t * t * (3 - 2 * t);
  return {
    haze: mixHex(a.haze, b.haze, s),
    sun: mixHex(a.sun, b.sun, s),
    sky: mixHex(a.sky, b.sky, s),
    ground: mixHex(a.ground, b.ground, s),
    sunI: mix(a.sunI, b.sunI, s),
    hemiI: mix(a.hemiI, b.hemiI, s),
    ambient: mix(a.ambient, b.ambient, s),
    glow: mix(a.glow, b.glow, s),
  };
}
// 해는 4.6–19.6시에 동(+x)→서, 그 밖에는 달이 서→동으로 돈다. 바꿔 드는 순간 같은 지평선에 있어 빛이 튀지 않는다.
const SUN_UP = 4.6,
  SUN_DOWN = 19.6;
export function lightDirection(clock: number, out = new Vector3()) {
  const c = ((clock % 24) + 24) % 24,
    day = c >= SUN_UP && c < SUN_DOWN,
    span = day ? SUN_DOWN - SUN_UP : 24 - (SUN_DOWN - SUN_UP),
    since = day ? c - SUN_UP : (c - SUN_DOWN + 24) % 24,
    angle = (since / span) * Math.PI;
  return out
    .set(
      day ? Math.cos(angle) : -Math.cos(angle),
      Math.max(Math.sin(angle), 0.22) * 1.3,
      0.45,
    )
    .normalize();
}
const wrap = (d: number) => ((((d + 12) % 24) + 24) % 24) - 12;

/** 구름 그림자만 맡는 빛의 레이어. 구름 그림자 물체만 이 레이어에 둔다. */
export const CLOUD_LAYER = 1;
export default function CitySky({
  dayTime,
  weather,
  cloudShadow = 0,
}: {
  dayTime: number;
  weather: Weather;
  /** 0–1. 구름이 가리는 햇빛 몫(0이면 구름 그림자 없음) */
  cloudShadow?: number;
}) {
  const { scene } = useThree(),
    sun = useRef<DirectionalLight>(null),
    cloudSun = useRef<DirectionalLight>(null),
    hemi = useRef<HemisphereLight>(null),
    ambient = useRef<AmbientLight>(null),
    shown = useRef<number | null>(null),
    glowTimer = useRef(0),
    glowApplied = useRef(-1),
    direction = useRef(new Vector3());
  useEffect(() => {
    // 구름 빛은 구름 레이어의 물체만 그림자로 그린다(건물 그림자는 본래 햇빛이 맡는다).
    cloudSun.current?.shadow.camera.layers.set(CLOUD_LAYER);
  }, []);
  useEffect(
    () => () => {
      // 다른 장면이 쓸 수 있게 기본 연무로 돌려 둔다.
      const [r, g, b] = rgb(HAZE);
      setHaze(r, g, b);
    },
    [],
  );
  useFrame((_, delta) => {
    // 저장 시각은 큰 걸음으로 갱신되므로 화면 시각은 부드럽게 따라간다.
    const target = dayTime;
    if (shown.current === null || Math.abs(wrap(target - shown.current)) > 3)
      shown.current = target;
    else
      shown.current =
        (shown.current +
          wrap(target - shown.current) *
            (1 - Math.exp(-Math.min(delta, 0.1) * 4)) +
          24) %
        24;
    const sky = applyWeather(skyAt(shown.current), weather);
    skyState.glow = sky.glow;
    if (scene.background instanceof Color)
      scene.background.setRGB(...sky.haze, SRGBColorSpace);
    if (scene.fog instanceof Fog) {
      scene.fog.color.setRGB(...sky.haze, SRGBColorSpace);
      scene.fog.near = sky.fogNear;
      scene.fog.far = sky.fogFar;
    }
    setHaze(...sky.haze);
    // 햇빛을 두 갈래로 나눈다: 건물 그림자용(1-k)과 구름 그림자용(k). 구름 아래는 k만큼만 어두워져
    // 매끈하고 옅은 그림자가 된다(디더링 노이즈 없음).
    const k = Math.max(0, Math.min(0.6, cloudShadow * 0.5));
    lightDirection(shown.current, direction.current);
    if (sun.current) {
      sun.current.position.copy(direction.current).multiplyScalar(110);
      sun.current.color.setRGB(...sky.sun, SRGBColorSpace);
      sun.current.intensity = sky.sunI * (1 - k);
    }
    if (cloudSun.current) {
      cloudSun.current.position.copy(direction.current).multiplyScalar(140);
      cloudSun.current.color.setRGB(...sky.sun, SRGBColorSpace);
      cloudSun.current.intensity = sky.sunI * k;
      cloudSun.current.castShadow = k > 0;
    }
    if (hemi.current) {
      hemi.current.color.setRGB(...sky.sky, SRGBColorSpace);
      hemi.current.groundColor.setRGB(...sky.ground, SRGBColorSpace);
      hemi.current.intensity = sky.hemiI;
    }
    if (ambient.current) ambient.current.intensity = sky.ambient;
    // 창빛·간판처럼 발광하는 재질만 밤에 더 밝힌다. 장면 전체를 훑는 일은 밤 강조가
    // 눈에 띄게 바뀌었을 때(또는 새 건물 재질을 잡기 위해 3초마다)만 한다.
    glowTimer.current -= delta;
    if (
      glowTimer.current <= 0 ||
      Math.abs(sky.glow - glowApplied.current) > 0.04
    ) {
      glowTimer.current = 3;
      glowApplied.current = sky.glow;
      scene.traverse((o) => {
        const material = (o as Mesh).material as
          | (Material & { emissive?: Color; emissiveIntensity?: number })
          | undefined;
        if (
          !material ||
          Array.isArray(material) ||
          !material.emissive ||
          material.emissiveIntensity === undefined ||
          material.emissive.r + material.emissive.g + material.emissive.b === 0
        )
          return;
        const base = (material.userData.glowBase ??= material.emissiveIntensity);
        material.emissiveIntensity = base * (1 + sky.glow * 2.6);
      });
    }
  });
  return (
    <>
      <color attach="background" args={[HAZE]} />
      <fog attach="fog" args={[HAZE, 85, 230]} />
      <hemisphereLight ref={hemi} args={["#d7ddc4", "#404b3e", 1.3]} />
      <ambientLight ref={ambient} intensity={0.3} />
      <directionalLight
        ref={sun}
        castShadow
        position={[-50, 85, 30]}
        intensity={2.4}
        color="#ecd5ab"
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-90}
        shadow-camera-right={90}
        shadow-camera-top={80}
        shadow-camera-bottom={-80}
        shadow-camera-far={230}
        shadow-bias={-0.0005}
        shadow-normalBias={0.08}
      />
      {/* 구름 그림자 전용: 낮은 해상도 + 넓은 흐림으로 가장자리를 부드럽게 */}
      <directionalLight
        ref={cloudSun}
        intensity={0}
        shadow-mapSize={[512, 512]}
        shadow-radius={10}
        shadow-camera-left={-130}
        shadow-camera-right={130}
        shadow-camera-top={120}
        shadow-camera-bottom={-120}
        shadow-camera-far={300}
        shadow-bias={-0.002}
      />
    </>
  );
}
