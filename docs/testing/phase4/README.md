# Phase 4 검증 자료

2026-11-26 KST. 로컬 macOS/Node 26.13.1/Java 21/PostgreSQL 17.11/Chromium에서 실행했다. 운영 부하·원격 CI·제조사 실험실 검증 결과가 아니다.

현재 재검증: **core/data/contracts 68 + API/DB 30 + Chromium 20 = 제품 118**, prototype 7 별도. benchmark v3 / empirical-scene-1.1.0을 사용한다. 이전 구현의 원본 로그는 보존하고 이번 실행은 `audit-*`로 구분한다.

- `audit-core-results.log`, `audit-api-results.xml`, `audit-full-e2e-results.json`, `audit-full-e2e.log`, `audit-prototype-results.log`: 재검토 이후의 실제 실행 결과.
- `audit-data-verification.json`: 97개 부품, 2,627개 측정, 23개 profile과 raw-to-profile 재현/연결 검증.
- `audit-phase3.json`: 기존 315 raw/63 summary의 p50/p95/timeout 재계산과 원래 checksum 확인. 과거 timing을 다시 측정하지 않았다.
- `audit-preservation.json`: 기존 Phase 3·Fixture·원본·legacy benchmark 파일의 보존 체크섬.
- `audit-focused-e2e-results.json`: 전체 실행 전에 후보 Branch 저장을 추가 확인한 2개 집중 검사. 제품 총계에 중복 합산하지 않는다.

새 검사는 사용권 세 상태의 독립 차단, raw 손상, invalid 날짜/경로, dry-run 무쓰기, rollback 뒤 기존 버전 재활성화, immutable benchmark preflight, 미연결 hardware, profile 변조·재집계, driver/memory/source 분리, 같은 장치 thread 차이, dataset pinning, baseline artifact 전체 재현을 확인한다. API는 고정 domain 밖의 scene/OS/backend/script/시간/단위 혼합을 거부한다. 실데이터 Chromium 시나리오에는 후보 검사·현재 구성 비교·세 번째 Branch 저장·저장된 가격/보유/benchmark context·원본 불변성까지 포함한다.

- `baseline.json`: 변경 전 core 47 / API 23 / Chromium 18 / prototype 7 기준과 실제 로그 위치.
- `verification-summary.json`: 최종 명령과 실행 결과.
- `data-statistics.json`, `data-verification.json`: 실제 카탈로그·필드 provenance·CPU coverage 및 checksum 검증.
- `import-dry-run.json`, `import-repeat.json`: 현재 snapshot의 반복 import(추가/변경/삭제 0, idempotent true).
- `phase3-preservation.json`: 기존 Phase 3 raw/CSV/summary/figure의 사전 SHA-256. 테스트가 bytes 일치를 검사한다.
- `browser-evidence.json`: 실제 저장 build/revision ID, 원본/대안 가격·성능과 실데이터 Pareto 탐색 원본 결과. 사용자 입력 금액은 테스트 입력이며 시장 가격 데이터가 아니다.
- `e2e-results.json`, `api-results.xml`, `core-results.log`: 최종 자동 테스트 원본/로그.
- `simulation-desktop.png`, `comparison-desktop.png`, `optimizer-desktop.png`, `real-900.png`, `real-390.png`: 실제 브라우저 화면. 1440/900/390px를 검사했다. 기본 기존 suite는 다크 테마도 계속 검사한다.

신규 data/core 테스트는 source gate, schema/단위, 중복·충돌 격리, raw 보존, version/rollback/idempotence, benchmark ID 충돌·단위·조건 분리·집계/소표본, out-of-domain/fixture 경계, grouped baseline split, 실제 데이터 목적함수의 exhaustive parity 및 안전한 bound, 원본 Phase 3 보존을 검사한다.

신규 API는 real/fixture 분리, 반복 seed, 사용자 가격/보유·불변 가격 이력, 누락/음수 입력, CPU 데이터 버전/Gaming Unsupported, 쿨러 등록의 실제 transaction, 같은 부품의 독립 가격 관측 공존을 검사한다. V5는 기존 공유 reference 가격의 유일성을 유지하면서 UserEntered 관측의 공존을 허용한다.

Chromium은 실데이터 7분류 선택 → 사용자 쿨러 등록 → 8개 직접 가격 → 보유 Storage → DB 저장 → CPU 실측 → Branch → CPU/가격 변경 → 저장 → 원본 Revision 전체 JSON 일치 → 동일 조건 성능/비용 비교 → 실제 Pareto 탐색 → 900/390px overflow 확인을 수행한다. 가격·FPS·성능 결과를 mock하지 않는다. 19개 기존/기타 흐름도 같은 전체 suite에서 실행한다.

구현 중 발견한 실제 실패(잠금 metadata 비교, Fixture 장애 경로 회귀, 프록시 DB 필드 참조, 단일 price UNIQUE의 다중 관측 충돌)를 수정하고 재현 테스트를 남겼다. 과도기 실패 로그는 `.runtime/`에 있으며 성공으로 계산하지 않는다. API 실제 재시작 시 일시적인 proxy ECONNREFUSED 로그는 기존 장애 복구 검사의 일부다. 전체 suite의 최종 상태를 기준으로 판정한다.
