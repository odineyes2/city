# ASHEN CITY · 아트 바이블

Ashen City의 모든 시각 작업(3D 도시, 2D 실내, 주민, UI, 조명, 생성 이미지)이 따르는 단일 기준 문서다.
각 항목은 **[확정]** 또는 **[실험]** 으로 표시한다.
- **[확정]**: 사용자가 정한 방향. 에이전트는 임의로 바꾸지 않는다. 바꿔야 할 이유가 생기면 이유와 기대 효과를 사용자에게 제안한다.
- **[실험]**: 확정된 방향을 구현하는 현재 최선의 방법(색 값, 기법, 프롬프트). 실제 렌더링과 생성 결과를 보고 고쳐도 되며, 고친 이유를 커밋 메시지에 남긴다.

바이블과 실제 구현이 다르면 숨기거나 문서를 고쳐서 정당화하지 않는다. 차이는 "6. 현재 구현과의 차이"에 적는다.

---

## 1. 톤 [확정 · 2026-12-04]

**"멸망한 세계가 아니라, 그 위에 다시 세운 문명."**

목표 인상은 **카우보이 비밥**과 **사이버펑크: 엣지러너**다. 따라 할 대상은 작품의 그림체가 아니라 **보는 사람이 받는 인상**이다. 캐릭터·건물·로고·UI를 베끼지 않는다.

| 가져올 인상 | 비밥 | 엣지러너 |
|---|---|---|
| 빛 | 늦은 오후의 따뜻한 햇빛, 긴 그림자, 호박색 실내등 | 색이 있는 밤: 남보라 하늘에 시안·마젠타·노랑 불빛 |
| 색 | 바랜 크림·테라코타·청록 위에 절제된 강조색 | 평평하고 선명한 색 면, 따뜻함과 차가움의 강한 대비 |
| 형태 | 생활감 있는 공간, 빈 여백, 영화 같은 구도 | 또렷한 실루엣, 그래픽한 간판, 속도감과 에너지 |
| 정서 | 쓸쓸하지만 따뜻하다, 일상의 낭만 | 위험하지만 아름답다, 살아 있는 도시 |

정리하면 **낮은 비밥, 밤은 엣지러너.** 낮에는 따뜻하고 차분한 생활의 도시, 밤에는 색과 빛으로 살아나는 도시다.

**벗어날 것** (기존 "산업적이고 약간 어두운" 방향은 폐기):
- 올리브·카키·갈색 회색으로 화면 전체가 덮이는 것
- 검정에 가까운 그림자, 진흙 같은 어둠
- 녹·오염·쓰레기를 분위기로 쓰는 것
- 추하거나 불쾌한 인상, 공포·군사 벙커 느낌

**하지 않을 것** (인상만 가져온다는 뜻):
- 수채화 질감, 필름 그레인, 색수차, 글리치, 화면 노이즈
- 과한 블룸, 화면을 뒤덮는 네온

## 2. 디자인 원칙 [확정]

1. **어둠에도 색이 있다.** 그림자와 밤은 검정·회갈색이 아니라 남색·보라·청록이다.
2. **바탕은 차분하게, 강조는 확실하게.** 넓은 면은 채도를 낮춘 따뜻한 색 또는 차가운 색으로 칠하고, 선명한 강조색은 한 건물(한 장면)에 하나만 쓴다.
3. **황폐함보다 재건.** 손상은 이야기로 남기되, 화면이 받는 인상은 수리·보강·확장이다.
4. **복구하면 색이 돌아온다.** 방치된 건물은 햇볕에 바랜 파스텔과 콘크리트다(지저분하지 않게). 복구된 건물은 차양, 간판, 화분, 불 켜진 창으로 색이 생긴다. 이 대비가 플레이어가 느끼는 성취다.
5. **하늘이 분위기를 만든다.** 시간대마다 하늘·안개·빛 색을 분명하게 다르게 한다. 특히 노을과 밤은 이 게임의 얼굴이다.
6. **디테일보다 실루엣.** 멀리서 형태와 용도가 읽혀야 한다. 자글자글한 표면과 그리블(기계 장식)은 쓰지 않는다.
7. **살아 있는 도시.** 불빛, 움직이는 설비, 주민 활동은 실제 시뮬레이션 상태를 반영한다(장식으로만 깜빡이지 않는다).
8. **에셋 하나보다 전체 조화.** 새 에셋은 옆의 기존 에셋과 같은 색 체계·밀도로 만든다.
9. **웹게임 성능 안에서.** 효과를 넣어 프레임이 떨어지면 효과를 뺀다.

## 3. 색 [실험]

### 3.1 팔레트
| 역할 | 이름 | HEX | 쓰는 곳 |
|---|---|---|---|
| 바탕·밝은 면 | Sunlit Plaster | `#E8D4B2` | 햇빛 받는 벽, 밝은 콘크리트 |
| 바탕·건축 | Warm Stone | `#C4A47E` | 주 건물 외벽 |
| 바탕·바랜 면 | Faded Pastel | `#B9C3C4` | 방치된 건물(바랜 하늘빛 회색) |
| 생활 강조 | Terracotta | `#C8643C` | 차양, 지붕, 복구된 시설 |
| 설비 | Patina Teal | `#3E8A87` | 금속 설비, 배관, 셔터 |
| 식생 | Leaf Green | `#7FA65A` | 옥상 정원, 수경재배, 가로수 |
| 그림자 | Shadow Indigo | `#3B4170` | 그림자·어두운 면 (검정 대신) |
| 하늘(낮) | Clear Sky | `#8EC3E0` | 낮 하늘·먼 대기 |
| 창문 불빛 | Window Amber | `#FFB65C` | 전력이 들어온 창, 실내등 |
| 강조 1 | Signal Yellow | `#F2D23C` | 간판, 경고, UI 주요 버튼 |
| 강조 2 | Neon Magenta | `#E2477E` | 밤 간판, 유흥·시장 |
| 강조 3 | Electric Cyan | `#3FD0E0` | 밤 간판, 기술·연구 시설 |

### 3.2 규칙
- 넓은 면에 올리브·카키 회색(`#666d59`, `#575f52`, `#8a8670` 계열)과 회갈색을 쓰지 않는다. 중립색이 필요하면 따뜻한 크림이나 푸른 회색 쪽으로 기울인다.
- 순수한 검정(`#000`)은 윤곽선·실루엣 연출 외에 쓰지 않는다.
- 강조색(노랑·마젠타·시안)은 화면 면적의 약 5% 이하. 밤에도 네온은 복구된 건물의 간판·창에만 쓴다.
- 팔레트 값을 코드 여러 곳에 흩어 쓰지 않는다. 색을 바꾸는 작업을 할 때는 한 곳(팔레트 모듈 또는 CSS 변수)으로 모으면서 진행한다.

## 4. 조명과 시간대 [방향은 확정, 값은 실험]

| 시간대 | 하늘·대기 | 햇빛 | 인상 |
|---|---|---|---|
| 새벽 | 연보라 → 복숭아색 | 약하고 분홍빛 | 조용한 시작 |
| 낮 | 맑은 하늘색, 옅은 푸른 대기 | 따뜻한 흰빛, 그림자는 남색 | 선명한 실루엣, 활발한 거리 |
| 노을 | 주황 → 장밋빛 → 보라 그라데이션 | 진한 주황, 긴 그림자 | 이 게임의 대표 장면. 가장 영화적으로 |
| 밤 | 깊은 남보라(`#1E2550` 전후), 보라 안개 | 없음, 달빛은 푸른 보조광 | 따뜻한 창문 + 복구된 건물의 색 간판. 건물 실루엣이 하늘과 구분될 만큼만 어둡게 |

- 밤이 "안 보일 만큼" 어두우면 실패다. 어둡게 하는 대신 색을 차갑게 한다.
- **처음 불이 켜지는 순간**(전력이 들어온 건물)은 중요한 성취 연출이다. 창문 불빛은 `powerSupply`와 실제 가동 상태를 따른다.
- 날씨(비·먼지)는 대기 색을 바꾸되 화면을 진흙색으로 만들지 않는다. 비는 푸르고 반짝이게, 먼지는 따뜻한 모래색으로.

## 5. 대상별 기준

### 5.1 도시와 건물 (3D) [확정]
- 구시대 건물 위에 새 문명의 시설이 덧붙은 모습: 외벽 증축 주거, 옥상 정원·태양광·물탱크, 건물 사이 보행로, 외부 승강기, 천막 시장, 정비소.
- 용도가 외관에서 읽혀야 한다. 같은 모듈을 쓰더라도 색·차양·간판으로 개체마다 변형한다.
- 방치 → 복구 → 번영 단계가 외관에서 구분돼야 한다(원칙 4).
- 기법 [실험]: 현재는 `meshStandardMaterial` + 부드러운 그림자. 평평한 색 면을 살리는 툰 셰이딩·외곽선은 성능과 함께 시험한 뒤 결정한다.

### 5.2 실내 단면 (2D) [확정]
- 측면 단면도 형식을 유지한다. 관리 화면이 아니라 사람이 사는 공간이다.
- 기본 조명은 따뜻한 호박색. 시설마다 성격색 하나: 수경재배 = 초록 생장등, 발전실 = 시안 계기광, 진료소 = 하얀 청록, 생활실·술집 = 호박색.
- 주민 활동(근무·식사·휴식·수면)은 실제 배정 상태를 따른다. 전력이 없으면 어둡게, 작업이 멈추면 설비 움직임도 멈춘다.

**배경 이미지 규격** [실험, 현재 구현 기준]
- 파일: `src/game/building/art/*.webp`, 연결은 `DistrictRoomArt.ts`.
- 크기: 가로 960px, 세로 약 260~320px(약 3:1). 한 장 40~60KB 안팎. 실내에 들어갈 때만 불러온다.
- 그림이 없거나 못 불러오면 기존 도형으로 그린다(이 대체 경로를 지우지 않는다).
- 바닥선과 주민이 서는 높이를 비워 둔다. 그림이 주민을 가리지 않게 한다.

### 5.3 주민과 인물 [확정]
- 실루엣으로 역할을 구분한다(작업복·장비·모자). 몸집이 작아도 역할 색이 읽혀야 한다.
- 계층 차이는 옷의 색과 정돈 정도로: 평민은 바랜 작업복에 강조색 소품 하나, 귀족은 짙은 남색·버건디에 가문 문장색.
- 지저분함·상처로 가난을 표현하지 않는다.

### 5.4 기술과 설비 [확정]
- 아날로그 계기판, 둥근 모서리의 복고 기계, 구시대 첨단 장비를 고쳐 쓰는 느낌.
- 금속은 녹슨 갈색이 아니라 청록 녹청·도장된 색. 녹은 모서리의 작은 강조로만.

### 5.5 UI [방향 확정, 값은 실험]
- 관리자 대시보드처럼 보이지 않게 한다. 복고 미래 계기판과 영화 자막 같은 절제된 그래픽.
- 패널 바탕은 녹흑색이 아니라 깊은 남색 계열, 강조는 Signal Yellow와 Window Amber.
- 도시 풍경을 과하게 가리지 않는다. 확인·결정 창은 `src/MessageDialog.tsx` 규칙을 따른다(`docs/design/MESSAGE_DIALOG.md`).
- 글꼴은 현재 Noto Sans KR(본문)과 Barlow Condensed(숫자·제목)를 유지한다.

### 5.6 시각적 성장 [확정, 게임 시스템은 바꾸지 않음]
| 단계 | 화면 | 감정 |
|---|---|---|
| 생존 거점 | 복구된 건물 하나, 첫 불빛, 바랜 도시 | 희망 |
| 남작령 | 여러 건물에 색이 돌아옴, 시장 천막, 거리의 주민 | 공동체 |
| 백작령 | 광장·보행로·가문 깃발, 밤 간판이 늘어남 | 번영 |
| 공작령 | 고유 건축 양식, 큰 연구·행정 시설 | 부흥 |
| (선택) 왕국 | 기념비 건축, 수도의 밤 풍경 | 새 시대 |

왕국은 플레이어가 고를 수 있는 길 중 하나일 뿐 필수가 아니다(`PROJECT_SPEC.md`). 현재 구현된 작위는 남작까지다.

### 5.7 전투·던전 화면 [확정 · 2026-12-08]
도시는 위 톤(밝게)을 지키고, **전투와 던전 탐색만 어둡고 진지하게** 간다(사용자 결정). 도시가 숨 돌리는 거점이라면 도시 밖 싸움은 위험한 곳 — 그 대비로 긴장감을 만든다. 엣지러너 밤 장면의 연장선이고, 1절의 "올리브·카키 회색·검은 그림자 금지"는 전투 화면에는 적용하지 않는다.
- **배치**: PC 전용 4:4 대열(자리 1~4, 1이 맨 앞), 우리 편은 가운데에서 왼쪽, 상대는 오른쪽. 휴대폰은 주사위 판정. 다키스트 던전에서는 대열 구조·3/4 각도·자세 연출만 가져오고 잉크 판화 그림체는 따라 하지 않는다.
- **인물**: 5.5등신, 몸은 오른쪽을 향하되 관객 쪽으로 30~40도 튼 3/4 각도, 직업이 드러나는 사람마다 다른 자세, 굳은 표정, 낡고 때 묻은 옷. 상대 편은 같은 그림을 좌우로 뒤집는다. 서 있을 때도 숨 쉬는 대기 동작이 돈다.
- **배경**: 어둡게 누른 넓은 장소(낮은 흐린 해 질 녘, 밤은 램프 하나와 옅은 청록·자홍 네온), 가장자리 비네팅. 인물은 장소 빛 색의 테두리빛으로만 윤곽을 살린다.
- **효과**: 짧고 날카롭게 — 베기 호, 총알 궤적, 붉은 번쩍임, 피 튀김, 묵직한 흔들림. 통통 튀는 만화 숫자는 쓰지 않는다. 치명타는 위아래 검은 띠 + 확대 + 나머지 어둡게.
- **UI**: 어두운 금속, 금색(#c9a45c) 테두리, 피해·위험은 붉은색(#c2263b), 회복은 초록(#6fd3a0). 기술 아이콘 아래 마름모 점으로 쓸 수 있는 자리(금색)·닿는 자리(붉은색).

## 6. 현재 구현과의 차이

**2026-12-04 1차 색 전환 완료**: 낮 하늘·안개를 푸른 대기로, 땅을 따뜻한 돌색으로, 밤·노을 안개를 보라 쪽으로(`CitySky.tsx`). 외곽 폐허를 바랜 파스텔로(`CityOutskirts.tsx`, `CityTerrain.tsx`). 건물 몸체·장식 색 묶음을 Warm Stone·파스텔 + 테라코타·청록·노랑 강조로 바꾸고, 운영 중이 아닌 건물은 바랜 색으로 표시(`CityBuilding.tsx`, `DistrictBuildingArt.tsx`의 `fade`). 첫 쉘터·랜드마크 등 나머지 3D의 올리브 회색은 밝은 면은 따뜻하게, 어두운 면은 남색으로 일괄 이동. UI의 녹흑·녹회색을 남색 계열로, 강조색을 `#f0c862`로.

**2026-12-04 2차**: 밤 간판(`CityNeonSign.tsx`: 운영 중이고 전력이 들어온 우리 건물에 가로 네온 띠와 세로 돌출 간판, 용도별 시안·마젠타·노랑, 낮엔 칠한 간판), 첫 점등 연출(전력이 처음 들어오면 형광등처럼 깜빡이다 켜지고 앞에 빛이 번짐), 실내 배경 10장을 새 방향으로 다시 생성(Wai, 7절), 실내 2D 도형 색의 올리브 회색을 남색·따뜻한 쪽으로 이동(`RoomRenderer.ts`, `FloorRenderer.ts`).

**서린의 첫 안내 (하단 대사창)**: 지도를 가리지 않는 비주얼 노벨식 하단 대사창. 서린 상반신이 창 위로 솟고, 단계마다 설명하는 화면 요소(구역 건물·자원 줄·외교)에 노란 테두리를 두른다. 첫 단계는 지도를 직접 움직이면 넘어간다. 초상화는 `SeorinPortrait`가 숨쉬기(CSS)와 눈 깜빡임(프레임 바꿔 끼우기, 섞기 금지)을 맡고, 그림은 `public/mascot/seorin-guide.webp`(남색 필드 재킷·높은 깃·주황 완장·헤드셋, 밝은 미소, 배경 투명)과 눈만 고친 `-half`·`-closed`. 만든 방법: charchat 서린 LoRA(animagine, 0.7)로 생성 → nightshift 지시형 편집(얼굴 안)으로 눈 프레임 → BiRefNet 마스크 하나를 세 장에 똑같이 적용. 다음 단계는 말할 때 입 프레임, 상황별 표정. 상황 안내와 이주민 선택은 기존 UI를 유지한다.

| 영역 | 남은 차이 | 위치 |
|---|---|---|
| 실내 배경 색 쏠림 | 방마다 청록 한 톤이나 노란 한 톤으로 쏠린 그림이 있음(발전실·출입구는 노랑, 경비실·수경은 청록). 다음 생성에서 고르게 | `src/game/building/art/` |
| 발전실 그림 | 발전기가 뚜렷하지 않음(배관 기계 + 연료통). 다시 뽑을 후보 1순위 | `district-generator.webp` |
| 주민 색 | 주민 옷·소품 색은 손대지 않음 | `RefugeResidentArt.ts`, `residentLook.ts` |
| 색 한곳 모으기 | 색이 아직 파일마다 흩어져 있음(값만 바꿈) | 3.2 규칙 |
| 기법 | 툰 셰이딩·외곽선 미시험 | 5.1 |

## 7. 이미지 생성 [실험]

생성 도구는 nightshift(ComfyUI)다. 아래 프롬프트는 출발점이며, 실제 결과를 보고 고친다. 프롬프트에 특정 작품·작가 이름을 넣지 않는다. 네거티브 프롬프트는 지원하는 모델에서만 쓰고, 모델마다 효과가 다르다.

**공통 스타일**
```
stylized anime-inspired science fiction, a hopeful new civilization rebuilt on the ruins of an old city,
lived-in retro-futurism, warm late-afternoon sunlight, long soft shadows, shadows tinted indigo and violet,
clean flat color shapes, bold readable silhouettes, controlled detail,
sun-bleached cream and terracotta buildings, patina teal machinery, rooftop gardens, fabric awnings,
small accents of signal yellow, cinematic composition, calm, melancholic yet warm, sense of wonder
```

**밤 변형** (공통 스타일 뒤에 덧붙임)
```
night, deep blue-violet sky, purple haze, warm amber windows,
a few vivid cyan and magenta signs on restored buildings, buildings clearly readable against the sky
```

**도시 전경**
```
isometric view of the rebuilt district, layered repurposed concrete towers with added homes on the facades,
pedestrian bridges between buildings, external elevators, market stalls, water tanks, solar panels,
noble house banners, residents in the streets, stylized 3D game environment
```

**실내 단면** (가로 약 3:1, 바닥 쪽 비워 둠)
```
side-view cross-section of a single room in a reconstructed shelter, wide 3:1 panorama,
clear floor line with empty walkable space along the bottom, warm amber interior light,
repurposed old-world architecture, cozy and functional, no people, stylized 2D game background
```
**실내 생성에서 배운 것 (2026-12-04, Wai Illustrious SDXL, 1536×512, cfg 6, 28스텝, dpmpp_2m karras → 960×320 WebP q80)**
- 실제로 잘 된 구성: `no humans, scenery, indoors, cutaway view of a single room, side view, diorama, flat back wall facing the viewer, floor visible along the bottom, underground shelter, cluttered, lived-in, cozy, warm lamp light, 1990s retro sci-fi anime background, cel animation background art, painterly, warm amber light with soft indigo shadows` + 방 설명을 앞에.
- `subway station`은 깨끗한 현대식 역 복도를 부른다. 쓰지 않는다. 네거티브에 `hallway, corridor, one-point perspective, vanishing point, train station, modern, sterile, white tiles, glossy floor`.
- **`cross-section` 태그는 이 모델에서 노출 해부도 삽화를 끼워 넣는다. 절대 쓰지 않는다.** 네거티브에 `nsfw, nude, explicit, anatomy, x-ray, cross-section, inset`, 퀄리티에 `safe`.
- `teal ... accents`를 넣으면 방 전체가 청록 한 톤이 되고, `cream`은 노랑이 된다. 벽색은 한 단어로 강하게 쓰지 말고 방마다 다르게.
- `generator`만 쓰면 스피커나 바퀴 달린 차가 나온다. 기계 모양을 구체적으로 쓰고 네거티브에 `speakers, vehicle, wheels`.

방마다 덧붙일 것: 수경재배 `green grow lights, hydroponic racks, flowing water` / 발전실 `turbine, pipes, cyan gauge lights` / 정비소 `workbench, tools, analog gauges` / 생활실 `beds, personal belongings, lamps` / 진료소 `clean white-teal light, cots, cabinets`.

**네거티브**
```
film grain, watercolor, noise, chromatic aberration, horror, gore, oppressive darkness, crushed blacks,
muddy olive and brown palette, desaturated wasteland, garbage, heavy rust, grime, rotting surfaces,
excessive greebles, cluttered composition, oversaturated neon everywhere, heavy bloom, military bunker,
photorealistic texture, text, watermark, logo
```

## 8. 참조 이미지

- 사용자가 승인한 이미지만 `docs/art/`에 둔다(폴더는 첫 승인 이미지가 생길 때 만든다). 후보와 고해상도 원본은 홈서버(nightshift)에만 둔다.
- 에이전트가 만든 이미지를 스스로 기준으로 등록하지 않는다.
- 등록할 때 아래 표에 한 줄씩 추가한다. 폐기된 이미지는 지우지 않고 상태를 "폐기"로 바꾼다.

| 파일 | 분류 | 채택 이유 / 반영할 점 | 모델·프롬프트 요약 | 상태 | 등록일 |
|---|---|---|---|---|---|
| (아직 없음) | | | | | |
