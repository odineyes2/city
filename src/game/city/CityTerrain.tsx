import { useMemo } from "react";
import { BoxBatch, Block, noise, type BoxItem } from "./CityGeometry";
export default function CityTerrain() {
  const {
    curbs,
    markings,
    crossings,
    rubble,
    shrubs,
    treeTrunks,
    canopy,
    distant, street, wrecks,
  } = useMemo(() => {
    const curbs: BoxItem[] = [],
      markings: BoxItem[] = [],
      crossings: BoxItem[] = [],
      rubble: BoxItem[] = [],
      shrubs: BoxItem[] = [],
      treeTrunks: BoxItem[] = [],
      canopy: BoxItem[] = [],
      distant: BoxItem[] = [],
      street: BoxItem[] = [],
      wrecks: BoxItem[] = [];
    const streetBox = (position: [number, number, number], scale: [number, number, number], color: string, angle = 0) =>
      street.push({ position, scale, color, rotation: [0, angle, 0] });
    // Chipped asphalt, drain grates, concrete parking stops and lamp remains.
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 4; j++) {
        const x = -48 + i * 20, z = -31 + j * 20;
        streetBox([x, .008, z], [.56, .014, 3.2], "#394448");
        for (let k = 0; k < 4; k++)
          streetBox([x, .022, z - .75 + k * .48], [.50, .014, .085], "#657175");
        streetBox([x + 1.35, .006, z + 2.94], [2.6, .01, 1.8], "#37444a", .20);
        streetBox([x + 2.30, .01, z + 3.58], [1.15, .025, .18], "#4a5756", -.18);
        if ((i + j) % 3 === 1) {
          streetBox([x + 2.9, .15, z - 1.8], [.42, .25, .42], "#6c756f");
          streetBox([x + 2.9, 1.55, z - 1.8], [.11, 2.8, .13], "#3c4b4a");
          streetBox([x + 2.9, 2.93, z - 1.54], [.15, .10, .58], "#637174");
          streetBox([x + 2.9, 2.89, z - 1.35], [.18, .065, .22], "#997b58");
        }
      }
    for (let i = 0; i < 13; i++) {
      const x = -50 + (i % 6) * 20 + (i % 2 ? 2 : -1);
      const z = -30 + Math.floor(i / 6) * 26 + (i % 3) * 4, a = i * .72;
      const color = ["#876954", "#526967", "#777458"][i % 3];
      const w = (xx: number, yy: number, zz: number, sx: number, sy: number, sz: number, c: string) =>
        wrecks.push({ position: [x + xx * Math.cos(a) + zz * Math.sin(a), yy,
          z - xx * Math.sin(a) + zz * Math.cos(a)], scale:[sx,sy,sz],color:c,rotation:[0,a,0] });
      w(0,.53,0,1.79,.60,3.27,color);
      w(0,.81,-.32,1.57,.18,2.44,color);
      w(0,1.06,-.19,1.42,.47,1.59,"#3a4d55");
      w(0,1.31,-.16,1.47,.12,1.09,color);
      w(0,.55,1.67,1.62,.17,.12,"#535655");
      w(0,.53,-1.66,1.58,.18,.11,"#5f544c");
      for (const side of [-1,1]) {
        w(side*.56,.72,1.66,.39,.12,.09,"#b2a488");
        w(side*.56,.69,-1.66,.36,.11,.09,"#8a574d");
        w(side*.74,1.01,-.14,.065,.32,.98,"#506770");
        for (const zz of [-1.04,1.03]) w(side*.87,.33,zz,.24,.46,.54,"#2e3837");
      }
    }
    for (let i=0;i<42;i++) {
      const x=-63+(i%14)*9.7, z=i<14?-55.7:i<28?-52.3:-54;
      if(i<28) streetBox([x,9.23,z],[.11,.75,.11],"#465655");
      else streetBox([x,8.79,z],[2.3,.055,3.5],i%2?"#646b61":"#5a6664");
    }
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 5; x++)
        curbs.push({
          position: [(x - 2) * 20, 0.08, (y - 1.5) * 20],
          scale: [15.8, 0.32, 15.8],
          color: noise(x + y * 5) > 0.5 ? "#677571" : "#757b72",
        });
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 22; j++)
        markings.push({
          position: [-50 + i * 20, 0.018, -51 + j * 5],
          scale: [0.08, 0.018, 1.8],
          color: "#a69a74",
        });
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 24; j++)
        markings.push({
          position: [-58 + j * 5, 0.019, -40 + i * 20],
          scale: [1.8, 0.02, 0.08],
          color: "#a49a78",
        });
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < 5; k++)
          crossings.push({
            position: [-50 + i * 20 + 0.65 * k, 0.025, -40 + j * 20 + 5.8],
            scale: [0.38, 0.02, 2],
            color: "#b2ab92",
          });
    for (let i = 0; i < 150; i++) {
      const x = -56 + noise(i + 3) * 114,
        z = -45 + noise(i + 77) * 91;
      rubble.push({
        position: [x, 0.25 + noise(i) * 0.3, z],
        scale: [
          0.35 + noise(i + 11) * 1.5,
          0.3 + noise(i + 12) * 0.8,
          0.3 + noise(i + 14) * 1.1,
        ],
        rotation: [noise(i) * 0.3, noise(i + 4) * 6, 0.1],
        color: i % 3 ? "#7b7d70" : "#636869",
      });
    }
    for (let i = 0; i < 105; i++) {
      const x = -54 + noise(i + 135) * 108,
        z = -42 + noise(i + 31) * 84;
      shrubs.push({
        position: [x, 0.3, z],
        scale: [
          0.8 + noise(i) * 2,
          0.3 + noise(i + 1) * 0.6,
          0.5 + noise(i + 2) * 1.2,
        ],
        rotation: [0, noise(i) * 6, 0],
        color: i % 3 ? "#4e6554" : "#687a57",
      });
    }
    for (let i = 0; i < 27; i++) {
      const x = -53 + noise(i + 811) * 108,
        z = -43 + noise(i + 350) * 88;
      treeTrunks.push({
        position: [x, 1.6, z],
        scale: [0.2, 3.4, 0.2],
        color: "#514f3a",
      });
      canopy.push({
        position: [x, 3.6, z],
        scale: [2 + noise(i) * 2, 2.1 + noise(i) * 2, 2 + noise(i + 1) * 2],
        rotation: [0, noise(i) * 5, 0.12],
        color: i % 2 ? "#48665b" : "#63806a",
      });
    }
    for (let i = 0; i < 25; i++) {
      const x = ((i % 13) - 6) * 13,
        z = i < 13 ? -66 : 68,
        height = 9 + noise(i + 140) * 38;
      distant.push({
        position: [x, height / 2, z],
        scale: [7 + noise(i) * 6, height, 7 + noise(i + 3) * 5],
        color: i % 3 ? "#5a696a" : "#6e7877",
      });
    }
    return {
      curbs,
      markings,
      crossings,
      rubble,
      shrubs,
      treeTrunks,
      canopy,
      distant, street, wrecks,
    };
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[310, 290]} />
        <meshStandardMaterial color="#414d50" roughness={1} />
      </mesh>
      <Block at={[0, -0.16, 0]} size={[124, 0.25, 104]} color="#333d36" />
      <BoxBatch items={curbs} castShadow />
      <BoxBatch items={markings} />
      <BoxBatch items={crossings} />
      <BoxBatch items={rubble} shape="stone" castShadow />
      <BoxBatch items={shrubs} shape="stone" />
      <BoxBatch items={treeTrunks} castShadow />
      <BoxBatch items={canopy} shape="stone" castShadow />
      <BoxBatch items={distant} castShadow />
      <BoxBatch items={street} />
      <BoxBatch items={wrecks} castShadow />
      <Block at={[0, 8, -54]} size={[132, 1.5, 5.5]} color="#697573" />
      {[-50, -25, 0, 25, 50].map((x) => (
        <Block key={x} at={[x, 3.7, -54]} size={[2.4, 8, 3]} color="#5c6d6b" />
      ))}
      <Block at={[0, 8.9, -55.4]} size={[132, 0.25, 0.16]} color="#3b4d51" />
      <Block at={[0, 8.9, -52.6]} size={[132, 0.25, 0.16]} color="#3b4d51" />
    </group>
  );
}
