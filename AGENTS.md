# ASHEN CITY · 잔해의 도시

- 프로젝트 키: CITY. 도시 봉건 아포칼립스 싱글플레이 브라우저 게임.
- 명령·사건은 `src/engine.ts`, 1시간 원장·배정은 `src/economy.ts`, 시간은 `src/time.ts`, 저장 검증·이관은 `src/save.ts`, 브라우저 I/O는 `src/storage.ts`에 둔다. 초기 데이터는 `src/data.ts`, 건물 프로필은 `src/buildings.ts`, 수치는 `src/config.ts`, 타입은 `src/model.ts`다. React UI와 시뮬레이션을 분리한다.
- 저장은 v2이며 기존 v1 슬롯 이름·원본 백업·마이그레이션을 유지한다. UI 복원은 중복 부재 계산을 막는 `resumeGame`을 사용한다. `docs/STAGE_ONE.md`에 시간·작업·경제 처리 순서와 한계를 기록했다.
- `npm test`는 핵심 시뮬레이션과 운영 서버 검사, `npm run build`는 타입 검사와 Vite 빌드다. 변경 동작에 필요한 최소 검사만 수행하며 관련 변경 없이 통과한 검사를 반복하지 않는다.
- 화면 검증은 기본적으로 사용자에게 맡긴다. 전체 화면·전체 사이트 캡처/회귀 검사는 금지한다.
- 운영은 `ecosystem.config.js`의 PM2 앱 `city`, 루프백 `127.0.0.1:8402`, 공개 주소 `https://city.lomebrote.com`이다. Node 정적 서버 `server.mjs`가 `dist/`만 제공한다. `/api/health`는 빌드 진입점과 번들 존재를 확인한다.
- 배포 시 `npm ci` → `npm run build` → PM2 앱 재시작 순서를 지킨다. DNS·공용 Cloudflare 터널 변경은 dev의 서비스 연결 기능을 사용한다.
- 새 외부 서비스·서버 DB·게임 시스템을 임의로 확장하지 않는다. 계정은 nightshift 회원 DB 공유(사용자 결정, `server.mjs`가 로그인 확인만 중계), 저장은 계정별 서버 JSON 파일(`data/saves/`)과 JSON 내보내기다. 시작 화면·새 게임 마법사는 `src/start/`, 맵·특성·출신은 `src/origins.ts`.
- `.env`와 키·자격 증명을 커밋하거나 로그에 출력하지 않는다. 원본 기획은 `PROJECT_SPEC.md`, 플레이 안내와 현재 한계는 `README.md`에 보관한다.

- v3 공간 화면은 `src/game/`에 둔다. `GameShell`은 기존 App의 상태/시간/저장을 공유하고 `presentation/GamePresentation.ts`만 읽기 전용 투영을 계산한다. v3.2의 도시는 상시 마운트하며 오버레이에서는 입력 차단·frameloop=never로 유지하고 앱 종료 시 정리한다. Pixi 내부는 오버레이 종료 시 GPU/리스너/루프를 정리한다. 주민의 임시 위치 캐시는 표시 계층에만 두고 저장 버전 2에는 추가하지 않는다. 최신 검증 범위와 성능은 `docs/V3_2_DEVELOPMENT.md`에 기록한다.
- 묻거나 알리는 창(확인·경고·결정)은 모두 `src/MessageDialog.tsx`를 쓴다: 가운데 위 아이콘, 아래 취소·확인 반반, 위험한 일은 붉은색. 브라우저 alert·confirm·prompt와 새 창 디자인 금지. 규칙과 기준 시안은 `docs/design/MESSAGE_DIALOG.md`.
- 시각 작업(도시·건물·실내·주민·UI·조명·생성 이미지)은 시작 전에 `docs/ART_BIBLE.md`를 읽고 따른다. [확정] 항목은 사용자 승인 없이 바꾸지 않고, [실험] 값은 결과를 보고 고쳐도 된다. 구현과 다른 점은 문서의 "현재 구현과의 차이"에 적는다.
- 주민 이름 옆 직책 뱃지(지도자, 앞으로 책사·행동대장 등)는 `src/titles.ts`의 `TITLES`에만 정의한다. 이름을 그리는 화면은 `PersonName`(뱃지)·`nameWithTitles`(글자만 되는 곳)를 쓰고, 직책별 조건문을 화면에 직접 쓰지 않는다.
