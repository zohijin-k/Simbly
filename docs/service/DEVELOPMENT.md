# 개발 및 검증

로컬 실행에는 [`.node-version`](../../.node-version)의 Node.js를 사용합니다. 서비스 실행에는 외부 패키지가 필요 없습니다. 개발용 Playwright와 TypeScript 버전은 [`package.json`](../../package.json)에 있습니다.

## 도달 검사

`node tools/reachability.mjs`는 서비스·연구 HTML과 Node 테스트·실행 도구에서 출발해 로컬 참조를 따라갑니다. 브라우저 진입에서 닿는 모듈과 Node 진입까지 합쳐 닿는 모듈을 구분하며, 코드에 리터럴로 적힌 로컬 참조를 대상으로 합니다. 2026-12-11에 `d3f351f`에서 다시 실행한 결과 대상 139개 모두 브라우저 또는 Node 진입에서 도달했습니다.

## 보관 파일 해시 대조

2026-12-10 보관 작업(`f48b5a9`, `39c69be`)에서는 서비스에서 닿지 않는 파일을 먼저 기존 보관본과 SHA-256으로 대조했습니다. 바이트가 일치하는 파일을 정리하고, 나머지 원본은 [보관 브랜치 스냅숏](https://github.com/zohijin-k/Simbly/tree/e19f3f5519d6b59a6a2645d0004af51bd593e271/archive/main-2026-12-10)에 올려 원격 커밋과 파일별 해시를 확인한 뒤 정리했습니다. 대조한 경로와 해시, 제거 근거는 [보관 감사 기록](../../tools/legacy-archive-audit.json)에 남아 있습니다.

## 타입 검사

`npm run typecheck`는 `checkJs`와 `tsc --noEmit`으로 두 설정을 검사합니다.

- [`tsconfig.engine.json`](../../tsconfig.engine.json)은 `strict: true`로 계산 엔진과 선언, 컴파일 전용 계약을 검사합니다.
- [`tsconfig.json`](../../tsconfig.json)은 웹과 공용 엔진에 점진적 검사(`strict: false`)를 적용합니다. 체험 조건·저장 기록·프레임·DOM 연결과 레거시 기록 복구 계약이 범위에 들어갑니다.
- 고정 해시를 가진 DES 소스(`engine/shared/des.mjs`)의 본문은 제외하고 호출 계약은 선언 파일로 검사합니다. 별도 연구 코드는 두 설정의 범위 밖입니다.

## 첫 화면 로딩 비교

`node tools/home-load.mjs 49fa6b3 /tmp/simbly-home-load.json`으로 기준 커밋과 작업 트리를 비교합니다. 로컬 서버에서 브라우저별로 새 컨텍스트를 열고 두 버전을 번갈아 실행합니다. 요청과 응답 본문 바이트, 리소스 수신 완료와 화면 준비 시간을 중앙값으로 비교합니다. 이 조건은 로컬 냉간 로딩 비교용입니다.

2026-12-11에 `49fa6b3`과 `d3f351f`를 1494×948, 브라우저별 각 버전 7회로 다시 비교했습니다. 세 브라우저에서 요청은 95개였고 응답 본문 합계는 717,649 → 508,340바이트였습니다.

| 브라우저 | 리소스 수신 완료(ms) | 화면 준비(ms) |
| :--- | ---: | ---: |
| Chromium | 60.7 → 64.5 | 68.2 → 71.6 |
| Firefox | 76.0 → 82.0 | 100.0 → 101.0 |
| WebKit | 83.0 → 76.0 | 96.0 → 88.0 |

서비스 첫 화면의 정적 모듈은 `modulepreload`로 요청하며, 검사에서 버전 쿼리를 포함한 실제 import URL과 대조합니다. 연구와 예전 구성용 동적 모듈은 해당 기능에서 불러옵니다. 첫 적용 기록은 [2026-12-10의 `72478f2`](https://github.com/zohijin-k/Simbly/commit/72478f2)에서 확인할 수 있습니다.

## 엔진 경계 · 순수성 · 재현성 검사

`npm test`(CI 포함)에 다음 검사가 들어 있습니다. 결과와 근거는 [엔진 알고리즘 · 복잡도 · 재현성](ENGINE_ALGORITHMS.md)에 정리했습니다.

- `tests/engine/engine-boundaries.test.mjs` · 0 · 음수 · NaN · Infinity · 매우 큰 값 · 빈 구성 · 모르는 키 · 타입 불일치를 엔진에 넣어, 숫자처럼 보이는 잘못된 값 대신 거부하거나 Unknown을 돌려주는지 봅니다.
- `tests/engine/engine-purity.test.mjs` · `engine/`이 DOM · 시계 · 타이머 · `Math.random` · 네트워크 · Node 전역을 쓰지 않고 `engine/` 밖 모듈을 가져오지 않는지 TypeScript 파서로 확인합니다.
- `tests/engine/engine-reproducibility.test.mjs` · 반복 · 계산 순서 · 설정 키 순서 · 별도 프로세스에서 결과가 바이트 단위로 같은지 확인하고 요약 지문을 고정합니다. 같은 요약을 `tests/e2e/engine-reproducibility.spec.mjs`가 세 브라우저에서 비교합니다.
- `tests/engine/input-fingerprint.test.mjs` · 증분 입력 지문이 전체 계산과 언제나 같은 값을 내는지 확인합니다.

## 프레임 처리 측정

`node tools/frame-bench.mjs --ref <커밋>`은 기준 커밋과 작업 트리를 각각 로컬 서버로 띄우고, headless 브라우저에서 반복마다 순서를 바꿔 가며 화면 갱신 간격 · 긴 작업 · 화면 전환 시간을 잽니다. `--device "iPhone 13"`은 Playwright 기기 에뮬레이션, `--cpu-throttle 4`는 Chromium CPU 감속입니다. 둘 다 실제 기기 측정이 아닙니다. `--before-root <폴더>`는 `--ref` 대신 미리 풀어 둔 기준 코드(예: `git worktree add <폴더> 482e757`)를 띄우고, `--max-load 4`는 실행마다 부하 평균이 4를 넘으면 잠시 기다린 뒤 그 값을 기록합니다. `node tools/input-fingerprint-bench.mjs`는 입력 지문 함수의 호출 시간을 Node에서 잽니다(`--browser chromium`이면 headless 브라우저 안에서 같은 측정을 합니다). 화면 갱신 전체의 시간이 아닙니다. `node tools/fingerprint-per-update-bench.mjs --before-root <폴더>`는 개선 전 코드와 지금 코드의 엔진을 각각 불러 같은 합성 드래그 세션에서 상태 갱신 1회의 지문 비용을 번갈아 잽니다(Node는 실행마다 새 프로세스, `--browser chromium`이면 브라우저 안). 조건과 결과는 [프레임 처리 성능](FRAME_PERFORMANCE.md)에 있습니다. 포트는 `SIMBLY_BENCH_PORT`(기준 커밋)와 그 다음 번호(작업 트리)를 씁니다.

## 고정 자료와 실물 검증

`npm test`는 서비스 엔진·기록 호환·저장소 회귀와 타입 검사를 실행합니다. `npm run test:research`는 연구 엔진과 근거, 보존 기능과 예전 lab의 고정 자료를 검사합니다. [테스트 그룹 스크립트](../../tools/test-groups.mjs)는 서비스·연구·외부 그룹의 누락과 중복도 검사합니다. `npm run test:v3`는 기본 검사와 연구 검사를 함께 실행하는 호환 명령입니다.

기본 연구 테스트는 고정 자료를 입력으로 해시 확인(`verifyFileHashes`), 키트 구성·검증, tsc 결과 처리(`runDevJob`·`runTsc`)를 실행합니다. 원본 ZIP·RC 압축본의 해시, 실제 tsc와 Windows 키트, 역사적 lab 실물 실행 및 스키마 검사는 `npm run test:research:external`에서 수행합니다. 외부 검사는 원본이나 등록 도구가 없으면 필요한 경로와 이유를 출력하고 실패합니다. 실물 검증용 도구는 `research/.external-tools/node_modules/`에 설치합니다. CI에서는 서비스·연구 기본 테스트를 실행합니다. [실물 검증 준비](../../research/README.md)

## 화면 테스트

`npm run test:e2e`는 Chromium·Firefox·WebKit에서 다음 흐름을 확인합니다. [테스트 설정](../../playwright.config.mjs)

- 네 체험에서 기준을 정하고 작업과 기준에서 같은 조건을 다시 엽니다. 결과 숫자를 엔진 계산과 대조합니다.
- CPU·GPU '단계로 찾기'를 1280×720 밝은 테마와 390×844 어두운 테마에서 확인합니다. 마지막으로 '괜찮음'이라고 답한 단계만 저장하는지, 첫 단계가 '불편함'이면 저장하지 않는지, 답하기 전(CPU는 실행 전)에 그 단계의 숫자를 숨기는지, '직접 비교'가 기준을 저장하지 않는지, 예전 기록을 읽고 새 결과 전까지 유지하는지 봅니다. GPU는 화면 갱신 빈도보다 높은 fps 단계를 건너뛰고 알리는지도 봅니다.
- 상세 비교의 CPU·GPU 탭은 기준을 저장하지 않고 체험 링크를 안내하는지, 메모리·저장 공간 탭은 직접 고르면 저장하는지, '고른 기준 지우기'가 기록을 보관함으로 옮기는지 확인합니다.
- 작업과 기준의 기준 문장과 카드별 '사양표에서 찾는 곳'을 엔진 값과 대조합니다.
- 1494×948 밝은 테마와 390×844 어두운 테마에서 서비스·연구 화면의 콘솔 오류와 가로 넘침을 확인합니다. 설정 창의 Esc 닫기와 초점 복귀도 확인합니다.
- 예전 형식과 MacBook 구성 기록을 읽고, 손상되거나 일부만 맞는 기록은 원본을 보존하며 복구합니다.
- GPU 모션 줄이기에서 데스크톱과 모바일의 장면 요소와 정지 상태를 검사합니다.
- 예전 공개 주소를 새 진입점에 연결하고 해시와 미리보기 쿼리를 보존하는지 확인합니다.
- 연구 모듈·스타일을 받지 못하면 다시 시도할 수 있는지, 서비스 첫 화면에서 연구 파일을 요청하지 않는지 확인합니다. 연구 프레임 측정값과 입력 지문은 실제 화면의 데이터 속성에서 읽습니다.

GitHub Actions는 서비스·연구·타입 검사와 브라우저별 화면 검사를 실행합니다. [워크플로](../../.github/workflows/ci.yml)

보존한 CSS 감사 기록은 이전 스타일 구조의 결과입니다. [CSS 감사 기록](../../tools/CSS_AUDIT.json)

## 배포 확인 기록

서비스와 연구 진입점은 각각 `/web/`, `/research/index.html`입니다. `/v3/web/`는 서비스 진입점으로 이동하며, 연구 해시는 연구 화면에서 처리합니다. 정적 배포 범위에서 측정 원본(`research/data/measurements`)을 제외합니다. [배포 규칙](../../vercel.json) · [배포 파일 범위](../../.vercelignore)

배포를 확인할 때는 공개 진입점의 HTTP 상태와 예전 주소의 이동 경로를 확인하고, 서비스·연구 HTML의 SHA-256을 배포 대상 커밋과 대조합니다.

**과거 기록 · 2026-12-10, 배포 소스 `18fb4a3`** · 당시 `/`와 `/v3/web/`의 이동 및 두 공개 진입점 응답을 확인했고, 두 HTML의 SHA-256이 해당 소스와 일치했습니다. Chrome에서 예전 CPU 체험과 연구 시작 해시 주소도 열었습니다. [당시 확인 기록 `3797a15`](https://github.com/zohijin-k/Simbly/commit/3797a15)
