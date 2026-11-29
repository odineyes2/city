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
  MeshBasicMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import { HAZE, setHaze } from "./CityOutskirts";
import { skyUniforms } from "./skyTint";
import type { Weather } from "../../weather";

/** 이번 프레임의 하늘 상태. 빛 번짐·창빛(glow), 빛줄기·유리 반짝임·연기 색(twilight·sun·sunDir)이 읽는다. */
export const skyState = {
  /** 밤 강조(0–1) */
  glow: 0,
  /** 해돋이·해넘이 연출 세기(0–1, 날씨로 줄어든다) */
  twilight: 0,
  /** 햇빛 색(출력 sRGB 0–1) */
  sun: [1, 0.85, 0.65] as [number, number, number],
  /** 빛이 오는 방향(단위 벡터) */
  sunDir: new Vector3(1, 0.5, 0.45),
};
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
// 해 뜨고 지는 무렵은 단계를 촘촘히 둔다: 블루 아워 → 여명(분홍) → 골든 아워(금빛) → 낮,
// 낮 → 골든 아워 → 해넘이(붉음) → 보랏빛 → 블루 아워 → 밤. 노을 무렵 하늘빛(sky)은 일부러 차갑게 두어
// 직사광(금·주황)과 그림자(청록·보라)가 서로 대비되게 한다.
export const SKY_KEYS: Key[] = [
  { at: 0, ...NIGHT },
  { at: 4.0, ...NIGHT },
  { at: 4.8, haze: "#3a4763", sun: "#9db0dc", sunI: 0.75, sky: "#7e90bb", ground: "#222a39", hemiI: 0.6, ambient: 0.16, glow: 0.85 },
  { at: 5.5, haze: "#8c8698", sun: "#ffa07c", sunI: 2.0, sky: "#a8b6da", ground: "#4e4044", hemiI: 1.05, ambient: 0.2, glow: 0.5 },
  { at: 6.3, haze: "#aeaaa0", sun: "#ffc47e", sunI: 3.3, sky: "#b0c0de", ground: "#5e4e3c", hemiI: 1.3, ambient: 0.25, glow: 0.15 },
  { at: 7.8, haze: "#8a9286", sun: "#f0dcb4", sunI: 2.2, sky: "#d7ddc4", ground: "#404b3e", hemiI: 1.15, ambient: 0.27, glow: 0.05 },
  { at: 12.5, haze: "#97a191", sun: "#fff3dc", sunI: 2.7, sky: "#e2e7d0", ground: "#47523f", hemiI: 1.4, ambient: 0.32, glow: 0 },
  { at: 16, haze: HAZE, sun: "#ecd5ab", sunI: 2.4, sky: "#d7ddc4", ground: "#404b3e", hemiI: 1.3, ambient: 0.3, glow: 0 },
  { at: 17.6, haze: "#a19a7a", sun: "#f8cf96", sunI: 2.2, sky: "#c6cdc4", ground: "#454638", hemiI: 1.1, ambient: 0.26, glow: 0 },
  { at: 18.6, haze: "#a8979a", sun: "#ff9a4c", sunI: 3.4, sky: "#a8b4d4", ground: "#624a38", hemiI: 1.3, ambient: 0.24, glow: 0.25 },
  { at: 19.1, haze: "#8e7682", sun: "#ff6a3a", sunI: 2.6, sky: "#9290bc", ground: "#4e3234", hemiI: 1.05, ambient: 0.19, glow: 0.5 },
  { at: 19.6, haze: "#5f4a5e", sun: "#e8604a", sunI: 1.7, sky: "#7c78a4", ground: "#35252c", hemiI: 0.68, ambient: 0.16, glow: 0.68 },
  { at: 20.1, haze: "#4a3b56", sun: "#a07aa8", sunI: 0.8, sky: "#6f6a92", ground: "#1f1a25", hemiI: 0.5, ambient: 0.14, glow: 0.85 },
  { at: 20.6, haze: "#2b3654", sun: "#8ea6dc", sunI: 0.7, sky: "#7286b4", ground: "#1d2333", hemiI: 0.55, ambient: 0.15, glow: 0.95 },
  { at: 21.4, ...NIGHT },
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
// 해는 4.6–19.6시에 동(+x, 카메라 뒤 오른쪽)→서(화면 위쪽 먼 곳)로 간다. 그래서 해돋이는 건물 앞면을
// 비추는 순광, 해넘이는 마주 보는 역광이 된다. 그 밖에는 달이 서→동으로 돈다. 바꿔 드는 순간 같은
// 지평선에 있어 빛이 튀지 않는다. 지평선 가까이(약 6°)까지 내려가 뜨고 질 때 그림자가 길게 늘어진다.
const SUN_UP = 4.6,
  SUN_DOWN = 19.6,
  HORIZON = 0.09;
const bump = (c: number, at: number, width: number) =>
  Math.exp(-(((c - at) / width) ** 2));
/** 해돋이·해넘이의 세기(0–1): 먼 하늘빛 연출이 이 값을 따른다 */
export function twilight(clock: number) {
  const c = ((clock % 24) + 24) % 24;
  return { dawn: bump(c, 5.9, 0.95), dusk: bump(c, 19.0, 0.95) };
}
// 먼 하늘빛: 해 쪽(glow)과 반대쪽 그늘(shade)의 색
const DAWN_GLOW = rgb("#ffbf8a"),
  DAWN_SHADE = rgb("#4f5f8c"),
  DUSK_GLOW = rgb("#ff7a3c"),
  DUSK_SHADE = rgb("#46487a"),
  NIGHT_GLOW = rgb("#93a8cf"),
  NIGHT_SHADE = rgb("#161d2e");
export function lightDirection(clock: number, out = new Vector3()) {
  const c = ((clock % 24) + 24) % 24,
    day = c >= SUN_UP && c < SUN_DOWN,
    span = day ? SUN_DOWN - SUN_UP : 24 - (SUN_DOWN - SUN_UP),
    since = day ? c - SUN_UP : (c - SUN_DOWN + 24) % 24,
    angle = (since / span) * Math.PI;
  return out
    .set(
      day ? Math.cos(angle) : -Math.cos(angle),
      Math.max(Math.sin(angle), HORIZON) * 1.3,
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
    backdrop = useRef<MeshBasicMaterial>(null),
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
      // 노을 무렵엔 안개를 조금 걷어 도시는 또렷하게, 먼 곳만 노을빛으로 물든다.
      const { dawn, dusk } = twilight(shown.current),
        clear = Math.max(dawn, dusk);
      scene.fog.near = sky.fogNear + 22 * clear;
      scene.fog.far = sky.fogFar + 25 * clear;
    }
    setHaze(...sky.haze);
    if (backdrop.current) backdrop.current.color.setRGB(...sky.haze, SRGBColorSpace);
    // 햇빛을 두 갈래로 나눈다: 건물 그림자용(1-k)과 구름 그림자용(k). 구름 아래는 k만큼만 어두워져
    // 매끈하고 옅은 그림자가 된다(디더링 노이즈 없음).
    const k = Math.max(0, Math.min(0.6, cloudShadow * 0.5));
    lightDirection(shown.current, direction.current);
    // 먼 땅·안개의 방향 색: 해 뜨고 질 무렵 크게, 낮엔 살짝, 밤엔 달 쪽이 은은하게.
    {
      const { dawn, dusk } = twilight(shown.current),
        night = Math.max(0, sky.glow - Math.max(dawn, dusk)),
        haze = sky.haze,
        wx = weather.intensity,
        damp =
          weather.kind === "rain"
            ? 1 - 0.75 * wx
            : weather.kind === "mist"
              ? 1 - 0.6 * wx
              : weather.kind === "dust"
                ? 1 - 0.2 * wx
                : 1;
      const glow = haze.map((v, i) => {
        let c = mix(v, 1, 0.25);
        c = mix(c, NIGHT_GLOW[i], night * 0.5);
        c = mix(c, DAWN_GLOW[i], dawn);
        return mix(c, DUSK_GLOW[i], dusk);
      }) as [number, number, number];
      const shade = haze.map((v, i) => {
        let c = v * 0.78;
        c = mix(c, NIGHT_SHADE[i], night * 0.6);
        c = mix(c, DAWN_SHADE[i], dawn);
        return mix(c, DUSK_SHADE[i], dusk);
      }) as [number, number, number];
      skyUniforms.skySunDir.value.set(direction.current.x, 0, direction.current.z);
      skyUniforms.skySunColor.value.set(...glow);
      skyUniforms.skyShadeColor.value.set(...shade);
      skyUniforms.skySunAmount.value =
        Math.min(1, 0.14 + 0.18 * night + 0.9 * Math.max(dawn, dusk)) * damp;
      skyState.twilight = Math.max(dawn, dusk) * damp;
      skyState.sun = sky.sun;
      skyState.sunDir.copy(direction.current);
    }
    if (sun.current) {
      sun.current.position.copy(direction.current).multiplyScalar(110);
      sun.current.color.setRGB(...sky.sun, SRGBColorSpace);
      sun.current.intensity = sky.sunI * (1 - k);
      // 낮게 깔린 빛에서 그림자 얼룩이 생기지 않게 기울기만큼 보정
      sun.current.shadow.normalBias =
        0.08 + 0.1 * (1 - Math.min(1, direction.current.y / 0.6));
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
          material.userData.noGlow ||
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
      {/* 땅 바깥 배경: 안개와 같은 방향 색을 받는 넓은 바닥(하늘이 보이지 않는 시점이라 이것이 하늘 노릇) */}
      <mesh rotation-x={-Math.PI / 2} position-y={-2} renderOrder={-10}>
        <circleGeometry args={[1600, 48]} />
        <meshBasicMaterial ref={backdrop} color={HAZE} depthWrite={false} toneMapped={false} />
      </mesh>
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
