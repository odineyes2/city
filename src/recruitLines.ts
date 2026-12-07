// 되찾은 그 자리에서 합류를 청하는 원래 주민과의 짧은 대화.
// 사람마다 따로 쓰지 않고 상황(전투·협상) × 직업(역할) × 특성 조각을 이어 붙인다. 고르는 순서는 사람 아이디로 고정.
import { jobName } from "./roster";
import { josa } from "./korean";
import type { Role, TraitId, Visitor } from "./model";

export interface SceneLine {
  /** "joiner": 합류를 청하는 사람, "leader": 우리 지도자 */
  speaker: "joiner" | "leader";
  text: string;
}

const pick = <T,>(list: T[], seed: number, salt: number) => list[(seed + salt * 7) % list.length];
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

const OPEN: Record<"battle" | "negotiate", string[]> = {
  battle: [
    "…정말 {gangObj} 몰아낸 거예요? 저는 {nameIs}.",
    "{gangSubj} {building} 안쪽에 우리를 가둬 뒀어요. 덕분에 살았어요. {nameIs}.",
    "총소리가 멎길래 끝난 줄 알았어요. 당신들이 이긴 거군요. 저는 {nameIs}.",
    "숨어서 다 봤어요. 그렇게 싸우는 사람들은 처음이에요. {nameIs}.",
  ],
  negotiate: [
    "피 한 방울 안 보고 끝낼 줄은 몰랐어요. 저는 {nameIs}.",
    "{gangWith} 말로 담판을 짓다니, 배짱 좋네요. {nameIs}.",
    "{building}에서 계속 숨죽여 살았어요. 이제야 숨이 좀 쉬어지네요. 저는 {nameIs}.",
    "협상하는 걸 문틈으로 들었어요. 당신들이라면 믿어도 될 것 같아요. {nameIs}.",
  ],
};
const WORK: Record<Role, string[]> = {
  farmer: [
    "그 녀석들 밑에서 {job} 일을 했어요. 먹을 걸 키우는 건 자신 있어요.",
    "{job}였어요. 흙이랑 물만 있으면 뭐든 키워 볼게요.",
  ],
  engineer: [
    "고장 난 건 다 제 손을 거쳤죠. {job}였어요. 뭐든 고쳐 볼게요.",
    "{job} 일을 했어요. 전선이든 배관이든 맡겨만 주세요.",
  ],
  scavenger: [
    "폐허 구석구석은 제가 제일 잘 알아요. {job}로 먹고살았거든요.",
    "{job}였어요. 쓸 만한 건 냄새로 찾아요.",
  ],
  guard: [
    "{gangSubj} 시켜서 억지로 망을 봤어요. 이번엔 지킬 가치가 있는 걸 지키고 싶어요.",
    "{job}였어요. 이번엔 제 사람들을 지키고 싶어요.",
  ],
};
const ASK = [
  "이제 여긴 우리 구역이에요. 같이 지낼래요?",
  "우리 공동체엔 손이 더 필요해요. 함께하겠어요?",
  "{building}{eunNeun} 이제 안전해요. 원하면 우리와 같이 가요.",
];
const CLOSE: Record<TraitId | "none", string> = {
  diligent: "받아 주신다면 누구보다 먼저 일어나 일할게요.",
  handy: "손재주 하나는 자신 있어요. 실망시키지 않을게요.",
  tough: "웬만한 일로는 안 쓰러져요. 믿어 주세요.",
  cheerful: "좋아요! 오늘부터 식구네요. 잘 부탁해요!",
  sharpshooter: "총 다루는 건 제 몫이에요. 등 뒤는 맡겨 주세요.",
  glutton: "…밥은 좀 많이 먹는 편인데, 괜찮죠?",
  timid: "저, 싸움은 무서워요… 그래도 다른 일은 열심히 할게요.",
  none: "받아 주신다면요. 열심히 할게요.",
};
const FULL: SceneLine[] = [
  { speaker: "leader", text: "지금은 쉘터에 자리가 없어요. 주거 칸이 생기면 꼭 부를게요." },
  { speaker: "joiner", text: "알겠어요. 그때까지 여기서 기다릴게요." },
];

/** 합류 대화. full이면(수용 인원이 찼으면) 자리가 생기면 부르겠다는 말로 끝난다 */
export function recruitLines(
  v: Visitor,
  ctx: { kind: "battle" | "negotiate"; building: string; gang: string; full: boolean },
): SceneLine[] {
  const seed = seedOf(v.id),
    job = jobName(v.job) ?? "잡일꾼";
  const fill = (s: string) =>
    s
      .replaceAll("{nameIs}", `${v.name}${josa(v.name, "이에요", "예요").slice(v.name.length)}`)
      .replaceAll("{gangObj}", josa(ctx.gang, "을", "를"))
      .replaceAll("{gangSubj}", josa(ctx.gang, "이", "가"))
      .replaceAll("{gangWith}", josa(ctx.gang, "과", "와"))
      .replaceAll("{eunNeun}", josa(ctx.building, "은", "는").slice(ctx.building.length))
      .replaceAll("{building}", ctx.building)
      .replaceAll("{job}", job);
  const lines: SceneLine[] = [
    { speaker: "joiner", text: fill(pick(OPEN[ctx.kind], seed, 1)) },
    { speaker: "joiner", text: fill(pick(WORK[v.role], seed, 2)) },
  ];
  if (ctx.full) return [...lines, ...FULL];
  return [
    ...lines,
    { speaker: "leader", text: fill(pick(ASK, seed, 3)) },
    { speaker: "joiner", text: CLOSE[v.trait ?? "none"] },
  ];
}
