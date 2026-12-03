import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import CityTerrain from "./CityTerrain";
import CityOutskirts from "./CityOutskirts";
import CitySky from "./CitySky";
import CityWeather from "./CityWeather";
import CityAtmosphere, { cloudCover } from "./CityAtmosphere";
import CityGridOverlay from "./CityGridOverlay";
import CityMarkers, { SiteExpeditions } from "./CityMarkers";
import CityVisitors from "./CityVisitors";
import type { Visitor } from "../../model";
import CityEventEffects, { type PlayingEvent } from "./CityEventEffects";
import type { Weather } from "../../weather";
const CLEAR: Weather = { kind: "clear", intensity: 0 };
import CityBuilding from "./CityBuilding";
import CityMegaTower from "./CityMegaTower";
import CityCamera, { type CameraIntent } from "./CityCamera";
import CityEffects from "./CityEffects";
import CityLightShafts from "./CityLightShafts";
import CityLandmarks from "./CityLandmarks";
import { landmarkById, type LandmarkId } from "./landmarks";
import CityGoldenWindows from "./CityGoldenWindows";
import type { ViewSession } from "../ViewSession";
import type { GamePresentation } from "../presentation/GamePresentation";
import {
  FrameMeter,
  registerScene,
  visualDiagnostics,
  type RenderMetrics,
} from "../performance";
export default function CityScene({
  presentation,
  selected,
  onSelect,
  onContext,
  intent,
  onMetrics,
  session,
  active = true,
  grid = false,
  events = [],
  visitors = [],
  onVisitor,
  landmark = null,
  onLandmark,
}: {
  presentation: GamePresentation;
  selected: number;
  onSelect: (id: number) => void;
  /** 우클릭·길게 누르기 → 건물 메뉴 */
  onContext: (id: number, x: number, y: number, kind: "right" | "press" | "open") => void;
  intent: CameraIntent;
  onMetrics: (m: RenderMetrics) => void;
  session?: ViewSession;
  active?: boolean;
  /** 그리드 보기: 효과를 끄고 점심 햇빛으로 고정한 뒤 블록 격자를 덧그린다 */
  grid?: boolean;
  /** 재생 중인 순간 사건 */
  events?: PlayingEvent[];
  /** 합류를 기다리며 쉘터 주변을 걷는 방문자 */
  visitors?: Visitor[];
  onVisitor?: (id: string) => void;
  /** 선택한 외곽 구조물(댐 등). 있으면 카메라 중심도 그쪽 */
  landmark?: LandmarkId | null;
  onLandmark?: (id: LandmarkId) => void;
}) {
  const { gl } = useThree(),
    meter = useMemo(() => new FrameMeter("three"), []);
  useEffect(() => {
    const dispose = registerScene("city");
    return () => {
      dispose();
      document.body.style.cursor = "";
    };
  }, []);
  useFrame((_, delta) => {
    visualDiagnostics.cityFrames++;
    const result = meter.sample(delta * 1000, {
      calls: gl.info.render.calls,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
    });
    if (result) onMetrics(result);
  });
  const selectedBuilding = presentation.city[selected] ?? presentation.city[0];
  return (
    <>
      <CitySky
        dayTime={grid ? 13 : presentation.dayTime}
        weather={grid ? CLEAR : presentation.weather}
        cloudShadow={grid ? 0 : cloudCover(presentation.weather).shadow}
      />
      {!grid && (
        <CityAtmosphere
          dayTime={presentation.dayTime}
          weather={presentation.weather}
          paused={presentation.paused || !active}
        />
      )}
      {!grid && (
        <CityWeather
          weather={presentation.weather}
          paused={presentation.paused || !active}
        />
      )}
      <CityOutskirts paused={presentation.paused || !active} simple={grid} />
      <CityTerrain simple={grid} />
      {!grid && <CityLandmarks selected={landmark} onSelect={onLandmark} />}
      {grid && (
        <CityGridOverlay
          buildings={presentation.city}
          selected={selected}
          onSelect={onSelect}
          onContext={onContext}
        />
      )}
      {presentation.city.map((b) => (
        <CityBuilding
          key={b.id}
          building={b}
          selected={selected === b.id}
          details={!grid}
          paused={presentation.paused || !active}
          onSelect={onSelect}
          onContext={onContext}
        />
      ))}
      {presentation.towers.map((t) => (
        <CityMegaTower
          key={t.mainId}
          tower={t}
          onSelect={onSelect}
          onContext={onContext}
          paused={presentation.paused || !active}
        />
      ))}
      <CityEventEffects events={events} buildings={presentation.city} />
      <CityMarkers buildings={presentation.city} grid={grid} selected={selected} />
      <SiteExpeditions items={presentation.siteExpeditions} />
      {visitors.length > 0 && (
        <CityVisitors
          visitors={visitors}
          home={presentation.city[0].position}
          paused={presentation.paused || !active}
          timeScale={presentation.timeScale}
          onOpen={onVisitor}
        />
      )}
      {!grid && (
        <CityLightShafts
          weather={presentation.weather}
          paused={presentation.paused || !active}
        />
      )}
      {!grid && (
        <CityGoldenWindows
          weather={presentation.weather}
          paused={presentation.paused || !active}
        />
      )}
      {!grid && (
        <CityEffects
          buildings={presentation.city}
          paused={presentation.paused || !active}
        />
      )}
      <pointLight
        position={[
          selectedBuilding.position[0],
          3,
          selectedBuilding.position[2] + 5,
        ]}
        color="#eac580"
        intensity={
          selectedBuilding.owned ? 7 * selectedBuilding.powerSupply : 0
        }
        distance={15}
      />
      <CityCamera
        intent={intent}
        focus={landmarkById(landmark)?.focus ?? selectedBuilding.position}
        session={session}
        active={active}
      />
    </>
  );
}
