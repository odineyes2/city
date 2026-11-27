// 포디움(동별 증축) 위로 단지 전체가 함께 올리는 마천루·메가빌딩.
// 잔해 도시의 재건 콘크리트와 따뜻한 창빛을 유지하고, 메가빌딩 단계에서만 첨탑과 항공등을 더한다.
import { memo, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import type { Group } from "three";
import { Glow } from "./CityGlow";
import CityConstruction from "./CityConstruction";
import type { TowerPresentation } from "../presentation/GamePresentation";
import { BoxBatch, Block, Cylinder, noise, type BoxItem } from "./CityGeometry";
import { buildingHeight, FLOOR_H } from "./CityShapes";
import { GROWTH } from "../../config";

const LEVEL_HEIGHT = FLOOR_H,
  TIER = 3;

function CityMegaTower({
  tower: t,
  onSelect,
  onContext,
  paused,
}: {
  tower: TowerPresentation;
  onSelect: (id: number) => void;
  onContext: (id: number, x: number, y: number, kind: "right" | "press" | "open") => void;
  paused: boolean;
}) {
  const lights = useRef<Group>(null),
    flicker = useRef(0);
  useFrame((_, delta) => {
    const g = lights.current;
    if (!g) return;
    if (paused || t.powerSupply <= 0 || t.powerSupply >= 0.98) {
      g.visible = true;
      return;
    }
    flicker.current -= delta;
    if (flicker.current <= 0) {
      g.visible = Math.random() < 0.3 + 0.65 * t.powerSupply;
      flicker.current = g.visible
        ? 0.15 + Math.random() * 1.2 * t.powerSupply
        : 0.04 + Math.random() * 0.25;
    }
  });
  const base = Math.min(
      ...t.podiumTypes.map((type) => buildingHeight(type, GROWTH.podiumLevels)),
    ),
    mega = t.stage === "메가빌딩";
  // 세 단계마다 한 번씩 좁아지는 계단형 단(tier)
  const tiers = useMemo(() => {
    const result: { y: number; h: number; w: number; d: number }[] = [];
    for (let i = 0, done = 0; done < t.levels; i++) {
      const count = Math.min(TIER, t.levels - done),
        scale = Math.max(0.45, 1 - 0.13 * i);
      result.push({
        y: base + done * LEVEL_HEIGHT,
        h: count * LEVEL_HEIGHT,
        w: t.size[0] * scale,
        d: t.size[1] * scale,
      });
      done += count;
    }
    return result;
  }, [t.levels, t.size, base]);
  const top = base + t.levels * LEVEL_HEIGHT,
    crown = tiers[tiers.length - 1];
  const { lit, dark } = useMemo(() => {
    const lit: BoxItem[] = [],
      dark: BoxItem[] = [];
    tiers.forEach((tier, ti) => {
      for (let f = 0; f < tier.h / 3.2; f++) {
        const y = tier.y + 1.6 + f * 3.2;
        for (const [side, along] of [
          [1, "x"],
          [-1, "x"],
          [1, "z"],
          [-1, "z"],
        ] as const) {
          const on =
            t.active && noise(t.mainId * 31 + ti * 7 + f * 3 + side) < 0.25 + t.powerSupply * 0.55;
          const item: BoxItem =
            along === "x"
              ? {
                  position: [0, y, side * (tier.d / 2 + 0.04)],
                  scale: [tier.w - 1.2, 1.1, 0.1],
                }
              : {
                  position: [side * (tier.w / 2 + 0.04), y, 0],
                  scale: [0.1, 1.1, tier.d - 1.2],
                };
          (on ? lit : dark).push(item);
        }
      }
    });
    return { lit, dark };
  }, [tiers, t.active, t.powerSupply, t.mainId]);
  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 6) onSelect(t.mainId);
  };
  // 우클릭(오른쪽 버튼을 뗄 때)·길게 누르기(터치를 누를 때 시작)로 건물 메뉴. 끌기 여부는 도시 화면이 판단한다.
  // 더블클릭으로 건물 보기(끌다가 놓은 경우는 제외)
  const openOnDouble = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 6) onContext(t.mainId, e.nativeEvent.clientX, e.nativeEvent.clientY, "open");
  };
  const open = (e: ThreeEvent<PointerEvent>) => {
    const n = e.nativeEvent;
    if (n.type === "pointerup" && n.button === 2) {
      e.stopPropagation();
      onContext(t.mainId, n.clientX, n.clientY, "right");
    } else if (n.type === "pointerdown" && n.pointerType === "touch")
      onContext(t.mainId, n.clientX, n.clientY, "press");
  };

  return (
    <group
      position={t.center}
      onClick={select}
      onDoubleClick={openOnDouble}
      onPointerUp={open}
      onPointerDown={open}
    >
      {/* 포디움 위 공용 데크: 도로 위까지 건너가 단지를 하나로 묶는다 */}
      <Block
        at={[0, base - 0.5, 0]}
        size={[t.size[0] + 4, 1, t.size[1] + 4]}
        color="#8b8668"
      />
      {tiers.map((tier, i) => (
        <group key={i}>
          <Block
            at={[0, tier.y + tier.h / 2, 0]}
            size={[tier.w, tier.h, tier.d]}
            color={i % 2 ? "#a6a58d" : "#b1af96"}
          />
          {/* 단 사이 테라스 난간 */}
          <Block
            at={[0, tier.y + 0.2, 0]}
            size={[tier.w + 1.4, 0.4, tier.d + 1.4]}
            color="#6d7262"
          />
        </group>
      ))}
      <BoxBatch items={dark} color="#37473e" />
      <group ref={lights}>
        <BoxBatch items={lit} color="#d0b983" emissive="#9c7540" />
        {lit.length > 0 &&
          tiers.map((tier, i) => (
            <group key={i}>
              <Glow
                at={[0, tier.y + tier.h / 2, tier.d / 2 + 0.8]}
                size={[tier.w * 1.4, tier.h * 1.3]}
                strength={lit.length / Math.max(1, lit.length + dark.length)}
              />
              <Glow
                at={[tier.w / 2 + 0.8, tier.y + tier.h / 2, 0]}
                size={[tier.d * 1.4, tier.h * 1.3]}
                rotation={[0, Math.PI / 2, 0]}
                strength={lit.length / Math.max(1, lit.length + dark.length)}
              />
            </group>
          ))}
      </group>
      {/* 옥상 설비 */}
      <Block
        at={[-crown.w * 0.2, top + 1, 0]}
        size={[crown.w * 0.3, 2, crown.d * 0.3]}
        color="#5d6e61"
      />
      <Cylinder
        at={[crown.w * 0.25, top + 1.4, crown.d * 0.2]}
        radius={1}
        height={2.8}
        color="#879481"
      />
      {mega && (
        <>
          <Cylinder at={[0, top + 9, 0]} radius={0.35} height={18} color="#b2ad88" />
          <Cylinder
            at={[0, top + 4, 0]}
            radius={Math.min(crown.w, crown.d) * 0.3}
            height={0.5}
            color="#7fb2a8"
          />
          <Block
            at={[0, top + 18.4, 0]}
            size={[0.8, 0.8, 0.8]}
            color="#d06a4f"
            emissive="#d06a4f"
          />
          {[0, Math.PI / 2].map((r) => (
            <Glow
              key={r}
              at={[0, top + 18.4, 0]}
              size={[7, 7]}
              rotation={[0, r, 0]}
              strength={1}
              color="#ff6a4a"
              blink={1.6}
              always={0.5}
            />
          ))}
        </>
      )}
      {t.building && (
        // 탑 꼭대기 다음 단: 진행률만큼 차오르고 인력이 일할 때만 크레인·인부·불꽃이 움직인다
        <CityConstruction
          kind="expand"
          w={crown.w}
          d={crown.d}
          h={top}
          progress={t.progress}
          crew={t.crew}
          paused={paused}
        />
      )}
    </group>
  );
}
export default memo(
  CityMegaTower,
  (a, b) =>
    a.onSelect === b.onSelect &&
    a.onContext === b.onContext &&
    a.paused === b.paused &&
    JSON.stringify(a.tower) === JSON.stringify(b.tower),
);
