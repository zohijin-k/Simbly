# Phase 5 — Virtual Assembly & Spatial Engineering

기준일 **2026-11-26 KST**. 최신 [Phase 4 보고서](PHASE_4_REPORT.md)를 확인하고 사전 제품 테스트 **118개**와 프로토타입 **7개**를 재실행한 뒤 개발했다. 기존 Phase 4를 재구현하지 않고 독립 공간 분석 엔진, 별도 Geometry 데이터 버전, 실제 견적·저장 Revision에 연결된 인터랙티브 3D 규격 개략도를 구현했다.

## 1. 최신 데이터와 검증 범위

| 항목 | 현재 상태 |
| --- | --- |
| 실제 하드웨어 카탈로그 | 97개 / `real-pc-2.1.1-n2-f07f8282ff17`, 원본 유지 |
| Blender CPU 측정 / 프로파일 | 2,627건 / 23개, CPU v3 원본·집계 유지 |
| Geometry | `geometry-1-2041d4be22f00269` / 97개 전수 확보 여부 조사 |
| 공식 제조사 원문 | 9페이지 실제 다운로드, URL·시각·bytes·SHA-256 보존 |
| 개별 필드 검증 | 9개 부품에서 일부 필드 검증; 전체 제품 검증 아님 |
| 조사 대상 공간 필드 | 165개: Verified 24 / Unverified 51 / Unknown 90 |
| 실제 제조사 장착 좌표 | 미확보; 실데이터 기본 분석의 물리 배치·충돌은 Unknown |

97개는 CPU 24 / GPU 19 / Motherboard 11 / Memory 11 / Storage 12 / PSU 9 / Case 11 / Cooler 0이다. GPU 길이·두께, 케이스 GPU·쿨러 clearance, 쿨러 높이, 보드·PSU 폼팩터, radiator support를 우선 조사하고 GPU 폭·RAM 높이도 포함했다. CPU·Storage처럼 해당 우선 규칙이 없는 항목은 적용 대상 아님으로 기록했다. 외형 치수·보드 크기·조건·파생 bounds는 165개 합계와 별도다. 이 수는 Phase 4의 초기 필수 사양 Unknown 67개와 분모가 다르다.

원래 카탈로그의 **97개 RealUnverified 상태는 그대로**다. Geometry의 특정 필드 검증으로 전체 SKU/PCB Revision/구매 부품을 RealVerified로 승격하지 않았다. 쿨러는 기존 사용자 직접 등록을 사용하며 UserProvided로 표시한다. [전수 필드 조사 원본](testing/phase5/geometry-verification.json), [데이터 처리 문서](data/GEOMETRY_PIPELINE.md)를 참고한다.

## 2. 실제 공식 사양 확인

| 카탈로그 제품 | 이번에 연결한 개별 근거 |
| --- | --- |
| ASUS ROG Astral RTX 5090 OC | [공식 Dimensions](https://rog.asus.com/us/graphics-cards/graphics-cards/rog-astral/rog-astral-rtx5090-o32g-gaming/spec/): 357.6 × 149.3 × 76 mm |
| ASUS TUF RTX 5080 OC | [공식 Dimensions](https://www.asus.com/us/motherboards-components/graphics-cards/tuf-gaming/tuf-rtx5080-o16g-gaming/techspec/): 348 × 146 × 72 mm |
| ASUS Prime RTX 5070 OC | [공식 Dimensions](https://www.asus.com/us/motherboards-components/graphics-cards/prime/prime-rtx5070-o12g/techspec/): 304 × 126 × 50 mm |
| ASUS TUF B850-PLUS WiFi | [공식 Form Factor](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b850-plus-wifi/techspec/): ATX, 보드 크기 |
| ASUS Strix B850-I WiFi | [공식 Form Factor](https://rog.asus.com/motherboards/rog-strix/rog-strix-b850-i-gaming-wifi/spec/): Mini-ITX, 보드 크기 |
| NZXT H5 Flow CC-H52FB-01 | [공식 Tech Specs](https://nzxt.com/products/h5-flow): GPU 410 mm, 쿨러 170 mm, 보드·PSU 지원, 외형 및 조건부 radiator support |
| Fractal Terra Jade FD-C-TER1N-03 | [공식 Compatibility](https://www.fractal-design.com/products/cases/terra-series/terra/terra-jade/): GPU 길이 322 mm, Mini-ITX, SFX/SFX-L, 외형, 슬라이딩 중앙벽 조건 |
| Lian Li SP750 V2 Gold | [공식 SP750G 사양](https://lian-li.com/product/sp-v2/): SFX, 외형 |
| Corsair FRAME 4000D RS ARGB | [공식 시리즈 매뉴얼](https://www.corsair.com/ca/en/explorer/diy-builder/cases/corsair-frame-4000-series/): GPU 430 mm, 쿨러 170 mm, PSU 길이 및 radiator support |

GPU 외형의 제조사 L/W/H는 엔진의 X/Y/Z에 맞춰 `[길이, 두께, 폭]`으로 명시적으로 변환했다. NZXT top 280 mm radiator는 낮은 RAM 조건이 있어 무조건 지원 목록에 넣지 않았다. Terra의 독립 최대 GPU 두께·쿨러 높이를 동시에 통과시키지 않고 설치 위치별 자료가 없으면 Unknown으로 남긴다. 기존 카탈로그의 Terra 쿨러 수치도 덮어쓰지 않았다. Corsair 매뉴얼 외형 치수는 축 순서가 명시되지 않아 박스로 편입하지 않았다. V100RX/Ridge처럼 정확한 variant를 충분히 확인하지 못한 항목은 미검증으로 유지했다.

확보한 HTML은 내부 재현 근거다. 전사한 소량의 수치 사실·규격명만 별도 권한 검토 범위로 기록했으며, 제조사 사진·설명·매뉴얼·CAD·DB의 일반 재배포권이나 제조사 인증을 확보했다고 주장하지 않는다. 공개 출시 전 데이터·사용권 검토가 여전히 필요하다.

## 3. 데이터 무결성과 기존 기능 보존

Source Registry에 제조사별 제한된 사실 검토 항목을 추가했다. 기존 `approvedSource`, SHA-256, catalog 검증 함수를 재사용한다. Geometry manifest는 Catalog Version, 관찰 원문 SHA-256, 정규화 SHA-256, 원본 HTML 필드 근거와 전체 집계 조사 결과를 연결한다.

`geometry-data.mjs`는 source의 검토·재배포·상용 상태, 모든 원문 체크섬, exact SKU, 단위·구조를 검사한다. dry-run은 디렉터리도 만들지 않는다. 모든 immutable 파일을 사전 검사하고, 관찰 기록에서 정규화·집계를 다시 계산한 다음 단일 current pointer rename으로 게시한다. rollback도 동일 검증 후 활성화 이력을 남긴다. 재import는 idempotent이고 rollback 뒤 재import는 기존 버전을 재활성화한다. 훼손·미승인·집계 불일치 때 current가 바뀌지 않는 테스트를 포함했다. 단일 writer 운영 범위다.

`npm run data:verify`에 현재 Geometry 검증을 연결했다. 기존 카탈로그, raw, CPU measurements/profiles와 manifest는 변경하지 않았으며 원문 재파싱·집계와 버전·체크섬 검사를 다시 통과했다. [Phase 4 보존 체크섬](testing/phase5/phase4-preservation.json), [통합 검증 로그](testing/phase5/data-verification.log)에 남겼다. 기존 최적화·가격·Branch·Revision 경로의 동작과 한계를 유지한다.

## 4. 독립 공간 엔진과 판정

`packages/engine-reference/src/geometry.ts`의 `checkGeometry`는 UI·Three.js·파일 IO·네트워크·AI에 의존하지 않는 순수 TypeScript 연산이다. 오른손 좌표, 후면·하단·좌측 원점, +X 전면/+Y 위/+Z 측면 패널, 정수 µm, X→Y→Z quarter-turn 회전을 사용한다. 임의각 OBB는 지원하지 않는다.

길이·높이·두께·RAM 여유는 `한도 - 부품 치수 - 명시적 사용자 margin`이다. equality와 ±1µm를 구별한다. Verified/Fixture의 수치 판정과 Unverified/UserProvided의 잠정 Warning을 분리하고, 부족한 사실은 Unknown으로 둔다. 보드·PSU 폼팩터는 해당 규격만 검사한다. 전면 radiator 선택 시 일반 GPU 길이 통과를 보류하고, 팬 포함 baseline·두께·offset 근거가 있는 조건부 규칙만 계산한다. 실제 검토 케이스에서는 baseline이 부족해 Unknown이다.

8개 모서리 transform으로 box를 배치하고 X sweep broad phase 후 3축 교차를 검사한다. 면 접촉은 penetration이 아니며 양의 겹침은 `Warning: ApproximateCollision`이다. 실제 형상의 충돌 확정으로 표시하지 않는다. 근거가 있는 SlotInsertion의 명시적 영역 안에 들어오는 겹침만 제외한다. MountSurface라는 이름만으로 체적 겹침을 무시하지 않는다. 케이스 외형을 내부가 꽉 찬 solid로 취급하지 않는다.

현재 실제 장착 좌표는 없으므로 기본 실제 견적의 physical box는 **0/8**이며 충돌 인증은 미완료다. 엔진의 설치 transform/접촉 처리는 authored fixture와 독립 알고리즘 테스트로 검증했다. 사용자 위치나 개략 위치를 제조사 좌표로 자동 승격하지 않는다. [알고리즘·계약](algorithms/GEOMETRY_ENGINE.md), [ADR-0008](adr/0008-versioned-geometry-and-display-only-assembly.md)에 경계를 기록했다.

## 5. 재현성과 Immutable Revision

모든 보고서에 Build Revision 또는 UnsavedDraft, Catalog/Geometry/Engine Version, Ruleset, 적용 규칙, evidence, 평가 파라미터를 연결한다. 엔진 버전은 `geometry-1.0.0`, 규칙 버전은 `spatial-1.0.0`이다. canonical 재현 입력과 SHA-256을 포함하고, JSON에 해당 Geometry 사실과 평가한 부품 Snapshot도 보존한다. 동일 입력·데이터·엔진에서 결과는 동일하다. 입력 순서 변화·반복 CLI 결과를 검사했다.

초안 API는 기존 BuildService로 authoritative 사양을 resolve한다. 저장 Revision API는 DB의 해당 immutable Snapshot을 읽는다. 클라이언트가 보낸 사양이나 파일 경로를 신뢰하지 않는다. 과거 Revision에 최신 Geometry를 쓰는 것은 **선택한 Geometry 버전으로 수행한 새 평가**이며, 과거 저장 시 Geometry가 들어 있었다고 주장하지 않는다. 원본 Revision은 수정하지 않는다. 버전을 명시하면 동일한 overlay를 재사용할 수 있다.

## 6. Virtual Assembly 구현

Studio의 Assembly를 활성화했다. 실제 견적·사용자 쿨러·저장 Revision에 연결하고 Three.js 0.187.0을 해당 화면에서 지연 로드한다. orbit/zoom/pan, 시점 초기화, 분해도, 부품 선택·강조·숨김, 치수와 근거, 2D 측면 개략도·규격표, 분석 JSON 저장을 제공한다. 규칙 카드에서 관련 부품을 선택할 수 있다.

확보한 외형은 규격 박스, 미확보 부품은 점선 기호로 구분한다. **모든 자동 배치 위치는 표시 전용**이다. 카메라·분해도·visibility 변경은 평가 요청·물리 입력·보고서 hash를 바꾸지 않는다. 제조사 mesh, 정밀 CAD, 실제 조립 순서·장착 좌표 편집 도구를 완성한 것으로 표시하지 않는다. Fixture 카탈로그는 시각화용이며 실제 Geometry API와 혼합하지 않는다.

WebGL 불가·context loss 때 fallback과 접근 가능한 2D 규격표를 자동 제공하고 재시도를 지원한다. 렌더는 조작·resize·상태 변경 시 수행하며 상시 animation loop를 돌리지 않는다. unmount 때 controls/listeners/observer/geometry/material/renderer/context를 해제한다. renderer 카운터의 geometry·texture가 정리 후 0이 되는 실제 브라우저 관찰을 남겼다. 이것은 GPU 메모리 bytes 측정이나 모든 장치의 메모리 누수 인증이 아니다.

## 7. 알고리즘·회귀 검증

사전 **68 core/data/contracts + 30 API/DB + 20 Chromium = 제품 118개**, prototype 7개 통과를 확인했다. 최종은 **90 core/data/contracts + 30 API/DB + 23 Chromium = 제품 143개**, prototype **7개**다. 추가 공간 테스트는 22개, 추가 브라우저 테스트는 3개다. [실행 요약](testing/phase5/verification-summary.json)에 실제 최종 실행 자료를 연결한다.

검증 범위는 µm 경계, missing·Unverified·UserProvided 구분, margin 정책, front baseline 포함/제외, SFF coupling, signed transform, 접촉/1µm 겹침, typed contact 영역, 입력·버전·source gate·checksum·rollback·집계 훼손, authoritative 저장 Snapshot과 반복 CLI 재현이다. 300개 seed 고정 장면에서 sweep 결과를 독립 전수 pair oracle과 비교했다. 기존 최적화 differential/Pareto, 카탈로그, import/rollback, CPU 실측, What-if, 사용자 가격, Branch 생성·저장 및 원본 불변성 테스트를 유지했다.

타입 검사·lint·formatter·계약 검사·production build·데이터 검증·Phase 0 검사를 실행했다. API/DB 테스트는 로컬 PostgreSQL과 offline Maven package, 브라우저는 실제 Playwright Chromium을 사용했다. 원격 CI·다른 브라우저·실제 하드웨어 조립 검증을 수행한 것으로 보고하지 않는다.

## 8. 성능 측정

최종 실측 값은 [500회 원본](../benchmarks/phase5/geometry.json), [요약](testing/phase5/geometry-performance.json), [브라우저 원본](testing/phase5/browser-evidence.json)을 기준으로 한다. 로컬 Node 26.13.1 / macOS arm64에서 warmup 20회 후 순차 500회 측정했다. 실제 4개 부품의 규격 규칙·검증·canonical 입력·effective 사실 생성 비용을 포함하고, 원문 파일 검증·프로세스 시작·HTTP·DB·WebGL은 제외한다. 실제 mount가 없어 physical collision의 처리량 수치로 해석하지 않는다. 호스트의 다른 작업 부하는 통제하지 않았다.

순수 엔진 **p50 0.373ms / p95 0.747ms / max 2.988ms**. 저장 Revision API 단일 요청 **209.5ms**, 캐시된 Canvas 재진입 첫 렌더 **25.9ms**를 별도로 관찰했다.

브라우저 API 시간은 저장된 실제 8개 부품 견적의 단일 로컬 요청 관찰이며 p95/SLA가 아니다. Canvas 시간은 캐시된 모듈로 다시 진입한 한 번의 첫 렌더 관찰이며 초기 페이지 전체 로딩이나 지속 FPS가 아니다. raw 값·횟수·측정 범위를 구별했고 GPU memory bytes나 60 FPS를 만들어내지 않았다.

## 9. 브라우저 검증과 수정

실제 7개 카탈로그 부품+UserProvided 쿨러의 8개 저장 견적에서 GPU 304 mm / NZXT 한도 410 mm → **106 mm** 여유, 사용자 쿨러 165 mm / 한도 170 mm → **5 mm 잠정 여유**를 확인했다. 폼팩터·두께·RAM·장착점 자료가 부족하면 잠정 또는 Unknown이다. 케이스 GPU baseline이 없는 전면 radiator 가정도 Unknown이다. 전체 PC가 검증됐다고 표시하지 않는다.

1440/900/390px overflow, 실제 PNG, 다크 테마, 2D 전환, 회전·확대·reset, 분해도·숨김의 hash/요청 불변, JSON export, WebGL 불가/context loss/retry, 모드 재진입·리소스 해제, 원본 Revision 전체 JSON 보존을 확인했다. [화면과 원본 목록](testing/phase5/README.md)을 참고한다.

중간 검증에서 React가 canvas host를 fallback 요소로 재사용할 때 정리 코드의 `replaceChildren`이 새 안내 내용을 지우는 문제를 발견해, 소유한 canvas만 제거하도록 수정했다. renderer 내부 texture는 renderer.dispose 후에 해제되므로 그 이후 카운터를 확인한다. 사용자 쿨러의 effective 필드도 보고서·규격표에서 UserProvided로 보존하고, 비어 있는 근거를 Verified로 집계하지 않게 했다. 중간 실패는 최종 성공에 합산하지 않았다. 전체 회귀 실행의 의도적인 WebGL 차단 로그는 장애 주입의 예상 출력이다. 최종 Assembly 재검증에서는 context 사전 감지로 이 생성 오류 로그도 피하고 2D 규격표로 전환했다.

## 10. Blender GPU 조사

보존된 공식 CC0 archive의 원본 checksum·사용 조건을 확인하고 **438,671개 제출**을 read-only scan했다. 비CPU scene row는 **645,687개**이며 제출 수와 분모가 다르다. backend는 CUDA/OPTIX/OPENCL/HIP/METAL/ONEAPI다. Blender 4.3.0 / Windows / monster 조건은 **11,279 scene row**, script 3.1.1 **11,236개**, 3.1.2 **43개**다. metric은 원문의 `samples_per_minute`, 단위는 samples/min이다. legacy shape 11,044개는 조사 parser 범위 밖이다.

기존 19개 실제 GPU의 정확한 보드 제품명과 일치한 장치는 **0개**다. compute device 이름으로 AIB, 메모리 변형, PCB Revision을 확인할 수 없으며 fuzzy matching으로 임의 배정하지 않았다. 따라서 신뢰할 수 있는 실제 SKU 연결·GPU backend 조건 분리·검증 경로를 확보한 것으로 간주하지 않고 **GPU 성능 프로파일은 Unsupported**로 유지한다. CPU parser/profile/domain은 바꾸지 않았다. 게임 FPS를 생성하지 않았다. [원본 조사 결과](testing/phase5/gpu-investigation.json)에 장치명·버전·backend·unit·제출 예제와 추가 지원 조건을 기록했다.

## 11. 남은 출시 제약

- 97개 전체의 개별 사양·정확 MPN/PCB Revision·BIOS·커넥터·슬롯·장착점 검증 미완료. 이번 공식 검증은 일부 부품의 일부 필드다.
- 실데이터의 상세 geometry·실제 installation transform·완전한 3D collision·arbitrary-angle OBB·제조 공차·cable bend·정밀 mesh·열/CFD 미완료. 근사 엔진의 합격을 구매·조립 보증으로 해석할 수 없다.
- GPU 성능, 게임 FPS, 전체 시스템 성능 예측, 독립 lab 검증 미지원. CPU는 기존 제한된 실측 domain만 지원한다.
- 사용자 입력 가격 유지. 실시간 가격·재고 공급/배송·세금 확인 미완료.
- 운영 인증·소유권·공개 공유·운영 배포 미완료. 기존 로컬 dev/test 경계 유지.
- Geometry import는 단일 writer이며 분산 조정·자동 수집·운영 복구 SLA가 없다. 공개 데이터 사용권·운영 보안·백업·원격 CI·실제 조립 검증을 추가로 확보해야 한다.
