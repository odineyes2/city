"""등장인물 명부(102명) — 이 파일이 원본이다.

python scripts/roster.py 로 src/data/roster.json(게임이 읽음)과 docs/ROSTER.md(검토용 표 + 초상화 프롬프트)를 만든다.
초상화는 2026-12-05 이 프롬프트로 그려 public/portraits/<번호>.webp(512px)에 넣었다. 사람을 바꾸면 그 사람만 다시 그린다. 세계관은 사이버펑크 '인상'을 빌린 새 설정이다.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# 직업: 화면 이름, 게임 역할(farmer 재배·engineer 기술·scavenger 수색·guard 경비), 한 줄 설명, 초상화 복장
JOBS = {
    "hydro": ("수경 재배사", "farmer", "물과 빛만으로 작물을 키운다", "work apron over a navy jumpsuit, rubber gloves in pocket, small sprout badge"),
    "fungus": ("균사 농부", "farmer", "어둠 속에서 버섯과 균사를 기른다", "patched field coat, cloth mask around the neck, spore jars on belt"),
    "cook": ("합성 조리사", "farmer", "합성 단백질과 남은 재료로 끼니를 만든다", "rolled-up sleeves, stained cook jacket, ladle tucked in belt"),
    "solder": ("회로 땜장이", "engineer", "타 버린 회로를 이어 불을 다시 켠다", "magnifier headband, tool vest full of wires, soldering iron"),
    "limb": ("의체 정비사", "engineer", "기계 팔다리와 관절을 고친다", "mechanic coveralls, articulated tool brace on one forearm"),
    "grid": ("배전 등반공", "engineer", "철탑과 전선을 타고 전기를 잇는다", "insulated jacket, climbing harness straps, cable coil on shoulder"),
    "drone": ("드론 조립공", "engineer", "부품을 모아 날 것을 만든다", "workshop jacket with drone parts, small drone perched on shoulder"),
    "scrap": ("고철 사냥꾼", "scavenger", "폐허에서 쓸 만한 금속을 찾아낸다", "layered scavenger gear, utility belt, scratched goggles pushed up"),
    "data": ("데이터 발굴꾼", "scavenger", "옛 저장 장치에서 기록을 캐낸다", "hooded jacket, data cables, old drives clipped to belt"),
    "guide": ("폐허 길잡이", "scavenger", "무너진 길을 외워 사람을 이끈다", "weathered long coat, map case, flashlight on strap"),
    "signal": ("신호 도둑", "scavenger", "끊긴 회선과 전파를 몰래 엿듣고 잇는다", "hoodie, portable antenna on back, glowing wrist display"),
    "bodyguard": ("계약 경호원", "guard", "돈이든 약속이든, 맡은 사람을 지킨다", "light armored vest over a dark suit, earpiece"),
    "sniper": ("옥상 저격수", "guard", "높은 곳에서 동네를 내려다보며 지킨다", "long coat, rifle strap across the chest, fingerless gloves"),
    "pilot": ("드론 관제사", "guard", "치안 드론을 몰던 눈으로 하늘을 지킨다", "old patrol uniform jacket, control gauntlet on one hand"),
    "bouncer": ("바운서", "guard", "클럽과 시장 입구에서 들일 사람과 막을 사람을 가린다", "black bomber jacket, earpiece, fingerless gloves"),
    "neon": ("네온 컴패니언", "scavenger", "홍등가 골목에서 일하던 수다쟁이, 말로 정보를 캐낸다", "cropped bomber jacket with neon trim over a hoodie, casual street outfit, modest clothing"),
}

# 피부 4단계·머리색 7가지·머리 모양은 게임 외모 목록(residentLook.ts)과 같은 번호다.
SKIN = ["light tan skin", "tan skin", "fair skin", "dark brown skin"]
HAIR = ["dark hair", "brown hair", "gray hair", "black hair", "chestnut hair", "auburn hair", "blonde hair"]
STYLE = {"long": "long hair", "ponytail": "ponytail", "bob": "bob cut", "short": "short hair", "crop": "cropped hair", "swept": "swept-back hair"}
ACCENT = ["red", "orange", "yellow", "mint", "sky blue", "purple", "pink", "lime"]
ACCESSORY = ["scarf", "backpack straps", "bandana", "goggles around the neck", "headphones around the neck", "small flower pin", "bandage on the cheek"]
MOOD = {
    "diligent": "focused expression", "handy": "confident small smile", "tough": "stern expression",
    "cheerful": "bright smile", "sharpshooter": "sharp calm eyes", "glutton": "relaxed grin", "timid": "shy nervous expression",
}
NATION_LOOK = {
    "한국": "East Asian", "일본": "East Asian", "중국": "East Asian", "베트남": "Southeast Asian", "필리핀": "Southeast Asian",
    "미국": "", "멕시코": "Latin American", "브라질": "Brazilian", "캐나다": "", "프랑스": "European", "독일": "European",
    "러시아": "Eastern European", "영국": "British", "이탈리아": "Italian", "폴란드": "Eastern European",
    "인도": "South Asian", "나이지리아": "West African", "이집트": "Middle Eastern", "이란": "Persian",
    "튀르키예": "Turkish", "케냐": "East African", "안드로이드": "",
}

# (이름, 성별 F/M, 나라, 나이(안드로이드는 가동 연수), 직업, 특성, 출신 배경 또는 None, 피부, 머리색, 머리 모양, 사연)
P = [
    # 한국 30
    ("윤서", "F", "한국", 24, "hydro", "diligent", None, 2, 3, "long", "옥상 온실을 혼자 지켜 온 재배사. 마지막 상추 씨앗을 주머니에 넣고 다닌다."),
    ("도윤", "M", "한국", 31, "solder", "handy", "engineer", 2, 3, "short", "고장 난 신호등을 고쳐 골목에 불을 다시 켠 적이 있다."),
    ("하린", "F", "한국", 27, "scrap", "tough", None, 0, 1, "ponytail", "무너진 백화점을 열두 번 드나들고도 멀쩡히 돌아왔다."),
    ("서진", "M", "한국", 35, "bodyguard", "sharpshooter", "guard", 2, 3, "crop", "회사 간부를 지키던 경호원. 회사가 사라진 뒤에도 정장을 버리지 못했다."),
    ("지호", "M", "한국", 22, "signal", "cheerful", None, 0, 3, "swept", "끊긴 방송망에 몰래 음악을 흘려보내던 장난꾸러기."),
    ("수아", "F", "한국", 29, "cook", "glutton", "farmer", 2, 4, "bob", "버섯 하나로 다섯 가지 요리를 만든다. 맛보는 게 일의 절반이라고 우긴다."),
    ("이준", "M", "한국", 40, "grid", "tough", "engineer", 1, 3, "short", "철탑 꼭대기에서 폭풍을 세 번 버텼다."),
    ("나래", "F", "한국", 33, "guide", "diligent", None, 2, 3, "long", "지하철 노선도를 통째로 외우고 있다. 무너진 구간까지."),
    ("민재", "M", "한국", 26, "drone", "handy", None, 2, 1, "crop", "부품 상자만 있으면 하룻밤에 정찰 드론을 띄운다."),
    ("해솔", "F", "한국", 21, "fungus", "cheerful", "farmer", 0, 3, "ponytail", "곰팡이와 버섯을 친구라고 부르는 균사 농부."),
    ("가온", "F", "한국", 38, "limb", "diligent", "engineer", 2, 3, "bob", "의체 시술소를 운영했다. 사람 손보다 기계 손을 더 많이 고쳤다."),
    ("하람", "M", "한국", 30, "sniper", "timid", "guard", 0, 3, "swept", "총은 누구보다 잘 쏘지만 사람을 겨눈 적은 없다고 한다."),
    ("새봄", "F", "한국", 25, "data", "diligent", None, 2, 4, "long", "옛 서버실에서 사라진 사람들의 기록을 찾고 있다."),
    ("태오", "M", "한국", 28, "bouncer", "tough", None, 1, 3, "crop", "동네 패거리의 싸움 대장이었다. 지금은 싸울 이유를 찾는 중."),
    ("다온", "F", "한국", 23, "hydro", "handy", None, 2, 1, "ponytail", "깨진 수조를 이어 붙여 수경 재배대를 만들었다."),
    ("로운", "M", "한국", 34, "scrap", "glutton", "merchant", 0, 3, "short", "고철을 팔아 끼니를 해결하던 상인. 흥정에는 지지 않는다."),
    ("은솔", "F", "한국", 30, "pilot", "sharpshooter", "guard", 2, 3, "bob", "치안 드론을 몰던 전직 경찰. 드론은 다 떨어졌지만 눈은 여전하다."),
    ("시우", "M", "한국", 19, "signal", "timid", None, 2, 3, "swept", "겁은 많지만 잠긴 전자 자물쇠는 무엇이든 연다."),
    ("보람", "F", "한국", 45, "cook", "cheerful", "farmer", 0, 2, "bob", "피난소 식당을 십 년 꾸렸다. 누구든 배고프면 그녀를 찾는다."),
    ("건우", "M", "한국", 37, "grid", "diligent", "engineer", 1, 3, "crop", "도시 절반의 전선을 깔았다고 자랑한다. 절반은 사실이다."),
    ("여름", "F", "한국", 26, "guide", "tough", None, 1, 3, "ponytail", "폐허 관광을 안내하던 가이드. 이제는 진짜 위험한 곳만 안내한다."),
    ("한결", "M", "한국", 42, "bodyguard", "tough", "guard", 2, 2, "short", "말수가 적다. 대신 문 앞을 떠나지 않는다."),
    ("다솜", "F", "한국", 32, "limb", "handy", None, 2, 5, "long", "자기 왼팔을 직접 고쳐 달았다."),
    ("우진", "M", "한국", 29, "data", "cheerful", None, 0, 1, "swept", "옛 게임 서버를 되살려 아이들에게 틀어 준다."),
    ("소이", "F", "한국", 20, "drone", "diligent", None, 2, 3, "bob", "드론마다 이름을 붙여 준다. 지금까지 열한 대."),
    ("강산", "M", "한국", 50, "fungus", "tough", "farmer", 1, 2, "short", "지하 주차장을 버섯 농장으로 바꾼 사람."),
    ("아라", "F", "한국", 28, "sniper", "sharpshooter", None, 2, 3, "ponytail", "옥상에서 옥상으로 옮겨 다니며 동네를 지켜 왔다."),
    ("누리", "M", "한국", 24, "scrap", "diligent", None, 0, 3, "crop", "남들이 버린 것에서 쓸 것을 귀신같이 찾는다."),
    ("예린", "F", "한국", 36, "solder", "timid", "engineer", 2, 4, "long", "사람 앞에선 말을 더듬지만 회로 앞에선 막힘이 없다."),
    ("준호", "M", "한국", 33, "scrap", "glutton", "gang", 1, 3, "short", "옛 골목 패거리 출신. 세 끼를 다섯 번에 나눠 먹고, 시비는 주먹 한 번으로 끝냈다."),
    # 일본 7
    ("하루카", "F", "일본", 27, "drone", "diligent", "engineer", 2, 3, "bob", "배달 드론을 만들던 기술자. 마지막 배달을 끝내지 못했다."),
    ("렌", "M", "일본", 30, "signal", "handy", None, 2, 3, "swept", "옛 통신사 지하 회선을 손바닥 보듯 안다."),
    ("유키", "F", "일본", 35, "cook", "cheerful", "farmer", 2, 3, "long", "합성 단백질로 초밥 비슷한 것을 만든다. 비슷하다는 데 의미가 있다."),
    ("다이스케", "M", "일본", 44, "grid", "tough", "engineer", 0, 2, "crop", "해저 케이블을 깔던 잠수 기술자."),
    ("미오", "F", "일본", 23, "sniper", "sharpshooter", "guard", 2, 3, "ponytail", "사격 대회 우승자. 대회가 사라지고 실전만 남았다."),
    ("소타", "M", "일본", 26, "data", "timid", None, 2, 1, "short", "버려진 데이터 센터에서 혼자 2년을 살았다."),
    ("아야메", "F", "일본", 31, "limb", "diligent", None, 2, 5, "bob", "의체 디자이너였다. 지금은 쓸 수 있는 손이면 뭐든 만든다."),
    # 중국 7
    ("메이링", "F", "중국", 29, "hydro", "diligent", "farmer", 2, 3, "long", "수직 농장에서 일했다. 높은 곳이 편하다."),
    ("하오", "M", "중국", 33, "scrap", "glutton", "merchant", 0, 3, "crop", "고철 시장의 큰손이었다. 지금도 가격표를 머릿속에 들고 다닌다."),
    ("샤오위", "F", "중국", 22, "signal", "cheerful", None, 2, 3, "ponytail", "도시 전광판을 해킹해 고양이 영상을 튼 적이 있다."),
    ("웨이", "M", "중국", 38, "bodyguard", "tough", "guard", 2, 3, "short", "무역 회사 경호 팀장. 팀은 흩어졌고 그 혼자 남았다."),
    ("린", "F", "중국", 41, "fungus", "tough", "farmer", 0, 2, "bob", "약초와 버섯을 함께 키운다. 둘 다 약이 된다고 믿는다."),
    ("즈하오", "M", "중국", 27, "drone", "handy", "engineer", 2, 1, "swept", "드론 경주 선수 출신. 고치는 것보다 부수는 게 먼저였다."),
    ("춘화", "F", "중국", 52, "cook", "diligent", None, 0, 2, "long", "국숫집을 사십 년 했다. 면발만큼은 무너지지 않았다."),
    # 베트남 3
    ("응우옌 린", "F", "베트남", 26, "guide", "diligent", None, 1, 3, "long", "물에 잠긴 구역을 배로 오가던 길잡이."),
    ("쩐 바오", "M", "베트남", 31, "solder", "handy", "engineer", 1, 3, "crop", "오토바이 부품으로 발전기를 만든다."),
    ("마이", "F", "베트남", 24, "hydro", "cheerful", "farmer", 1, 3, "ponytail", "논 대신 수조에 벼를 심어 보려는 중."),
    # 필리핀 3
    ("마리솔", "F", "필리핀", 34, "limb", "tough", None, 1, 3, "bob", "배 위의 수리공이었다. 파도 위에서도 나사를 떨어뜨리지 않는다."),
    ("파올로", "M", "필리핀", 28, "guide", "cheerful", "gang", 1, 3, "short", "패거리가 흩어진 뒤에도 노래를 부르며 골목을 돈다. 싸움도 상대가 먼저 웃으면 끝난다."),
    ("제니", "F", "필리핀", 22, "data", "diligent", None, 1, 4, "ponytail", "콜센터 시스템을 통째로 외운다. 목소리만 듣고 사람을 찾는다."),
    # 미국 6
    ("레이철", "F", "미국", 32, "pilot", "sharpshooter", "guard", 2, 6, "ponytail", "치안 드론 편대장이었다. 하늘이 조용해지자 땅으로 내려왔다."),
    ("마커스", "M", "미국", 36, "grid", "tough", "engineer", 3, 3, "crop", "정전된 도시에서 가장 먼저 불을 켠 사람."),
    ("데이지", "F", "미국", 25, "scrap", "cheerful", None, 2, 5, "bob", "고철로 만든 장신구를 판다. 다들 하나씩 갖고 있다."),
    ("조던", "M", "미국", 29, "signal", "handy", None, 3, 3, "short", "위성 접시를 주워 와 옥상에 단다. 아직 응답은 없다."),
    ("에밀리", "F", "미국", 40, "hydro", "diligent", "farmer", 2, 1, "long", "식물학 교수였다. 지금은 학생 대신 상추를 가르친다."),
    ("타일러", "M", "미국", 23, "bouncer", "glutton", None, 2, 6, "crop", "옛 구역 갱단의 덩치. 덩치만큼 먹고, 덩치만큼 지킨다."),
    # 멕시코 4
    ("루시아", "F", "멕시코", 30, "cook", "cheerful", "farmer", 1, 3, "long", "어떤 재료로도 소스를 만든다. 매운맛은 기본."),
    ("마테오", "M", "멕시코", 34, "drone", "diligent", "engineer", 1, 3, "swept", "농약 살포 드론을 정찰기로 고쳐 쓴다."),
    ("이사벨", "F", "멕시코", 27, "guide", "tough", None, 1, 1, "ponytail", "사막 국경을 몇 번이나 넘었다. 폐허는 쉬운 편이다."),
    ("디에고", "M", "멕시코", 45, "bodyguard", "sharpshooter", "guard", 1, 2, "short", "시장 경비대장이었다. 소매치기를 이백 명 넘게 잡았다."),
    # 브라질 3
    ("카밀라", "F", "브라질", 24, "signal", "cheerful", None, 1, 3, "long", "해적 라디오 진행자. 듣는 사람이 있든 없든 매일 밤 방송한다."),
    ("하파엘", "M", "브라질", 31, "scrap", "tough", None, 3, 3, "crop", "언덕 마을 지붕을 뛰어다니며 자랐다. 무너진 건물도 겁내지 않는다."),
    ("베아트리스", "F", "브라질", 37, "fungus", "diligent", "farmer", 1, 1, "bob", "열대 균류 연구원. 이 도시의 습기를 반긴다."),
    # 캐나다 2
    ("노아", "M", "캐나다", 28, "solder", "handy", "engineer", 2, 1, "short", "북쪽 송전소에서 혼자 겨울을 났다."),
    ("클로이", "F", "캐나다", 33, "limb", "diligent", None, 2, 6, "bob", "재활 병원 의체 기사. 환자 이름을 다 기억한다."),
    # 프랑스 3
    ("엘로디", "F", "프랑스", 29, "cook", "glutton", None, 2, 1, "long", "제빵사였다. 밀가루가 없어도 빵 이야기는 멈추지 않는다."),
    ("바티스트", "M", "프랑스", 35, "data", "timid", None, 2, 5, "swept", "기록 보관소 사서. 종이책 한 권을 목숨처럼 지닌다."),
    ("마농", "F", "프랑스", 26, "sniper", "sharpshooter", "guard", 2, 3, "ponytail", "산악 구조대 출신. 높은 곳에서 멀리 본다."),
    # 독일 3
    ("루카스", "M", "독일", 39, "grid", "diligent", "engineer", 2, 6, "crop", "발전소 정비 반장. 고장 보고서를 아직도 꼼꼼히 쓴다."),
    ("한나", "F", "독일", 31, "drone", "handy", "engineer", 2, 6, "bob", "자동차 공장 로봇 팔을 프로그래밍했다."),
    ("펠릭스", "M", "독일", 27, "bouncer", "tough", "guard", 2, 1, "short", "클럽 문지기. 들여보낼 사람과 아닌 사람을 한눈에 안다."),
    # 러시아 3
    ("아냐", "F", "러시아", 28, "guide", "tough", None, 2, 6, "long", "얼어붙은 도시를 걸어서 건넜다. 이곳 겨울은 따뜻하다고 한다."),
    ("드미트리", "M", "러시아", 46, "bodyguard", "tough", "guard", 2, 2, "crop", "전직 군인. 체스를 두며 경계를 선다."),
    ("올가", "F", "러시아", 34, "solder", "diligent", None, 2, 5, "bob", "라디오 수리점 주인. 잡음 속에서 목소리를 골라낸다."),
    # 영국 2
    ("올리버", "M", "영국", 30, "signal", "cheerful", None, 2, 1, "swept", "지하 통신망의 유령이라고 불렸다."),
    ("에이미", "F", "영국", 42, "hydro", "diligent", "farmer", 2, 5, "long", "정원사였다. 콘크리트 틈에도 꽃을 심는다."),
    # 이탈리아 2
    ("줄리아", "F", "이탈리아", 27, "limb", "handy", None, 2, 3, "long", "시계 장인의 딸. 의체 관절을 시계처럼 맞춘다."),
    ("마르코", "M", "이탈리아", 33, "scrap", "cheerful", "merchant", 0, 3, "short", "물에 잠긴 골목에서 고물을 건져 팔았다."),
    # 폴란드 2
    ("카롤리나", "F", "폴란드", 25, "data", "diligent", None, 2, 6, "ponytail", "암호학 대학원생. 풀지 못한 암호 하나를 계속 붙들고 있다."),
    ("토마시", "M", "폴란드", 38, "fungus", "tough", "farmer", 2, 1, "crop", "숲에서 버섯을 따던 사람. 독버섯을 냄새로 안다."),
    # 인도 3
    ("프리야", "F", "인도", 30, "solder", "diligent", "engineer", 1, 3, "long", "회로 공장 출신. 납땜 연기 속에서 자랐다."),
    ("아르준", "M", "인도", 34, "hydro", "handy", "farmer", 1, 3, "short", "물 한 방울로 작물을 키우는 법을 안다."),
    ("아난야", "F", "인도", 23, "signal", "cheerful", None, 1, 3, "ponytail", "다섯 개 언어로 수다를 떤다. 회선도 다섯 가지 방식으로 연다."),
    # 나이지리아 2
    ("치네두", "M", "나이지리아", 32, "drone", "diligent", "engineer", 3, 3, "crop", "전자 시장에서 못 고치는 게 없었다."),
    ("아다에제", "F", "나이지리아", 28, "bodyguard", "tough", "guard", 3, 3, "bob", "격투 교관이었다. 제자들이 그녀를 '벽'이라 불렀다."),
    # 이집트 2
    ("야스민", "F", "이집트", 36, "guide", "diligent", None, 1, 3, "long", "고고학자였다. 무너진 도시도 결국 유적이라고 말한다."),
    ("오마르", "M", "이집트", 41, "cook", "cheerful", "merchant", 1, 2, "short", "향신료 상인. 냄새만으로 사람을 모은다."),
    # 이란·튀르키예·케냐
    ("다리우스", "M", "이란", 29, "sniper", "sharpshooter", "guard", 1, 3, "swept", "산악 경비대 출신. 바람을 읽고 쏜다."),
    ("엘리프", "F", "튀르키예", 33, "limb", "handy", "engineer", 0, 1, "long", "의체 공방에서 일했다. 손님에게 차부터 내준다."),
    ("키마니", "M", "케냐", 27, "scrap", "tough", None, 3, 3, "crop", "마라톤 선수였다. 폐허를 누구보다 빨리 가로지른다."),
    # 안드로이드 10 (나이 = 가동 연수)
    ("에코", "F", "안드로이드", 9, "cook", "diligent", None, 2, 2, "bob", "가사 보조 모델. 주인 가족을 기다리다 혼자 남았고, 지금은 공동체 전체를 가족으로 등록했다."),
    ("루멘", "M", "안드로이드", 6, "grid", "handy", None, 2, 3, "short", "지하 송전망 점검 모델. 어둠 속에서 눈이 빛난다."),
    ("카야", "F", "안드로이드", 4, "hydro", "diligent", None, 0, 6, "long", "수직 농장 관리 모델. 식물에게 말을 거는 기능은 원래 없었다."),
    ("볼트", "M", "안드로이드", 11, "bodyguard", "sharpshooter", None, 2, 3, "crop", "경호 모델. 지켜야 할 사람을 잃고 새로 지킬 사람을 찾고 있다."),
    ("미라", "F", "안드로이드", 7, "data", "diligent", None, 2, 5, "long", "도서관 안내 모델. 무너진 책장의 목록을 아직 기억한다."),
    ("노드", "M", "안드로이드", 5, "signal", "handy", None, 1, 2, "swept", "통신 중계 모델. 머릿속에서 늘 잡음이 들린다고 한다."),
    ("시엘", "F", "안드로이드", 3, "limb", "handy", None, 2, 3, "ponytail", "의료 보조 모델. 사람의 상처도, 기계의 상처도 꿰맨다."),
    ("타로스", "M", "안드로이드", 14, "scrap", "timid", None, 3, 2, "crop", "철거 현장 모델. 덩치와 달리 소심하다."),
    ("아이리", "F", "안드로이드", 8, "pilot", "sharpshooter", None, 2, 1, "bob", "치안 드론 관제 모델. 드론 없이도 하늘을 본다."),
    ("오토", "M", "안드로이드", 12, "drone", "diligent", None, 0, 2, "short", "공장 조립 라인 모델. 쉬는 법을 아직 배우는 중이다."),
    # 홍등가 네온 골목에서 일하던 컴패니언 모델(성적인 묘사는 하지 않는다, 겉모습은 분명한 성인)
    ("비올레", "F", "안드로이드", 6, "neon", "cheerful", None, 2, 3, "long", "네온 골목에서 일하던 컴패니언 모델. 옛 손님 얘기를 농담처럼 꺼내고, 누가 정색하면 더 크게 웃는다."),
    ("카시안", "M", "안드로이드", 8, "neon", "diligent", None, 0, 2, "swept", "같은 골목에서 일하던 컴패니언 모델. 사람 기분 맞추는 게 일이었다며, 이제는 공짜로는 안 해 준다고 웃는다."),
]


def seed_of(s: str) -> int:
    return sum(ord(c) for c in s)


def skill_of(rid: str) -> float:
    h = 2166136261
    for c in rid:
        h = ((h ^ ord(c)) * 16777619) & 0xFFFFFFFF
    return round(0.9 + (h % 51) / 100, 1)


def age_word(age: int, android: bool) -> str:
    if android:
        return "adult-looking"
    return "young adult" if age < 26 else "adult" if age < 40 else "middle-aged" if age < 56 else "older"


def prompt(e: dict) -> str:
    android = e["android"]
    seed = seed_of(e["id"])
    accent = ACCENT[(seed * 5 + 3) % len(ACCENT)]
    accessory = ACCESSORY[(seed * 11 + 1) % len(ACCESSORY)]
    # 남자는 그림체 모델이 여리게 그리는 경향이 있어 남성 특징을 분명히 적는다(나이 든 사람은 수염 자국)
    who = ("1girl, solo, adult woman" if e["gender"] == "female"
           else "1boy, solo, male focus, adult man, masculine face, defined jawline" + (", light stubble" if e["age"] >= 40 and not android else ""))
    parts = [who, age_word(e["age"], android)]
    if NATION_LOOK.get(e["nation"]):
        parts.append(NATION_LOOK[e["nation"]])
    if android:
        parts += ["android, synthetic humanoid", "faint panel seams on cheeks and neck", f"glowing {accent} circuit lines along the neck", "mechanical ear unit"]
    parts += [SKIN[e["look"]["skin"]], f'{HAIR[e["look"]["hair"]]}, {STYLE[e["look"]["style"]]}', JOBS[e["job"]][3], f"{accent} {accessory}"]
    if not android:
        parts.append(f"{accent} armband")
    parts += [MOOD[e["trait"]], "upper body portrait, looking at viewer", "simple warm gradient background", "clean anime illustration, soft daylight, high quality"]
    return ", ".join(parts)


NEGATIVE = "lowres, bad anatomy, bad hands, extra fingers, text, watermark, logo, nsfw, cleavage, child, multiple people, olive green, khaki, horror"
# 남자 초상화에 더하는 네거티브
NEGATIVE_MALE = "1girl, female, feminine, breasts, long eyelashes, makeup"


# 갱단 풀(2026-12-07 사용자 결정): 현역 갱단원이라 처음엔 우리 무리에 들어올 수 없다. 시작 인원·방문자·원래 주민·
# 지도자 고르기에 나오지 않고, 나중에 설계할 이벤트(투항·전향 등)로만 '전직 갱단원'이 되어 합류한다. 값 = 소속 갱단 id
GANG_POOL = {"태오": "rust-crows", "타일러": "rust-crows"}
# 전직 갱단원(출신 gang): 조직이 무너져 흩어진 사람. 다른 사람처럼 바로 합류할 수 있다. 값 = 있던 조직
FORMER_GANG = {"준호": "스트리트 갱", "파올로": "스트리트 갱"}


def main():
    assert len(P) == 102, len(P)
    names = [p[0] for p in P]
    assert len(set(names)) == len(names), "이름 중복"
    people = []
    for i, (name, g, nation, age, job, trait, bg, skin, hair, style, story) in enumerate(P, 1):
        gender = "female" if g == "F" else "male"
        assert (style in ("long", "ponytail", "bob")) == (gender == "female"), (name, style)
        assert job in JOBS and trait in MOOD and skin in range(4) and hair in range(7)
        rid = f"r{i:03d}"
        e = {
            "id": rid, "name": name, "gender": gender, "nation": nation, "age": age, "android": nation == "안드로이드",
            "job": job, "role": JOBS[job][1], "trait": trait, "background": bg, "skill": skill_of(rid),
            "look": {"skin": skin, "hair": hair, "style": style}, "story": story,
        }
        if name in FORMER_GANG:
            assert bg == "gang", name
            e["formerGang"] = FORMER_GANG[name]
        if name in GANG_POOL:
            e["pool"] = "gang"
            e["affiliation"] = GANG_POOL[name]
        e["prompt"] = prompt(e)
        people.append(e)
    jobs = {k: {"name": v[0], "role": v[1], "description": v[2]} for k, v in JOBS.items()}
    out = ROOT / "src" / "data" / "roster.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"jobs": jobs, "people": people, "negative": NEGATIVE, "negativeMale": NEGATIVE_MALE}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    write_doc(people, jobs)
    print("wrote", out, len(people))


def write_doc(people, jobs):
    roles = {"farmer": "재배", "engineer": "기술", "scavenger": "수색", "guard": "경비"}
    traits = {"diligent": "부지런함", "handy": "손재주", "tough": "튼튼함", "cheerful": "낙천적", "sharpshooter": "명사수", "glutton": "대식가", "timid": "겁쟁이"}
    bgs = {"guard": "전직 경비대", "engineer": "기술자 집안", "farmer": "농가 출신", "merchant": "떠돌이 상인", "gang": "전직 갱단원", None: "—"}
    from collections import Counter
    nat = Counter(p["nation"] for p in people)
    rc = Counter(roles[p["role"]] for p in people)
    gc = Counter("여" if p["gender"] == "female" else "남" for p in people)
    lines = [
        f"# 등장인물 명부 ({len(people)}명)",
        "",
        "원본은 `scripts/roster.py`. 고치면 `python scripts/roster.py`로 이 문서와 `src/data/roster.json`을 다시 만든다.",
        "공통 네거티브: `" + NEGATIVE + "` · 남자는 여기에 `" + NEGATIVE_MALE + "`를 더한다.",
        "",
        "- 성별: " + " · ".join(f"{k} {v}" for k, v in gc.items()),
        "- 역할: " + " · ".join(f"{k} {v}" for k, v in rc.items()),
        "- 나라: " + " · ".join(f"{k} {v}" for k, v in nat.most_common()),
        "",
        "## 직업",
        "",
        "| 직업 | 역할 | 설명 |",
        "|---|---|---|",
    ]
    lines += [f"| {j['name']} | {roles[j['role']]} | {j['description']} |" for j in jobs.values()]
    lines += ["", "## 명단", "", "| # | 이름 | 성별 | 나라 | 나이 | 직업 | 특성 | 출신 | 숙련 | 사연 |", "|---|---|---|---|---|---|---|---|---|---|"]
    for p in people:
        age = f"가동 {p['age']}년" if p["android"] else str(p["age"])
        lines.append(
            f"| {p['id']} | {p['name']} | {'여' if p['gender'] == 'female' else '남'} | {p['nation']} | {age} | {jobs[p['job']]['name']} | "
            f"{traits[p['trait']]} | {bgs[p['background']]} | {p['skill']} | {('**갱단 풀** · ' if p.get('pool') == 'gang' else '') + p['story']} |"
        )
    lines += ["", "갱단 풀: 현역 갱단원. 시작 인원·방문자·원래 주민·지도자 고르기에 나오지 않고, 이벤트(투항·전향 등, 아직 설계 전)로만 합류한다.", ""]
    lines += ["", "## 초상화 프롬프트", ""]
    for p in people:
        lines += [f"**{p['id']} {p['name']}**", "", "```", p["prompt"], "```", ""]
    (ROOT / "docs" / "ROSTER.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
