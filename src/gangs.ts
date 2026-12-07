// 갱단: 주인 없는 구역을 쥐고 있는 무력 집단(세력과 다르다 — 세력은 외교 상대, 갱단은 되찾을 상대).
// 갱단 하나 = GANGS의 정의 하나(이름·색·조직원·초상화) + 맵마다 MAP_GANGS에 "어느 구역을 쥐는지·본거지·행동대장이 나오는 비율".
// 새 갱단은 정의 하나와 초상화(public/gangs/<갱단>/<조직원>.webp, 512px, 배경 지운 판은 cut/ 아래)만 더하면 된다. 규칙은 docs/design/GANGS.md.
//
// 조직원 계급
// - grunt(갱단원): 얼굴이 있는 "유형". 건물 방어력에 맞춰 1~5명이 서고, 같은 유형이 여러 건물에 나와도 된다.
// - lieutenant(행동대장): 이름 있는 한 사람. 되찾은 구역 비율(at)이 차면 우리 영토에서 가장 가까운 갱단 건물에 나타난다.
// - boss(두목): 본거지에만 있다. 행동대장이 모두 쓰러지거나 투항하면 본거지가 열린다.
import type { GangLieutenantStatus, GangState } from "./model";

export type GangRank = "grunt" | "lieutenant" | "boss";
/** 판정 결과(우리 쪽에서 본 것) */
export type Outcome = "battleWon" | "battleLost" | "negotiateWon" | "negotiateLost";
/** 이름 있는 조직원(행동대장·두목)의 대사. {building}은 건물 이름({buildingObj}·{buildingTopic}는 을/를·은/는이 붙은 꼴, {gangTopic}도 같음), {leader}는 우리 지도자 이름으로 바뀐다 */
export interface GangLines {
  /** 전투·협상 전 장면: 조직원 → 우리 지도자 → 조직원 순서로 세 줄 */
  battle: [string, string, string];
  negotiate: [string, string, string];
  /** 판정 결과 뒤 한마디(결과 장면의 첫 줄) */
  after: Record<Outcome, string>;
  /** 결과 장면에서 우리 지도자가 받는 말 */
  reply: Record<Outcome, string>;
}
export interface GangMember {
  id: string;
  name: string;
  /** 별명(따옴표 없이) */
  alias?: string;
  rank: GangRank;
  /** 화면에 쓰는 역할 이름(칼잡이·행동대장 등) */
  title: string;
  /** 싸우는 방식(근접·원거리·방어 등, 전투 창 표시용) */
  style: string;
  /** 전투력. 갱단원은 건물 방어력에 맞춰 비율대로 늘거나 준다 */
  power: number;
  /** 평화 협상 때 더해지는 경계심(행동대장·두목) */
  resolve?: number;
  description: string;
  /** 초상화 생성 프롬프트(2026-12-07 animagine-xl-4.0, 1024px → 512px) */
  prompt: string;
  /** 대화 장면용(초상화가 없을 때 그림 초상) */
  gender: "female" | "male";
  /** 행동대장·두목 대사(갱단원은 없음, 첫 대면은 FIRST_SCENE) */
  lines?: GangLines;
}
export interface GangDef {
  id: string;
  name: string;
  color: string;
  description: string;
  members: GangMember[];
}
export interface GangPlacement {
  gang: string;
  /** 갱단이 쥔 건물(본거지 포함) */
  territory: number[];
  hq: number;
  /** 행동대장과 나타나는 시점(본거지를 뺀 구역 중 되찾은 비율) */
  lieutenants: { member: string; at: number }[];
}

const CROW_PROMPT_TAIL = "rust orange crow emblem patch";
export const GANGS: Record<string, GangDef> = {
  "rust-crows": {
    id: "rust-crows",
    name: "녹슨 까마귀단",
    color: "#d0533c",
    description:
      "무너진 관측 타워를 차지하고 옛 방송 장비로 도시의 전파를 쥔 갱단. 길목마다 통행세를 걷고, 밤이면 타워 꼭대기에서 붉은 신호등을 깜빡인다.",
    members: [
      {
        id: "boss",
        name: "마그누스 벨",
        alias: "확성기",
        rank: "boss",
        title: "두목",
        style: "지휘",
        power: 30,
        resolve: 10,
        description: "옛 라디오 DJ. 타워에서 도시 전체에 방송하며 갱단을 부린다.",
        prompt: `1boy, adult man, Caucasian, slicked-back dark hair, long black coat with high collar, radio headset around neck, cracked aviator sunglasses, ${CROW_PROMPT_TAIL}, rust orange scarf, holding vintage microphone, smug confident grin`,
        gender: "male",
        lines: {
          battle: [
            "아아, 마이크 테스트. 도시의 청취자 여러분, 오늘의 특집! 쉘터 촌뜨기들이 제 타워를 오르고 있습니다!",
            "방송은 여기까지야, 마그누스.",
            "그럼 마지막 곡을 틀어 드리죠. 제목은… '추락'!",
          ],
          negotiate: [
            "협상이라니, 시청률 안 나오는 장면이군. 그래도 들어 드리죠. 짧게.",
            "타워를 넘겨. 까마귀단은 여기서 끝내.",
            "끝? 하하… 방송은 끝나도 전파는 남는 법이죠. 좋아요, 조건을 봅시다.",
          ],
          after: {
            battleWon: "지직… 방송… 종료… 다음 주파수에서… 만나…",
            battleLost: "청취자 여러분, 침입자는 퇴장했습니다! 다음 곡 갑니다!",
            negotiateWon: "좋습니다. 오늘부로 까마귀단 해산 방송입니다. 마지막 곡은… 당신이 고르시죠.",
            negotiateLost: "협상 결렬! 시청자 여러분, 박수!",
          },
          reply: {
            battleWon: "방송은 끝났어. 이제 이 도시는 우리가 지킨다.",
            battleLost: "…끝난 게 아니야, 마그누스. 다시 올라온다.",
            negotiateWon: "그럼 마지막 곡은… '새벽'으로 하지.",
            negotiateLost: "다시 오지. 그땐 네 방송을 끝낸다.",
          },
        },
      },
      {
        id: "nadia",
        name: "나디아 오콘쿼",
        alias: "가위",
        rank: "lieutenant",
        title: "행동대장",
        style: "근접",
        power: 18,
        resolve: 6,
        description: "쌍칼을 쓰는 칼잡이. 반사 바이저 뒤로 눈을 보이지 않는다.",
        prompt: `1girl, adult woman, Black, dark skin, short braided hair, reflective visor, black leather jacket, ${CROW_PROMPT_TAIL}, rust orange scarf, twin knives crossed, sharp confident smirk`,
        gender: "female",
        lines: {
          battle: [
            "또 영웅 놀이야? 마침 내 가위가 오늘 날이 잘 섰거든.",
            "그 가위, {building}에서 내려놔.",
            "말로 해서 될 사람이었으면 여기까지 안 왔지. 와 봐.",
          ],
          negotiate: [
            "협상? 칼 든 사람한테 말로 오다니, 배짱은 인정해 줄게.",
            "피 보는 것보다 나을 거야. {building}에서 물러나 줘.",
            "물러나는 값은 비싸. 그래도… 들어는 보지.",
          ],
          after: {
            battleWon: "칫… 오늘은 네 날이네. 다음엔 이렇게 쉽지 않을 거야.",
            battleLost: "거 봐, 날이 잘 섰다니까.",
            negotiateWon: "좋아, 이번엔 물러나 주지. 대신 우리 몫은 꼬박꼬박 챙길 거야.",
            negotiateLost: "그 정도 조건으론 어림없어.",
          },
          reply: {
            battleWon: "다음은 없어. 이 구역에서 물러나.",
            battleLost: "…다시 온다. 그땐 그 가위부터 부러뜨리지.",
            negotiateWon: "몫은 주지. 대신 우리 사람들은 건드리지 마.",
            negotiateLost: "그럼 다른 방법을 찾을 수밖에.",
          },
        },
      },
      {
        id: "cheol",
        name: "곽철",
        alias: "쇳덩이",
        rank: "lieutenant",
        title: "행동대장",
        style: "방어",
        power: 24,
        resolve: 8,
        description: "용접한 팔 갑옷과 진압 방패를 든 거한. 물러서는 법이 없다.",
        prompt: `1boy, adult man, East Asian, tan skin, buzz cut, broad muscular build, welded scrap metal arm armor, riot shield, ${CROW_PROMPT_TAIL}, rust orange armband, stern intimidating expression`,
        gender: "male",
        lines: {
          battle: [
            "……여기서부턴 못 지나간다.",
            "비켜 주면 아무도 안 다쳐.",
            "(방패를 땅에 내려찍는다) ……와라.",
          ],
          negotiate: [
            "……말로 하겠다고?",
            "당신도 이 싸움이 지겹잖아. {buildingObj} 넘기고 끝내자.",
            "……조건부터 들어 보지.",
          ],
          after: {
            battleWon: "……강하군. 졌다.",
            battleLost: "……돌아가라.",
            negotiateWon: "……약속은 지킨다. 너희도 지켜라.",
            negotiateLost: "……안 된다.",
          },
          reply: {
            battleWon: "좋은 싸움이었어. 이제 가.",
            battleLost: "…다음엔 물러서지 않아.",
            negotiateWon: "우리도 지킨다. 약속해.",
            negotiateLost: "…알았어. 다시 오지.",
          },
        },
      },
      {
        id: "knife",
        name: "칼잡이",
        rank: "grunt",
        title: "갱단원",
        style: "근접",
        power: 6,
        description: "마체테를 든 날랜 주자.",
        prompt: `1boy, young adult man, Latino, black mohawk, worn sleeveless jacket, machete on shoulder, ${CROW_PROMPT_TAIL}, rust orange bandana around neck, cocky grin`,
        gender: "male",
      },
      {
        id: "rifle",
        name: "사냥총잡이",
        rank: "grunt",
        title: "갱단원",
        style: "원거리",
        power: 8,
        description: "조준경 달린 사냥총으로 멀리서 겨눈다.",
        prompt: `1girl, adult woman, South Asian, black ponytail, hunting rifle with scope over shoulder, goggles on head, ${CROW_PROMPT_TAIL}, rust orange jacket, cold focused expression`,
        gender: "female",
      },
      {
        id: "shield",
        name: "방패병",
        rank: "grunt",
        title: "갱단원",
        style: "방어",
        power: 7,
        description: "고철로 만든 가시 방패로 길목을 막는다.",
        prompt: `1boy, adult man, Pacific Islander, stocky build, scrap metal shield with spikes, hard hat painted rust orange, ${CROW_PROMPT_TAIL}, padded vest, grim expression`,
        gender: "male",
      },
      {
        id: "molotov",
        name: "화염병잡이",
        rank: "grunt",
        title: "갱단원",
        style: "투척",
        power: 7,
        description: "허리에 화염병 띠를 두르고 다닌다.",
        prompt: `1girl, young adult woman, East Asian, short dyed pink hair, belt of glass bottles, lighter in hand, ${CROW_PROMPT_TAIL}, rust orange bomber jacket, manic grin`,
        gender: "female",
      },
      {
        id: "lookout",
        name: "망꾼",
        rank: "grunt",
        title: "갱단원",
        style: "정찰",
        power: 4,
        description: "쌍안경과 무전기로 우리 움직임을 타워에 알린다.",
        prompt: `1boy, young adult man, Middle Eastern, hood up, binoculars around neck, walkie-talkie, ${CROW_PROMPT_TAIL}, dark rust orange poncho, wary sharp eyes`,
        gender: "male",
      },
    ],
  },
};

/** 맵별 갱단 배치. 맵 번호는 origins.ts MAPS의 키 */
export const MAP_GANGS: Record<string, GangPlacement[]> = {
  // 기본맵 1: 쉘터(0)와 세력 건물(7·8·12·13·17·18)을 뺀 13곳, 본거지는 동남쪽 끝 관측 타워
  "basic-1": [
    {
      gang: "rust-crows",
      territory: [1, 2, 3, 4, 5, 6, 9, 10, 11, 14, 15, 16, 19],
      hq: 19,
      lieutenants: [
        { member: "nadia", at: 1 / 3 },
        { member: "cheol", at: 2 / 3 },
      ],
    },
  ],
};

/** 갱단 첫 대면 장면(어느 갱단이든 같이 쓴다): 갱단원 → 우리 지도자 → 갱단원. {gang}·{building}이 바뀐다 */
export const FIRST_SCENE: Record<"battle" | "negotiate", [string, string, string]> = {
  battle: [
    "{gang} 구역에 뭘 들고 기어들어 왔어? 여긴 통행세 내는 데야.",
    "통행세는 오늘로 끝이야. {building}에서 물러나.",
    "하, 웃기는 소리. 다들 나와! 손님 오셨다!",
  ],
  negotiate: [
    "{gang} 구역이야. 볼일이 뭐지?",
    "싸우러 온 게 아니야. {buildingObj} 넘겨받고 싶어. 조건을 말해 봐.",
    "조건이라… 하나는 확실해. 공짜는 없어. 넘겨받으면 거기서 나는 것 일부는 계속 우리 몫이야.",
  ],
};
/** 갱단 첫 대면 뒤 결과 장면: 갱단원 → 우리 지도자 */
export const FIRST_AFTER: Record<Outcome, [string, string]> = {
  battleWon: ["크윽… 위에 알려야겠어. {gangTopic} 오늘 일을 잊지 않을 거다!", "전해. {buildingTopic} 이제 우리 구역이라고."],
  battleLost: ["거 봐, 통행세는 피로도 내는 거야. 꺼져!", "…다음엔 더 준비해서 온다."],
  negotiateWon: ["좋아, 거래 성립. 우리 몫은 잊지 마.", "약속은 지킨다. 너희도 지켜."],
  negotiateLost: ["말로는 안 돼. 다음엔 더 가져와.", "…다시 오지."],
};
export const gangDef = (id: string) => GANGS[id];
export const gangMember = (gang: string, member: string) =>
  GANGS[gang]?.members.find((m) => m.id === member);
export const gangPortrait = (gang: string, member: string) => `/gangs/${gang}/${member}.webp`;
/** 배경을 지운 조직원 초상화(public/gangs/<갱단>/cut) */
export const gangCutout = (gang: string, member: string) => `/gangs/${gang}/cut/${member}.webp`;
/** 이름 + 별명(예: 나디아 오콘쿼 "가위") */
export const memberLabel = (m: GangMember) => (m.alias ? `${m.name} "${m.alias}"` : m.name);

/** 새 판(또는 갱단 이전의 저장)에 맵의 갱단 상태를 만든다 */
export function initGangs(mapId: string): GangState[] {
  return (MAP_GANGS[mapId] ?? [])
    .filter((p) => GANGS[p.gang])
    .map((p) => ({
      id: p.gang,
      territory: [...p.territory],
      hq: p.hq,
      lieutenants: p.lieutenants.map((l) => ({
        id: l.member,
        status: "waiting" as GangLieutenantStatus,
        building: null,
      })),
      boss: "sealed",
    }));
}
/** 행동대장이 나타나는 비율(맵 배치에서 읽는다) */
export function lieutenantThreshold(mapId: string, gang: string, member: string) {
  return (
    MAP_GANGS[mapId]?.find((p) => p.gang === gang)?.lieutenants.find((l) => l.member === member)
      ?.at ?? 1
  );
}
