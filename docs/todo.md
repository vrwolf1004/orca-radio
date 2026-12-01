# 개선 할 일

우선순위는 **사용자 체감 → 안정성 → 배포 품질** 순입니다. 근거 파일을 함께 적었습니다.

## 1. 재생 확인 (최우선)

- [ ] 패널에서 재생 버튼으로 소리가 나는지 사람이 확인하고, 결과를 `docs/stations.md`에 기록
- [ ] 채널 목록의 방송 28개 중 재생되는 것과 안 되는 것 구분 (`src/stations.ts`)
- [ ] 막힌 방송 제외 또는 대체 (SomaFM 은 이 PC 에서 403)

## 2. 볼륨과 상태 정확성

- [x] 재생을 시작할 때 현재 볼륨을 함께 보낸다. 지금은 슬라이더를 움직여야 적용되고, mpv 는 기본 100%로 시작한다 (`src/panel.ts`, `src/worker.ts`)
- [x] 워커가 mpv 에 실제로 적용됐는지 `get_property volume` 으로 확인하고 슬라이더와 맞춘다 (`src/worker.ts`)
- [x] 패널 상태 문구와 mpv 실제 상태가 어긋나는 경우 (재생 실패, 스트림 끊김) 원인을 표시 (에러 메시지 추가)

## 3. 안정성

- [x] 워커가 비정상 종료하면 mpv 가 남는다. 시작할 때 이전 `orca-radio` mpv 를 정리하는 단계 추가 (`src/worker.ts`)
- [x] 같은 IPC 파이프 이름의 중복 실행 방지 확인 (이미 실행 중이면 오류 반환)
- [ ] 재생 실패 시 다음 방송으로 자동 넘어갈지 정하기 (지금은 멈춤)

## 4. 설정과 기억

- [ ] 마지막 방송과 볼륨을 저장 (Orca storage 권한 검토, 권한이 늘면 재승인 필요)
- [ ] 방송 목록을 사용자가 편집할 수 있게 설정 파일 또는 설정 패널 검토 (`src/stations.ts` 는 지금 코드 상수)
- [ ] 주파수 값 (89.1~108.0, 0.7 간격 임의 배치)을 방송마다 바꿀 수 있게 할지 결정

## 5. 조작과 접근성

- [x] 키보드 조작 추가 (← → 이전·다음 방송, Space 재생·정지, ↑↓ 볼륨)
- [x] 둥근 버튼(T, CH)에 텍스트 대체 설명 추가 (aria-label 추가, 다국어 지원)
- [x] 상태 문구에 `aria-live` 를 붙여 화면 낭독기에 알림 (aria-atomic="true" 추가)
- [x] 채널 목록 항목에 현재 방송 표시를 글자로도 (aria-current="page" 추가)

## 6. 디자인 (chef 담당)

- [ ] 테마 B, C 에서 둥근 버튼 색과 질감 확인 (`panel/themes/`)
- [ ] 주파수 눈금 숫자가 바늘과 겹치는 부분 정리 (`panel/index.html`)
- [ ] 패널 높이가 Orca 사이드바보다 길 때 스크롤 확인
- [ ] `docs/design.md` 의 오래된 "남은 디자인 과제"를 지금 상태에 맞게 정리

## 7. 배포 품질

- [ ] 스토어 이미지를 실제 캡처로 교체 (지금은 합성 이미지). 권장 크기 cover 1600×1000, 스크린샷 2560×1600
- [ ] 목록 설명(`description`)을 영문과 한글로 (목록 페이지는 한 줄 설명만 보여 줌)
- [ ] 태그 `v0.6.4` 이후 README 와 캡처 변경분을 새 태그로 반영
- [ ] 상태 페이지에 새 버전이 나타나는지 확인 (인덱서 주기 최대 1시간)

## 8. 문서 정리

- [x] `docs/stations.md` 의 방송국 개수를 28개로 갱신 (지금은 2~3개 기준)
- [x] `docs/architecture.md` 의 `#channels` 설명을 `#channel-toggle`, `#channel-window` 구조에 맞춰 수정
- [x] `docs/development.md` 의 플러그인 키 표기(`vrwolf1004.radio-for-orca` 또는 `local.radio-for-orca`)를 확인하고 통일

## 9. 테스트

- [x] 주파수 ↔ 바늘 위치 계산을 단위 테스트로 (`src/panel.ts` 에서 계산 함수를 분리)
- [x] 방송 목록 데이터(`src/stations.ts`)의 형식 검사 (이름, https/http 주소, 주파수 범위)
- [x] 워커의 play, stop, volume 입력 검증 테스트 (`invalid_params` 처리)

## 10. 코드 개선점 (코드 분석 결과)

### 에러 처리 및 복구력 개선

- [x] `src/worker.ts`의 `ipc()` 함수: 연결 타임아웃 추가 (무한 대기 방지). 기본값 5초
- [x] `src/panel.ts`의 `call()` 함수: 실패 시 사용자에게 에러 메시지 표시. 패널 하단에 에러 텍스트 추가
- [x] `refreshStatus()`: mpv 프로세스 상태와 `lastError`를 사용자에게 표시
- [x] `killAllOrcaMpv()`: Windows뿐 아니라 Linux/macOS에서도 고아 프로세스 정리

### 성능 최적화

- [ ] `src/panel.ts`의 `renderStationList()`: DOM 조작 최적화 (repaint/reflow 최소화). 리스트가 28개이므로 현재는 문제 없지만, 조건부 렌더링 고려
- [ ] `setInterval()` POLL_MS (1000ms) 검토: 불필요한 폴링 줄이기. 워커에서 상태 변화 이벤트 푸시 방식 고려
- [x] `syncVolume()` 반복 20회: 최대 대기시간 3초 (20 × 150ms) → 지수 백오프(exponential backoff) 적용. 초기 100ms, 최대 1초

### 접근성 개선

- [ ] `src/panel.ts`: 현재 재생 중인 방송에 시각적 표시만 있음. 채널 목록에 `aria-current="true"` 추가
- [ ] 상태 텍스트(`id="status"`): `aria-live="polite"` 있음. `aria-atomic="true"` 추가로 전체 상태 갱신 보장
- [ ] 채널 버튼("T", "CH"): `aria-label` 대신 `title` 속성만 사용. `panel/index.html`에서 `aria-label` 추가

### 메모리/리소스 누수 방지

- [ ] `src/panel.ts`: 이벤트 리스너 해제 불필요 (SPA 패널이므로 OK). 단, 타사 플러그인과의 충돌 가능성 → 고유 접두어로 DOM 선택자 범위 제한
- [ ] `src/worker.ts`: `child.unref()` 호출 후에도 `child.on('error')` 핸들러가 메모리 유지. 명시적 `.removeAllListeners()` 고려
- [ ] 워커 활성화 시 `serial(killAllOrcaMpv)`: Windows에서만 실행. 다른 OS에서도 고아 프로세스 정리 추가

### 로깅 및 디버깅 개선

- [x] `lastError` 상태: 타임스탬프 추가하여 오래된 에러와 새 에러 구분 (lastErrorTime 추가)
- [ ] `src/worker.ts`: IPC 명령 실패 로그에 명령 이름과 인자 포함 (보안 허용 범위 내)
- [ ] `src/panel.ts`: 각 상태 전환(`setStatus`)을 콘솔에 기록 (개발 모드 플래그로 조건화)

### 코드 구조 및 유지보수성

- [x] `src/panel.ts`의 상태 관리: `index`, `wantPlaying`, `playStartedAt` 흩어짐 → `playerState` 객체로 통합
- [x] `renderStation()`, `updateHighlights()` 중복 로직: 호출 흐름 최적화 (renderStation 내에서 updateHighlights 호출)
- [x] 매직 넘버 정리: `START_GRACE_MS`, `POLL_MS`, `KEY_VOLUME_STEP` 등은 이미 상수로 정의됨
- [ ] i18n 키 조건부 렌더링: `station.none` 미사용 (항상 실제 방송 선택됨). 사용 여부 확인 후 정리

### 타입 안정성

- [ ] `src/panel.ts`의 `call()`: 반환값 타입 무시 (`Promise<unknown>`). 각 요청별 명시적 타입 정의 추가
- [ ] `PlayerStatus` 인터페이스: 재사용 가능하도록 별도 모듈로 분리 (`src/types.ts`)
- [ ] 워커 요청 핸들러: `Handler` 타입이 너무 범용. 각 엔드포인트별 입력/출력 타입 정의

### 보안 및 검증 강화

- [ ] `src/logic.ts`의 `validUrl()`: 로컬호스트 주소 필터링 고려 (file://, localhost 등 차단)
- [ ] `src/worker.ts`의 `play()`: 볼륨 값 범위 검증 외에도 URL 길이 제한 추가 (버퍼 오버플로우 방지)
- [ ] mpv 커맨드 라인: `--network-timeout=5` 외에 `--force-window=no`, `--no-config` 추가 보안 검토
