// 칸에 고장·침수가 생기면 담당자(그 칸 일꾼 → 같은 건물 일꾼 → 서린)가 보고하는 짧은 대화.
// 사건 × 시설 × 보고자 특성 조각을 이어 붙인다. 고르는 순서는 사건 번호로 고정.
import { INCIDENTS } from "./incidents";
import { josa } from "./korean";
import type { Facility, Incident, TraitId } from "./model";

export interface ReportContext {
  /** 예: "서부 공동 주택 수경 농장" */
  where: string;
  facility: Facility | null;
  /** 같은 건물에 먼저 난 침수가 번진 것인가 */
  spread: boolean;
  /** 보고자: 주민이면 특성, 서린이면 "seorin" */
  reporter: TraitId | null | "seorin";
}

const pick = (list: string[], n: number) => list[n % list.length];

const OPEN = {
  breakdown: [
    "큰일이에요! {whereSubj} 멈췄어요.",
    "{where}에서 보고드려요. 설비가 완전히 서 버렸어요.",
    "{where} 쪽에 문제가 생겼어요. 기계가 멈췄어요.",
  ],
  flood: ["{where}에 물이 차오르고 있어요!", "지하에서 물이 새요. {whereSubj} 잠겼어요."],
  spread: ["물이 번졌어요! 이제 {where}까지 잠겼어요.", "막지 못한 물이 {where}까지 넘어왔어요."],
};
const SEORIN_OPEN = {
  breakdown: "{where}에서 고장 신호가 들어왔어요. 지금 그 칸을 맡은 사람이 없어요.",
  flood: "{where}에 침수 경보가 들어왔어요. 근처에 사람이 없어서 제가 대신 알려 드려요.",
  spread: "물이 {where}까지 번졌다는 경보예요.",
};
const EFFECT: Partial<Record<Facility, string>> = {
  farm: "이대로면 식량이 덜 나와요.",
  pump: "식수가 끊길 수 있어요.",
  generator: "전력이 모자라질 거예요.",
  workshop: "자재 생산이 멈춰요.",
};
const ADVICE = {
  breakdown: "부품만 있으면 제대로 고칠 수 있어요. 급하면 임시로 버티게 할 수도 있고요.",
  flood: "물을 빼거나, 우선 막아서 더 번지지 않게 할 수 있어요.",
};
const CLOSE: Partial<Record<TraitId, string>> = {
  cheerful: "걱정 마세요, 금방 해결할 수 있어요!",
  timid: "저, 저기… 어떻게 하죠?",
  diligent: "말씀만 하세요. 바로 손볼게요.",
  handy: "공구만 주시면 제가 바로 고칠게요.",
  tough: "이 정도로는 안 무너져요. 지시만 주세요.",
  glutton: "…일단 밥은 먹고 고쳐도 되죠?",
};

export function incidentLines(i: Incident, ctx: ReportContext): string[] {
  const kind = i.kind === "flood" ? (ctx.spread ? "spread" : "flood") : "breakdown";
  const fill = (s: string) =>
    s.replaceAll("{whereSubj}", josa(ctx.where, "이", "가")).replaceAll("{where}", ctx.where);
  const effect =
    i.kind === "flood"
      ? `그대로 두면 ${INCIDENTS.floodSpread}시간 뒤 옆 칸으로 번져요.`
      : ((ctx.facility && EFFECT[ctx.facility]) ?? "고치기 전까지 이 칸은 일을 못 해요.");
  const advice = i.kind === "flood" ? ADVICE.flood : ADVICE.breakdown;
  if (ctx.reporter === "seorin") return [fill(SEORIN_OPEN[kind]), `${effect} ${advice}`];
  const lines = [fill(pick(OPEN[kind], i.id)), `${effect} ${advice}`];
  const close = ctx.reporter ? CLOSE[ctx.reporter] : undefined;
  if (close) lines.push(close);
  return lines;
}
