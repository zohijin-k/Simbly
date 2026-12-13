# Simbly 3.0 · Performance Experience Prototype

**Find your performance.** 같은 작업을 서로 다른 가상 사양팩에서 동시에 체험하고, 수치와 근거를 비교해 나에게 충분한 성능 기준을 정하는 개발 프로토타입입니다.

0.3.0-dev.2 (Phase 2·3: Starter, Spec Packs, Simulation Studio · Phase 4: Real Workloads & Specification Intelligence · Phase 5: Real Performance Experience — 보고 docs/research-history/PHASE_5_REPORT.md) · 공개 출시 승인 아님 · 새 릴리스 후보 아님 · 사양팩은 가상 프로파일이며 구매용 권장 사양으로 검증되지 않았습니다.
이 디렉터리는 0.2.0-rc 소스 fingerprint 범위 밖에 있으며 기존 릴리스·실험 자료를 수정하지 않습니다.
문서: [docs/research-history](../docs/research-history/README.md).

## Service Phase 1 · Demo 1 (Interactive Performance Experience)

**UI/UX 개편 (2026-11-30):** 그래픽 체험 하나로 시작하고 탭으로 체험을 전환합니다. 전체 화면 구성·디자인 시스템·반응형 검수는 [개편 보고서](../docs/service/DESIGN_REFACTOR_REPORT.md), 전후 비교 모음(`v3/results/design/`)은 `archive/pc-platform` 브랜치에 보관했습니다. Service Phase 2 신규 기능은 보류합니다.

컴퓨터 구매 입문자가 CPU · GPU · Memory · Storage의 차이를 직접 조작해 비교하는 시연용 MVP입니다. 모든 성능 조건은 가상(Illustrative) 값이며 실제 제품의 성능이나 구매 추천이 아닙니다. 문서: [DEMO_1_REPORT](../docs/service/DEMO_1_REPORT.md) · [시연 가이드](../docs/service/DEMO_1_GUIDE.md) · [범위](../docs/service/DEMO_1_SCOPE.md) · [로드맵](../docs/service/SERVICE_ROADMAP.md).

| 화면 | 주소 |
|---|---|
| Starter (그래픽 대표 체험 · 네 가지 전환 탭) | `#/` |
| Explore (현재 Studio로 이동) | `#/explore` |
| Studio | `#/studio/cpu`, `#/studio/gpu`, `#/studio/memory`, `#/studio/storage` |
| Compare (+ 체험 결과 요약) | `#/compare/cpu` … `#/compare/storage` |
| 작업과 기준 | `#/my-specs` |
| 연구 Starter (이전 Starter) | `#/lab` |

엔진: `engine/service/` (기존 DES·Frame·Task·Evidence 엔진 재사용) · 입력값: `data/service/demo1.json` · MacBook 옵션(공식 출처·확인 날짜): `data/service/macbook-options.json` — MacBook 구성 화면(`#/mac`)은 2026-12-09에 서비스에서 빠졌고 데이터와 코드만 보관합니다.

```sh
node --test tests/engine/service.test.mjs     # 서비스 엔진 단위 테스트
```

아래 표의 연구 화면은 그대로 동작합니다(이전 Starter는 `#/lab`).

## 실행

필요한 것: Node 26.13.1 (저장소 `.node-version`). 실행에는 새 패키지가 필요 없고, 화면 테스트(`npm run test:e2e`)만 루트의 개발용 의존성 `@playwright/test`와 Chromium을 씁니다.

```sh
node server.mjs            # http://127.0.0.1:4317/  (포트 변경: --port 5000)
```

브라우저에서 `http://127.0.0.1:4317/`을 열면 Starter(`/web/`)로 이동합니다. 서버는 loopback 전용이고 허용된 경로만 제공합니다.

| 화면 | 주소 |
|---|---|
| Starter (연구용, 이전) | `#/lab` |
| Studio (프레임 · TypeScript 빌드 · 타일 렌더) | `#/studio/frame-experience`, `#/studio/dev-build`, `#/studio/render-job` (`#/studio/blender-render`는 검증 대기 안내만 표시) |
| 사양팩 고르기 | `#/packs/<시뮬레이션>` |
| Compare | `#/compare/<시뮬레이션>` |
| My Specs (개인 성능 목표 명세서) | `#/my-specs` |
| 사용자 가치 검증 실험 환경 (리허설만) | `#/study` |

**이 기기에서 실제 빌드 실행**(TypeScript 빌드 Studio)은 로컬 서버의 `GET /v3/api/dev/run?scenario=full|incremental&background=0|4`가 고정된 작업(`research/measure/dev-harness.mjs`)만 실행합니다. 사용자 입력은 열거값으로만 검증되고, 명령·경로·인자로 전달되지 않습니다. 한 번에 하나만 실행합니다. 정적 호스팅에서는 이 기능이 비활성으로 표시됩니다.

## 테스트와 검증

```sh
npm run test:research                     # 고정 자료: 엔진·스키마·근거·보존 단위 테스트
npm run test:research:external            # 실제 원본·도구 필요; 없으면 실패, CI 제외
node research/tools/build-evidence.mjs --check  # Evidence Registry가 보존된 원본에서 재생성되는지 확인
```

실제 DEV-1 실행 및 Windows 키트 구성에 필요한 등록 도구(TypeScript 5.9.3, @types/node 26.0.0, undici-types 8.3.0)는 `research/.external-tools/node_modules/`에 별도로 준비합니다. 루트 `npm ci`가 설치하는 TypeScript는 서비스 타입 검사(`tsc --noEmit`) 전용이며, 연구 실물 도구로 사용하지 않습니다. 기본 연구 테스트는 고정 자료로 실제 검사 함수를 실행하되 실측이나 원본 해시 확인을 대신하지 않습니다. 역사적 lab 검사 중 고정 자료 33개는 기본 연구 그룹에 포함하고, 실제 하드웨어 스모크와 JSON Schema 실물 검사는 외부 그룹에 둡니다. 스키마 검사에는 외부 도구 디렉터리의 Ajv 및 ajv-formats가 필요하며, 루트 개발 의존성에 추가하지 않습니다.

지금의 화면 테스트(`tests/e2e`, `npm run test:e2e`)는 네 체험 흐름·저장 기록 복구·연구 화면 불러오기를 확인합니다. Demo 1 전체 흐름·연구 Starter 회귀·디자인 캡처를 하던 예전 e2e 스크립트는 `archive/pc-platform` 브랜치에 보관했고, `docs/`의 단계 보고서에 남은 e2e 결과는 그 스크립트로 실행한 당시 기록입니다.

측정 환경 확인(기록만, 측정 시작 안 함):

```sh
node research/measure/env-check.mjs --label "메모"   # → research/results/measurement-environment-log.jsonl
```

측정 (기기 전체 CPU를 1–3분 사용, AC 전원 필수, 다른 무거운 작업이 없을 때. 대기 스크립트는 외부 CPU ≤ 100%가 15초 간격 3회 연속일 때만 시작):

```sh
node research/measure/queue.mjs --steps xplat,bld1,bld1-finish --deadline <epoch_s>   # Phase 5 큐 (중복 실행 거부, 판정된 단계 재실행 금지, 실행기 결함 시 즉시 중단 → results/queue-incidents.jsonl)
#   측정 중에는 research/results/.measuring 이 있다 — 그동안 테스트·빌드를 시작하지 않는다
#   phase4-queue.sh 는 기록으로만 남아 있고 실행하면 거부된다 (FX-2 700회 실행 실패 사고)
node research/tools/apply-evp2.mjs              # EVP-2 판정 → validation-status (EVP-1 기록은 변경 안 함)
node research/tools/apply-fx2.mjs               # FX-2 판정 → validation-status (FX-1 F2는 변경 안 함)
sh research/measure/wait-and-record.sh N        # EVP-2 시도 N (렌더 타일 기록)
sh research/measure/wait-and-record-dev.sh N    # DEV-1 시도 N (실제 tsc 빌드 기록)
node research/validation/evaluate-dev.mjs       # DEV-1 D1/D2/D4 판정 → research/results/dev1-evaluation.json
node research/validation/run-fx1.mjs            # FX-1 브라우저 판정 (첫 실행만 판정, 이후 회귀 파일)
```

EVP-3 (입력 지연 별도 측정, 2026-12-13 등록):

- 무엇인가: EVP-1 V6과 같은 세 조건(steady-60 · low-30 · laggy-60)에서 입력 84회의 입력→화면 갱신 시간을 headless 브라우저로 재고, 프레임 간격 두 개를 허용하는 기준(L1: `L ≤ 중앙값 ≤ L + 2×평균 프레임 간격 + 2×화면 갱신 간격 + 4.2ms`)으로 한 번 판정하는 별도 측정입니다. 프로토콜 `validation/EVP-3.protocol.json`, 등록 `validation/EVP-3.REGISTRATION.json`.
- 무엇이 아닌가: EVP-1 V6을 다시 판정하거나 대체하지 않습니다(V6은 FAIL 그대로, `frame.inputLatency`도 그대로). 눈가림 판정이 아닙니다(EVP-1 V6 결과를 본 뒤 만든 기준). EVP-1을 실행한 코드가 아닌 새 실행기(`validation/run-evp3.mjs`)를 씁니다. 실제 화면 반영 지연과 패널 응답은 재지 않습니다(Unknown). 서비스 화면 표시는 바꾸지 않습니다.
- 지금 상태: **L1 통과(pass), 2회차 실행으로 판정.** 중앙값은 steady-60 39.9ms(허용 0~70.7), low-30 66.8ms(0~104.1), laggy-60 158.4ms(120~190.7), 조건마다 84회, 화면 갱신 간격 16.6ms입니다(`results/evp3-evaluation.json`, 원시 결과 `results/evp3-browser-run1.json`). 1회차는 판정 없이 끝났습니다. 측정 페이지가 장면 시작 약 10초 뒤 통계 게시를 멈춰, 12.6초가 걸리는 등록 절차의 84회를 읽을 수 없었습니다(`results/evp3-invocation-1-no-verdict.json`). 게시가 멈추는 문제를 페이지에서 고친 뒤(`bf6277d`, 지연 계산은 그대로) 같은 절차로 남은 1회를 실행했습니다. 경위는 `results/evp3-diagnosis.json`에 있습니다. 통과는 headless 브라우저 단계에 대한 것이며, EVP-1 V6의 FAIL과 서비스 화면 표시는 그대로입니다.

```sh
node research/validation/run-evp3.mjs --check   # 설정·입력 횟수만 확인 (지연 값은 읽지 않음, 결과 파일 없음)
node research/validation/run-evp3.mjs           # 실행 (조용한 구간을 기다린 뒤 한 번 측정). 판정이 나온 뒤에는 거부
node research/validation/evaluate-evp3.mjs      # 평가 → research/results/evp3-evaluation.json, validation-status(frame.inputLatency.evp3)
```

기존 EVP 명령:

```sh
node research/measure/record-tiles.mjs research/validation/EVP-2.protocol.json --attempt N   # 등록 SHA 불일치 시 거부, 기존 파일 덮어쓰기 거부
node research/validation/evaluate-evp.mjs 2                                           # V1–V3 판정 → research/results/evp2-measurement-evaluation.json
node research/tools/build-evidence.mjs                                                # registry 재생성
```

## 구조

| 경로 | 내용 |
|---|---|
| `engine/` | Performance Experience Engine (DOM 없음, Node·브라우저 공용). `index.mjs`가 공개 API |
| `data/spec-packs.json` | 사양팩 5개 (실측 참조 기기 기반 3 · 가상 2) |
| `data/evidence/registry.json` | **생성 파일.** 실측·모델·예시 레코드와 출처 |
| `data/measurements/` | EVP 타일 기록 원본 (덮어쓰지 않음) |
| `data/validation-status.json` | 체험 요소별 검증 상태 (UI 표시용) |
| `tools/build-evidence.mjs` | 원본 SHA 검증 → v2 Model B 보정 재사용 → registry 생성 |
| `measure/` | EVP 기록기 (v2 worker·커널 재사용) |
| `validation/` | 보존 기준선, EVP 프로토콜·등록, 평가 스크립트 |
| `results/` | 평가 결과, 진단, 당시 실행한 E2E 결과 기록 |
| `web/` | Starter · Simulations · Studio · Compare · My Specs · Study |
| `workloads/dev-tsc/` | 개발 작업 입력 고정 사본 + SHA256 매니페스트 |
| `measure/dev-harness.mjs`, `record-dev.mjs` | 실제 tsc 실행·기록 (DEV-1) |
| `tests/` | 엔진·회귀 테스트, `tests/e2e`는 화면 테스트(Playwright). 예전 브라우저 e2e는 `archive/pc-platform` 브랜치에 보관 |
| `engine/spec-intelligence.mjs` | 성능 목표 / 검증된 프로파일 / 하드웨어 요구조건 3계층, 다중 목표 탐색, 추천 차단 (Phase 4) |
| `data/support-scopes.json`, `data/pack-traits.json` | 지원 범위 승인 구조(현재 승인 0개), 가상 팩 예시 특성·다루지 않는 유형 |
| `engine/blender-engine.mjs`, `measure/blender/`, `workloads/blender-scene/` | Blender 엔진·어댑터·자체 장면 (미설치·미측정, 카탈로그 pending) |
| `workload-kit/` | Galaxy Book3(R2)용 Windows 키트 빌더(0.2.0, WK-1 등록됨), 가져오기(원본 `data/raw/r2`·정규화 분리)·비교 가능성 도구 (Windows 미실행) |
| `measure/queue.mjs` | Phase 5 측정 큐 (테스트: `tests/queue.test.mjs`) |
| `measure/blender/compat-check.mjs`, `validation/evaluate-bld1.mjs`, `tools/apply-bld1.mjs`, `tools/finish-bld1.mjs` | Blender 4.5.17 호환성 점검(등록 전, 증거 아님), BLD-1 판정(B1·B2·B4), 활성화 게이트(B6) 적용 |
| `web/views/studio-blender.js`, `web/components/blender-lanes.js` | Blender Studio·Compare (BLD-1 활성화 게이트 통과 시에만 표시) |
| `tools/register-protocol.mjs`, `tools/verify-blender-archive.mjs` | 측정 전 등록(한 번만 쓰기), 공식 Blender 아카이브 SHA256 확인 |
| `validation/BLD-1.protocol.candidate.json`, `validation/UV-1b.protocol.draft.json` | Blender 4.5.17 등록 후보(미등록), A/B/C(LLM) 사용자 가치 실험 계획(미등록) |
