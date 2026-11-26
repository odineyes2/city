// 도시 건물의 기본 크기(가로·높이·깊이)와 증축 높이. 건물과 단지 탑이 함께 쓴다.
export const shapes: Record<string, [number, number, number]> = {
  shelter: [10, 3, 8],
  store: [11, 5.5, 9],
  waterworks: [11, 3.8, 10],
  residential: [8.5, 24, 8.5],
  substation: [10, 5, 8],
  workshop: [11, 5.5, 9],
  parking: [12, 12, 12],
  market: [12, 4.5, 9],
  checkpoint: [7, 7, 7],
  lab: [11, 8, 9],
  library: [12, 12, 8],
  warehouse: [13, 6, 11],
  clinic: [13, 16, 10],
  rooftop: [9, 12, 9],
  machine: [11, 9, 10],
  tower: [5, 29, 5],
};

export const shapeOf = (type: string): [number, number, number] =>
  shapes[type] ?? [9, 8, 9];
/** 증축 1단계마다 높은 건물은 2개 층(6.4), 낮은 건물은 1개 층(3.2) */
export const extraHeight = (baseH: number, level: number) =>
  (level - 1) * (baseH >= 12 ? 6.4 : 3.2);
export const buildingHeight = (type: string, level: number) => {
  const h = shapeOf(type)[1];
  return h + extraHeight(h, level);
};
