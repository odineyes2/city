import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { IgniteFlash, NeonSign } from "./CityNeonSign";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { AdditiveBlending, Color, Group, InstancedMesh, NormalBlending, Object3D } from "three";
import FirstShelter from "./FirstShelter";
import DistrictBuildingArt, { hasDistrictKit } from "./DistrictBuildingArt";
import type { CityBuildingPresentation } from "../presentation/GamePresentation";
import { BoxBatch, Block, Cylinder, noise, type BoxItem } from "./CityGeometry";
import { FLOOR_H, shapes } from "./CityShapes";
import { Glow } from "./CityGlow";
import CityConstruction from "./CityConstruction";
import CityFacilityLife from "./CityFacilityLife";
import CityDamageFx from "./CityDamageFx";
import { GROWTH } from "../../config";
function CityBuilding({
  building: b,
  selected,
  paused,
  onSelect,
  onContext,
  details = true,
}: {
  building: CityBuildingPresentation;
  selected: boolean;
  /** 시설별 가동 디테일(그리드 보기에서는 끈다) */
  details?: boolean;
  paused: boolean;
  onSelect: (id: number) => void;
  onContext: (id: number, x: number, y: number, kind: "right" | "press" | "open") => void;
}) {
  // 높이 = 층수. 포디움 단계까지만 동별로 오르고, 그 위는 단지 탑(CityMegaTower)이 맡는다.
  const [w, , d] = shapes[b.type] ?? [9, 8, 9],
    podium = b.complexSize > 1,
    // 쉘터는 지하로 넓히므로 지상 높이는 그대로다.
    storeys =
      b.type === "shelter"
        ? 1
        : podium
          ? Math.min(b.level, GROWTH.podiumLevels)
          : b.level,
    baseH = FLOOR_H,
    extra = FLOOR_H * (storeys - 1),
    h = baseH + extra,
    district = b.id !== 0 && hasDistrictKit(b.type),
    building =
      b.projectKind === "merge" ||
      (b.projectKind === "expand" &&
        !(podium && b.level >= GROWTH.podiumLevels)),
    roof = useRef<Group>(null),
    lights = useRef<Group>(null),
    flicker = useRef(0),
    owned = b.owned,
    known = b.known,
    // 운영 중인 우리 건물만 "살아 있는" 색을 쓰고, 그 밖(멈춘 우리 건물·남의 건물·미확보)은 회색으로 바랜다.
    live = owned && b.status === "operating",
    // 부서진 모양: 복구 전 폐허(구조 손상)이거나, 전투로 되찾고 아직 수리하지 않은 건물
    broken = b.condition < 99 || b.wear === "battle";
  const tint = !known
    ? "#7f8d97"
    : live
      ? b.condition >= 99
        ? "#d6c3a2"
        : "#c4a983"
      : owned
        ? "#a9aeae"
        : b.type === "clinic"
          ? "#c6c2b8"
          : b.type === "substation"
            ? "#93a5ab"
            : "#d3cbc1";
  const windows = useMemo(() => {
    const result: BoxItem[] = [];
    const floors = storeys;
    for (let floor = 0; floor < floors; floor++)
      for (let col = 0; col < Math.floor(w / 1.7); col++) {
        if (
          broken &&
          floor > floors - 2 &&
          col > 1 &&
          noise(b.id + floor * 17 + col) > 0.55
        )
          continue;
        const color =
          b.active && noise(col + floor * 9 + b.id) < b.powerSupply * 0.62
            ? "#ffc46e"
            : noise(col + floor + b.id) > 0.5
              ? live
                ? "#3a4466"
                : "#3a4050"
              : live
                ? "#4a5a7e"
                : "#474c5a";
        result.push({
          position: [
            -w / 2 + 1.1 + col * 1.7,
            1.35 + floor * FLOOR_H,
            d / 2 + 0.035,
          ],
          scale: [0.85, 1.3, 0.09],
          color,
        });
        if (col < Math.floor(d / 1.7))
          result.push({
            position: [
              w / 2 + 0.035,
              1.35 + floor * FLOOR_H,
              -d / 2 + 1.1 + col * 1.7,
            ],
            scale: [0.09, 1.3, 0.85],
            color,
          });
      }
    return result;
  }, [b.id, b.active, b.powerSupply, broken, live, w, h, d]);
  const litWindows = useMemo(
    () => windows.filter((i) => i.color === "#ffc46e"),
    [windows],
  );
  const darkWindows = useMemo(
    () => windows.filter((i) => i.color !== "#ffc46e"),
    [windows],
  );
  const floors = useMemo(
    () =>
      Array.from({ length: storeys }, (_, i) => ({
        position: [0, 0.7 + i * FLOOR_H, 0] as [number, number, number],
        scale: [w + 0.18, 0.16, d + 0.18] as [number, number, number],
        color: live ? "#9a8a74" : "#7f8286",
      })),
    [w, h, d, live],
  );
  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 6) onSelect(b.id);
  };
  // 우클릭(오른쪽 버튼을 뗄 때)·길게 누르기(터치를 누를 때 시작)로 건물 메뉴. 끌기 여부는 도시 화면이 판단한다.
  // 더블클릭으로 건물 보기(끌다가 놓은 경우는 제외)
  const openOnDouble = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 6) onContext(b.id, e.nativeEvent.clientX, e.nativeEvent.clientY, "open");
  };
  const openInterior = (e: ThreeEvent<PointerEvent>) => {
    const n = e.nativeEvent;
    if (n.type === "pointerup" && n.button === 2) {
      e.stopPropagation();
      onContext(b.id, n.clientX, n.clientY, "right");
    } else if (n.type === "pointerdown" && n.pointerType === "touch")
      onContext(b.id, n.clientX, n.clientY, "press");
  };

  // 첫 점등: 운영 중인 우리 건물에 전력이 들어오는 순간(불러온 직후는 제외) 형광등처럼 붙으며 켜진다.
  const lit = live && b.powered && b.powerSupply > 0 && b.id !== 0,
    wasLit = useRef(lit),
    igniteT = useRef(99),
    [ignite, setIgnite] = useState(0);
  useEffect(() => {
    if (lit && !wasLit.current) {
      igniteT.current = 0;
      setIgnite((n) => n + 1);
    }
    wasLit.current = lit;
  }, [lit]);
  // 전력 부족: 공급률이 낮을수록 자주 꺼진다. 공급 0이면 창이 이미 모두 꺼져 있다.
  useFrame((_, delta) => {
    const g = lights.current;
    if (!g) return;
    if (igniteT.current < 0.9) {
      igniteT.current += Math.min(delta, 0.1);
      g.visible = Math.sin(igniteT.current * 40) > 0.2;
      return;
    }
    const short = owned && b.powerSupply > 0 && b.powerSupply < 0.98;
    if (!short || paused) {
      g.visible = true;
      return;
    }
    flicker.current -= delta;
    if (flicker.current <= 0) {
      g.visible = Math.random() < 0.3 + 0.65 * b.powerSupply;
      flicker.current = g.visible
        ? 0.15 + Math.random() * 1.2 * b.powerSupply
        : 0.04 + Math.random() * 0.25;
    }
  });
  useFrame((_, delta) => {
    if (
      !paused &&
      roof.current &&
      b.active &&
      b.activity > 0 &&
      b.workerCount > 0
    )
      roof.current.rotation.y += Math.min(delta, 0.05) * 0.5 * b.activity;
  });
  const industry = ["warehouse", "workshop", "substation", "machine"].includes(
      b.type,
    ),
    open = ["parking", "tower", "waterworks"].includes(b.type);
  return (
    <group
      position={b.position}
      onClick={select}
      onPointerUp={openInterior}
      onDoubleClick={openOnDouble}
      onPointerDown={openInterior}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      {/* 발밑 테두리: 운영 중이면 은은한 청록 빛, 멈춘 우리 건물이면 흐린 점선 */}
      {owned && <StatusOutline w={w + 1.7} d={d + 1.7} live={live} />}
      {details && b.working.length > 0 && b.status === "operating" && (
        <CityFacilityLife
          working={b.working}
          w={w}
          d={d}
          h={h}
          storeys={storeys}
          floorH={FLOOR_H}
          paused={paused}
          seed={b.id * 11}
        />
      )}
      {/* 되찾고 수리 전 피해 연출(연기·불길·스파크·물 샘, 종류에 맞게). 수리 중이면 공사 연출이 대신한다 */}
      {details && b.wear && b.status !== "restoring" && (
        <CityDamageFx type={b.type} wear={b.wear} w={w} d={d} h={h} paused={paused} seed={b.id * 13} />
      )}
      {/* 공사 진행: 진행률만큼 비계·새 층, 인력이 일할 때만 크레인·인부·불꽃이 움직인다 */}
      {(b.status === "restoring" && (b.projectKind !== "expand" && b.projectKind !== "merge" ? true : building)) ||
      b.roomBuild !== null ? (
        <CityConstruction
          kind={
            b.status !== "restoring"
              ? "room"
              : b.projectKind === "expand"
                ? "expand"
                : b.projectKind === "merge"
                  ? "merge"
                  : "restore"
          }
          w={w}
          d={d}
          h={h}
          progress={b.status === "restoring" ? b.progress : (b.roomBuild ?? 0)}
          crew={b.crew}
          paused={paused}
        />
      ) : null}
      {b.links.map((l) => {
        const alongX = l.dx !== 0,
          span = Math.abs(alongX ? l.dx : l.dz);
        return (
          <group key={`${l.dx}:${l.dz}`} position={[l.dx / 2, 0, l.dz / 2]}>
            {/* 도로를 덮는 광장과 도로 위 연결동 */}
            <Block
              at={[0, 0.22, 0]}
              size={alongX ? [span, 0.3, 9] : [9, 0.3, span]}
              color="#b9a586"
            />
            {l.pending ? (
              // 공사 중: 양쪽 건물에서 진행률만큼 다리가 뻗어 나온다(틀은 옅게 전체)
              <>
                <Block
                  at={[0, 4, 0]}
                  size={alongX ? [span, 2.8, 4.5] : [4.5, 2.8, span]}
                  color="#e8cb8d"
                  opacity={0.18}
                />
                {[-1, 1].map((side) => {
                  const len = (span * Math.max(0.04, b.progress / 100)) / 2,
                    c = side * (span / 2 - len / 2);
                  return (
                    <Block
                      key={side}
                      at={alongX ? [c, 4, 0] : [0, 4, c]}
                      size={alongX ? [len, 2.8, 4.5] : [4.5, 2.8, len]}
                      color="#d8c6a6"
                    />
                  );
                })}
              </>
            ) : (
              <Block
                at={[0, 4, 0]}
                size={alongX ? [span, 2.8, 4.5] : [4.5, 2.8, span]}
                color="#d0bc9c"
              />
            )}
            {!l.pending && (
              <Block
                at={[0, 4.1, 0]}
                size={alongX ? [span - 1, 0.8, 4.6] : [4.6, 0.8, span - 1]}
                color={b.active ? "#ffc46e" : "#4a5170"}
                emissive={b.active ? "#d98a3c" : "#000000"}
              />
            )}
            {[-1, 1].map((side) => (
              <Block
                key={side}
                at={
                  alongX
                    ? [side * span * 0.2, 1.3, 0]
                    : [0, 1.3, side * span * 0.2]
                }
                size={[0.6, 2.6, 0.6]}
                color={l.pending ? "#c9b48e" : "#3e8a87"}
              />
            ))}
          </group>
        );
      })}
      {b.id === 0 ? (
        <FirstShelter condition={b.condition} power={b.powerSupply} />
      ) : (
        <>
      <Block
        at={[0, 0.36, 0]}
        size={[w + 0.8, 0.45, d + 0.8]}
        color={live ? "#b49c7c" : "#8e9093"}
      />
      {!open && !broken && (
        <Block at={[0, baseH * 0.5, 0]} size={[w, baseH, d]} color={tint} />
      )}
      {!open && !broken && extra > 0 && (
        <>
          {/* 새로 올린 층: 밝은 재건 콘크리트와 이음 띠 */}
          <Block
            at={[0, baseH + extra * 0.5, 0]}
            size={[w, extra, d]}
            color={live ? "#e8d4b2" : "#d6cfc7"}
          />
          <Block
            at={[0, baseH, 0]}
            size={[w + 0.35, 0.4, d + 0.35]}
            color="#c8643c"
          />
        </>
      )}
      {!open && broken && (
        <>
          <Block
            at={[0, 0.36, 0]}
            size={[w + 0.8, 0.45, d + 0.8]}
            color="#8e9093"
          />
          {!open && !broken && (
            <Block at={[0, h * 0.5, 0]} size={[w, h, d]} color={tint} />
          )}
          {!open && broken && (
            <>
              <Block
                at={[-w * 0.1, h * 0.42, 0]}
                size={[w * 0.8, h * 0.84, d]}
                color={tint}
              />
              <Block
                at={[w * 0.35, h * 0.3, 0]}
                size={[w * 0.3, h * 0.6, d]}
                color={tint}
              />
              <Block
                at={[-w * 0.14, h * 0.89, -d * 0.1]}
                size={[w * 0.7, h * 0.1, d * 0.8]}
                color={tint}
              />
            </>
          )}
          {open && (
            <>
              <BoxBatch items={floors} castShadow />
              {[-w / 2 + 0.5, w / 2 - 0.5].flatMap((x) =>
                [-d / 2 + 0.5, d / 2 - 0.5].map((z) => (
                  <Block
                    key={`${x}-${z}`}
                    at={[x, h / 2, z]}
                    size={[0.6, h, 0.6]}
                    color={tint}
                  />
                )),
              )}
            </>
          )}
          {!open && <BoxBatch items={floors} />}
          {!open && (
            <>
              <BoxBatch items={darkWindows} />
              <BoxBatch items={litWindows} emissive="#d98a3c" />
            </>
          )}
          <Block
            at={[0, 0.9, d / 2 + 0.08]}
            size={[industry ? 3 : 1.7, 1.9, 0.16]}
            color="#2e3656"
          />
          <Block
            at={[0, 2.05, d / 2 + 0.25]}
            size={[industry ? 3.4 : 2.2, 0.2, 0.65]}
            color="#c8643c"
          />
          {known && (
            <Block
              at={[0, 2.5, d / 2 + 0.1]}
              size={[w * 0.62, 0.34, 0.16]}
              color={industry ? "#e0b84a" : "#3e8a87"}
            />
          )}
          <Block
            at={[-w * 0.22, h * 0.95, 0]}
            size={[1.8, 0.75, 1.6]}
            color="#9a8e80"
          />
          <Cylinder
            at={[-w * 0.25, h + 1, -d * 0.24]}
            radius={0.32}
            height={2}
            color="#3e8a87"
          />
        </>
      )}
      {!open && <BoxBatch items={floors} />}
      {!open && <BoxBatch items={darkWindows} />}
      {/* 켜진 창과 빛 번짐. 전력이 모자라면 이 묶음 전체가 깜빡인다. */}
      <group ref={lights}>
        {/* 낮에도 켜진 창이 보이도록 조금 더 밝게 */}
        {!open && <BoxBatch items={litWindows} emissive="#f0a654" />}
        {!open && litWindows.length > 0 && (
          <>
            <Glow
              at={[0, h * 0.5, d / 2 + 0.6]}
              size={[w * 1.5, h * 1.15]}
              strength={litWindows.length / Math.max(1, windows.length)}
            />
            <Glow
              at={[w / 2 + 0.6, h * 0.5, 0]}
              size={[d * 1.5, h * 1.15]}
              rotation={[0, Math.PI / 2, 0]}
              strength={litWindows.length / Math.max(1, windows.length)}
            />
          </>
        )}
        {lit && !broken && (
          <NeonSign type={b.type} w={w} h={h} d={d} power={b.powerSupply} open={open} />
        )}
        {owned && b.powered && (
          <Glow
            at={[0, 0.65, d / 2 + 3]}
            size={[w * 1.3, 7]}
            rotation={[-Math.PI / 2, 0, 0]}
            strength={0.8 * b.powerSupply}
          />
        )}
      </group>
      {ignite > 0 && <IgniteFlash key={ignite} w={w} h={h} d={d} />}
      <Block
        at={[0, 0.9, d / 2 + 0.08]}
        size={[industry ? 3 : 1.7, 1.9, 0.16]}
        color="#2e3656"
      />
      <Block
        at={[0, 2.05, d / 2 + 0.25]}
        size={[industry ? 3.4 : 2.2, 0.2, 0.65]}
        color="#c8643c"
      />
      {known && (
        <Block
          at={[0, 2.5, d / 2 + 0.1]}
          size={[w * 0.62, 0.34, 0.16]}
          color={industry ? "#e0b84a" : "#3e8a87"}
        />
      )}
      <Block
        at={[-w * 0.22, h * 0.95, 0]}
        size={[1.8, 0.75, 1.6]}
        color="#9a8e80"
      />
      <Cylinder
        at={[-w * 0.25, h + 1, -d * 0.24]}
        radius={0.32}
        height={2}
        color="#3e8a87"
      />
        </>
      )}
      {district && <DistrictBuildingArt
        type={b.type} id={b.id} w={w} h={h} d={d} condition={b.condition} live={live} wear={b.wear}
      />}
      {b.type === "residential" && (
        <>
          <Block
            at={[-w * 0.3, h * 0.7, d * 0.54]}
            size={[w * 0.34, h * 0.2, 1]}
            color="#6f7f8f"
          />
          {[1, 3, 5].filter((i) => i < storeys).map((i) => (
            <Block
              key={i}
              at={[w * 0.32, i * FLOOR_H, d * 0.54]}
              size={[w * 0.25, 0.3, 1.4]}
              color="#c49a72"
            />
          ))}
          <Block
            at={[w * 0.12, h + 0.6, -d * 0.3]}
            size={[0.15, 2.7, 0.15]}
            color="#6f7f8f"
            rotation={[0.1, 0.1, -0.1]}
          />
        </>
      )}
      {b.type === "clinic" && (
        <>
          <Block
            at={[-w * 0.43, h * 0.33, 1]}
            size={[3.3, h * 0.67, d + 1.2]}
            color="#c2b8a6"
          />
          <Block
            at={[w * 0.43, h * 0.33, 1]}
            size={[3.3, h * 0.67, d + 1.2]}
            color="#c2b8a6"
          />
          <Block
            at={[0, h * 0.7, d / 2 + 0.1]}
            size={[2.6, 0.62, 0.18]}
            color="#c8643c"
          />
          <Block
            at={[0, h * 0.7, d / 2 + 0.15]}
            size={[0.62, 2.6, 0.18]}
            color="#c8643c"
          />
        </>
      )}
      {industry && (
        <>
          <Block
            at={[0, h + 0.2, 0]}
            size={[w + 1, 0.4, d + 1]}
            rotation={[0, 0, 0.04]}
            color="#9a9690"
          />
          {[-3, 0, 3].map((x, i) => (
            <Cylinder
              key={x}
              at={[x, 1.2, d * 0.6 + 1]}
              radius={0.7}
              height={2}
              color={i % 2 ? "#b09a74" : "#8a8a90"}
            />
          ))}
          <Block
            at={[w * 0.65, 0.9, 0]}
            size={[1.8, 1.7, 2.2]}
            color="#a88a64"
          />
        </>
      )}
      {b.type === "substation" && (
        <>
          {[-2, 2].map((x) => (
            <group key={x} position={[x, 0, d * 0.7]}>
              <Block at={[0, 1.25, 0]} size={[2.5, 2, 2.6]} color="#7187a1" />
              {[-0.8, 0, 0.8].map((xx) => (
                <Cylinder
                  key={xx}
                  at={[xx, 2.8, 0]}
                  radius={0.18}
                  height={1.3}
                  color="#e0cfa4"
                />
              ))}
            </group>
          ))}
          <Block at={[0, 5, d * 0.7]} size={[9, 0.28, 0.28]} color="#7c8296" />
        </>
      )}
      {b.type === "waterworks" && (
        <>
          {[-3, 3].map((x) => (
            <group key={x}>
              <Cylinder
                at={[x, 1.1, 0]}
                radius={2.5}
                height={2}
                color="#d7cec2"
              />
              <Cylinder
                at={[x, 2.15, 0]}
                radius={2.2}
                height={0.1}
                color="#3e8a87"
              />
            </group>
          ))}
          <Cylinder
            at={[0, 3, 0]}
            radius={0.2}
            height={8}
            rotation={[0, 0, Math.PI / 2]}
            color="#c9b8a1"
          />
        </>
      )}
      {(b.type === "rooftop" || b.type === "lab") && (
        <>
          <Block
            at={[0, h + 0.8, 0]}
            size={[w * 0.7, 0.18, d * 0.7]}
            rotation={[0.25, 0, 0]}
            color="#3b5f78"
          />
          {[-2, 0, 2].map((x) => (
            <Block
              key={x}
              at={[x, h + 0.9, 0]}
              size={[0.08, 0.2, d * 0.75]}
              rotation={[0.25, 0, 0]}
              color="#dfd7cc"
            />
          ))}
        </>
      )}
      {b.type === "tower" && (
        <>
          <Block at={[0, h, 0]} size={[8, 0.6, 7]} color="#bba98a" />
          <Block at={[0, h + 2, 0]} size={[5, 3.4, 4]} color="#8190a1" />
          <Cylinder
            at={[0, h + 6, 0]}
            radius={0.12}
            height={5}
            color="#e2d2a8"
          />
          <group position={[0, h + 4, 0]} ref={roof}>
            <mesh rotation={[Math.PI / 2, 0, 0.4]}>
              <sphereGeometry args={[1.7, 12, 8, 0, Math.PI]} />
              <meshStandardMaterial color="#cdc6b2" side={2} />
            </mesh>
          </group>
        </>
      )}
      {!district && (b.type === "store" || b.type === "market") && (
        <Block
          at={[0, 2.6, d * 0.6]}
          size={[w * 0.9, 0.15, 2.4]}
          color="#758ba3"
          rotation={[0.12, 0, 0]}
        />
      )}
      {owned && (
        <>
          <Cylinder
            at={[w * 0.57, 2, d * 0.42]}
            radius={0.07}
            height={3.6}
            color="#cdbaa2"
          />
          <Block
            at={[w * 0.57 + 0.6, 3.2, d * 0.42]}
            size={[1.2, 0.7, 0.05]}
            color="#ceb491"
          />
          <Block
            at={[0, 0.62, d * 0.64]}
            size={[1.6, 0.15, 0.6]}
            color="#f2c86a"
            emissive={
              b.powered || b.status === "restoring" ? "#e08a3a" : "#000000"
            }
          />
        </>
      )}
      {b.active && b.facility === "farm" && (
        <>
          <Block
            at={[0, h + 0.4, d * 0.15]}
            size={[w * 0.6, 0.8, d * 0.55]}
            color="#7389a2"
          />
          {[-2, 0, 2].map((x) => (
            <Block
              key={x}
              at={[x, h + 1, d * 0.15]}
              size={[0.5, 0.8, d * 0.5]}
              color="#86b266"
            />
          ))}
        </>
      )}
      {b.active && b.facility === "generator" && (
        <group
          position={[w * 0.2, h + 1, 0]}
          ref={b.type !== "tower" ? roof : undefined}
        >
          <Block at={[0, 0, 0]} size={[3, 0.12, 0.3]} color="#d8ccb0" />
          <Block at={[0, 0, 0]} size={[0.3, 0.12, 3]} color="#d8ccb0" />
        </group>
      )}
      {selected && (
        <>
          <mesh position={[0, 0.56, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry
              args={[Math.max(w, d) * 0.64, Math.max(w, d) * 0.67, 48]}
            />
            <meshBasicMaterial
              color="#cfe6a8"
              transparent
              opacity={0.75}
              depthWrite={false}
              fog={false}
            />
          </mesh>
          {/* 이름표는 두지 않는다(선택 카드가 같은 정보를 보여 준다). 둘레 고리만 표시 */}
        </>
      )}
    </group>
  );
}
const OUTLINE_Y = 0.63,
  OUTLINE_W = 0.3,
  DASH = 1.1,
  GAP = 0.75;
/** 건물 발밑의 사각 테두리. 운영 중: 이어진 청록 빛 띠 / 멈춤: 흐린 회색 점선 */
function StatusOutline({ w, d, live }: { w: number; d: number; live: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  const pieces = useMemo(() => {
    const list: { x: number; z: number; sx: number; sz: number }[] = [];
    const side = (length: number, along: "x" | "z", offset: number) => {
      if (live) {
        list.push(
          along === "x"
            ? { x: 0, z: offset, sx: length, sz: OUTLINE_W }
            : { x: offset, z: 0, sx: OUTLINE_W, sz: length },
        );
        return;
      }
      const count = Math.max(2, Math.floor((length + GAP) / (DASH + GAP))),
        step = length / count;
      for (let i = 0; i < count; i++) {
        const c = -length / 2 + step * (i + 0.5);
        list.push(
          along === "x"
            ? { x: c, z: offset, sx: step - GAP, sz: OUTLINE_W }
            : { x: offset, z: c, sx: OUTLINE_W, sz: step - GAP },
        );
      }
    };
    side(w + OUTLINE_W, "x", d / 2);
    side(w + OUTLINE_W, "x", -d / 2);
    side(d - OUTLINE_W, "z", w / 2);
    side(d - OUTLINE_W, "z", -w / 2);
    return list;
  }, [w, d, live]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new Object3D();
    pieces.forEach((p, i) => {
      o.position.set(p.x, OUTLINE_Y, p.z);
      o.scale.set(p.sx, 0.06, p.sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [pieces]);
  const color = useMemo(() => new Color(live ? "#6fe0bd" : "#c4b9ab"), [live]);
  return (
    <instancedMesh
      key={pieces.length}
      ref={ref}
      args={[undefined, undefined, pieces.length]}
      raycast={() => null}
    >
      <boxGeometry />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={live ? 0.75 : 0.45}
        blending={live ? AdditiveBlending : NormalBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

export default memo(
  CityBuilding,
  (a, b) =>
    a.selected === b.selected &&
    a.paused === b.paused &&
    a.onSelect === b.onSelect &&
    a.onContext === b.onContext &&
    a.details === b.details &&
    a.building.working.join() === b.building.working.join() &&
    a.building.status === b.building.status &&
    a.building.owner === b.building.owner &&
    a.building.facility === b.building.facility &&
    a.building.progress === b.building.progress &&
    a.building.powered === b.building.powered &&
    a.building.powerSupply === b.building.powerSupply &&
    a.building.activity === b.building.activity &&
    a.building.warning === b.building.warning &&
    a.building.workerCount === b.building.workerCount &&
    a.building.condition === b.building.condition &&
    a.building.wear === b.building.wear &&
    a.building.level === b.building.level &&
    a.building.complexSize === b.building.complexSize &&
    a.building.projectKind === b.building.projectKind &&
    a.building.crew === b.building.crew &&
    a.building.roomBuild === b.building.roomBuild &&
    JSON.stringify(a.building.links) === JSON.stringify(b.building.links),
);
