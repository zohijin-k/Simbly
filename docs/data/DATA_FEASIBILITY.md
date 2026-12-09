# DATA_FEASIBILITY — 데이터 확보 가능성

상태: 공개 자료 조사 및 확보 계획 · 확인일: 2026-11-25 KST

## 1. 결론과 증거 수준

**개발용 fixture 기반 엔진·UI 개발은 가능하다. 상용 실데이터 카탈로그·지속 가격 피드·재배포 가능한 benchmark dataset은 아직 확보하지 못했다.** 공개 페이지 열람, 자동 수집 허용, 장기 보관, 상용 이용, 가공/모델 학습, 재배포는 각각 별도 권한으로 판단한다. 이 문서는 프로젝트의 보수적 채택 기준이며 개별 데이터의 법적 이용 가능성을 확정하지 않는다.

상태: `observed`는 공개 문서 확인, `permission_pending`은 사용권 증거 미확보, `blocked`는 현재 도입 불가, `approved`는 해당 scope의 권한 증거와 검토가 완료된 경우다. 이번 조사로 approved production source는 생기지 않았다. 권한 문의·신청·유료 계약·외부 수집 작업은 실행하지 않았다.

## 2. 출처별 확인 결과

| ID / 후보 | 실제 확인 | 사용권·결정 | 다음 행동 |
| --- | --- | --- | --- |
| D01 AMD 사양 | [Ryzen 5 7600](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html)에 AM5/DDR5 등 구조화 가능한 정보 존재 | [Copyright/Terms](https://www.amd.com/en/legal/copyright.html)는 상업·공개 목적 복제/배포에 제한을 둔다. permission_pending, 공개 dataset으로 복사하지 않음 | factual field별 수집·보관·재배포 허용 범위 문의/검토. 사진·원문 설명 별도 권리 |
| D02 Intel ARK/사양 | [공식 이용약관](https://www.intel.com/content/www/us/en/legal/terms-of-use.html) 확인 | §4.1.14–17은 무허가 자동 검색·수집/정기 다운로드 등을 제한하며 자료 이용 조건도 별도 존재. 자동 import blocked | 허가된 피드/별도 허가가 없으면 확대 대상 보류 |
| D03 MSI 보드 사양·지원 | [MAG B650 TOMAHAWK WIFI 사양](https://www.msi.com/Motherboard/MAG-B650-TOMAHAWK-WIFI/Specification), [지원/BIOS](https://www.msi.com/Motherboard/MAG-B650-TOMAHAWK-WIFI/support) | 사양은 열람 가능, 재배포 허가는 확인 못함. permission_pending | CPU support·최소 BIOS·board revision의 정확한 대응과 권한 검토 |
| D04 Fractal 케이스 | [Pop Air 제품 페이지](https://www.fractal-design.com/products/cases/pop-series/pop-air/pop-air-rgb-orange-core-tg-clear-tint/) | 치수·구성별 clearance 수집 후보. public dataset 및 사진 권한 미확보 | SKU/variation별 데이터와 전면 radiator 조건 확인, 권한 검토 |
| D05 네이버 가격 | [기존 쇼핑 API 레퍼런스](https://developers.naver.com/docs/serviceapi/search/shopping/shopping.md)는 남아 있으나 [공식 종료 공지](https://developers.naver.com/notice/article/32564), [이관 공지](https://developers.naver.com/notice/article/32530)는 쇼핑 검색의 2026-07-31 종료와 이관 제외를 안내 | 기준일에 기존 API를 신규 가격 공급원으로 채택하지 않음. blocked | 대체 판매자/제휴 피드를 별도 탐색. API HUB가 같은 상품 가격 데이터를 제공한다고 가정하지 않음 |
| D06 국내 판매자 직접 피드/수동 가격 | 계약된 출처 없음. [네이버 약관](https://developers.naver.com/products/terms/)도 결과 데이터 권리 양도를 의미하지 않음 | permission_pending. 수동 입력도 출처/보관권 필요 | 판매처 허가된 CSV·기준일·KRW·세금/배송 scope·과거 snapshot 보관권 확보 |
| D07 OpenBenchmarking / PTS | [Features](https://openbenchmarking.org/features), [PTS 기능](https://www.phoronix-test-suite.com/?k=features)에서 공개 결과 비교·자동 benchmark 확인. legal URL은 403 | PTS 도구 라이선스와 개별 결과·test payload·게임 데이터 권한은 별도. dataset permission_pending | 조건 완전성·결과 재배포·학습·파생 모델 권리 문의. 공개 결과를 일괄 수집하지 않음 |
| D08 TechPowerUp 등 리뷰 | 약관 URL 접근 실패, dataset 허가 미확인 | 이번 MVP dataset으로 미채택 | 리뷰 그래프 수치 전사·이미지 재사용 대신 명시 허가 또는 자체 측정 |
| D09 자체 측정 | 장비·게임·측정 허가·raw logs 없음 | 계획만 존재. 자체 측정도 benchmark software/game의 이용 조건 확인 필요 | 테스트 장비·합법 설치·측정 프로토콜·공개 권리 확보 후 수집 |
| D10 가상 fixture | 저작권 있는 설명/사진/가격을 복사하지 않고 자체 가상 SKU와 입력값 생성 가능 | 개발용으로 구분해 사용. 실제 제품의 구매 판단 자료 아님 | `isFixture=true`, dataset namespace 및 배지 강제 |

원문 접근 실패는 허용 또는 금지의 증거가 아니다. `SOURCES.md`에 관찰 범위·실패·기술 출처를 함께 기록한다. 권한 상태는 자료 정확성의 verificationStatus와 별개다.

## 3. 제한된 카탈로그 확보 계획

제품 범위 후보는 AM5·DDR5·공랭·단일 GPU·단일 M.2 SSD다. 약 34개 목표 SKU는 [제품 정의](../product/PRODUCT_BRIEF.md) 참조. 최신 제품 목록이라는 주장이나 시장 추천이 아니다. 권한과 사양 완전성이 더 나은 플랫폼이 발견되면 근거를 ADR로 남기고 사용자와 핵심 범위 변경을 검토한다.

| 데이터 | 최소 필수 필드 | 공개 전 기준 |
| --- | --- | --- |
| CPU | socket, 지원 chipset 관계/보드 지원 ref, memory generation, iGPU 상태, power 정보 상태 | 공식 식별자와 필드 출처, 누락 상태 기록 |
| Board | socket, CPU support/min BIOS+revision, memory generation/slots/max, form factor, slot topology/conditional disabling, power connectors | 모델별 조건 문서가 없으면 해당 rule Unknown |
| GPU SKU | chip ID, MPN, length/height/thickness, 전력 connector와 limit | chip 공통값을 개별 SKU 치수로 복사 금지 |
| RAM/storage | kit count·capacity·DDR, interface/protocol/key/length, capacity | GB/GiB 및 kit/개별 module 구분 |
| PSU/case/cooler/fan | form factor·치수·지원 sockets/mounts·cables/connector·clearances | 설치 조건과 전원 cable topology 미확인 시 Unknown |
| Price | skuVersion, amount/currency, seller, observedAt, tax/shipping, validity, rights scope | 0=unknown인 upstream 값은 Unknown으로 정규화 |

필수 값은 `unknown`으로 저장 가능하지만 관련 규칙을 통과할 수 없다. 첫 공개 범위는 핵심 필수 규칙이 모두 평가 가능한 완성 구성 3개 이상과 음성 테스트 사례를 확보해야 한다. fixture에서만 성공하는 서비스는 Demo로 표시한다.

## 4. 권한·출처 레코드

```text
SourceRecord: id, url, type(manufacturer/retailer/measurement/community/fixture),
  collectedAt, lastVerifiedAt, contentHash?, documentVersion?, reviewer,
  permissionStatus, permissionEvidenceRef?, termsUrl, termsCheckedAt,
  allowedScopes{collect,store,derive,train,commercial,redistribute},
  retentionLimit?, attributionText?, expiresAt?, revocationProcedure
FieldEvidence: componentVersionId, fieldPath, sourceRecordId, locator,
  verificationStatus(unverified/verified/disputed), verifiedBy?, verifiedAt?
DatasetManifest: datasetId, version, isFixture, schemaVersion,
  sourceRefs[], checksum, publishedAt?, rightsReviewStatus
```

권한은 true/false/unknown의 3상태로 관리한다. unknown은 승인 아님. 증거 파일에 계약/연락처가 있다면 비공개 저장하고 public repo에는 evidence ID만 둔다. 권한 만료·철회는 신규 게시 중지와 사용처 역추적을 일으킨다. 과거 견적 snapshot도 보관권이 있어야 하므로 권한 검토 시 장기 평가 재현 용도를 명시한다. 삭제 요구가 보관 요구보다 우선하면 최소 비식별 메타데이터와 tombstone만 남겨 재현 불가 사유를 표시한다.

## 5. 수입·검증·게시 파이프라인

`허가 확인 → raw staging(보관권 있는 자료만) → 정규화 → schema/unit 검증 → SKU 중복 후보 → field evidence 검토 → regression → publish manifest`

동일 제조사+MPN+region+revision을 기본 중복 key로 삼되, 같은 chip/이름만으로 merge하지 않는다. 물리 치수/connector/판매 region/kit 수량 차이를 보존한다. 게시 작업은 idempotent checksum과 원자적 manifest pointer를 사용한다. 오류 행은 격리하며 이전 production version은 유지한다. 수정·철회는 새로운 version이다.

실제/fixture는 별도 manifest·import namespace를 사용한다. production import는 fixture mixing을 거부하고, 개발 fixture export에는 `dataClass: fixture`를 포함한다. 접근할 수 없는 source를 값으로 메우거나 AI로 사양을 추론하지 않는다.

## 6. 가격 정책과 fallback

초기 KRW 단일 통화, 부품별 manual reference price를 허가된 출처 또는 사용자가 입력한 금액으로 저장할 수 있다. 사용자 금액은 `user supplied/unverified`, 확인일과 판매처 scope를 함께 표시한다. 실제 판매/최저/실시간 가격이라고 부르지 않는다. 초기에 가격 age >7일은 stale로 경고하는 **제품 정책 초안**이며 공급처 계약 유효기간이 더 짧으면 그 제한을 따른다.

재사용 부품은 기존 구매가·현재 참고가·이번 추가 지출을 분리한다. 완전한 총액이 없으면 budget feasibility는 Unknown, 최적화는 가격 확인된 후보에 한정한다. 과거 snapshot 대비 변경 효과와 오늘 재평가한 가격 효과를 별도 모드로 표시한다. 보관 불가인 가격 API는 versioned build 요구와 맞지 않아 도입하지 않는다.

## 7. 성능 데이터 수집·모델 게이트

1. 초기 측정 후보: workload 1개, 고정 game/driver/OS, CPU 2×GPU 3×RAM 1×해상도 2×preset 1, 조건별 3회 반복. **12개 조건 × 3회 = 36 run 목표**이며 확보한 결과는 0건이다. FG/RT/upscaling은 off 조건부터 분리한다.
2. 실행 전 하드웨어, thermal/power setting, 장면·시간·warmup·sampling method·1% low 정의·replay/seed·software versions를 고정한다. raw frame times 공개권과 검증 절차를 확인한다.
3. 36 run으로 모든 조합의 모델을 주장하지 않는다. 초기에는 exact measured lookup만 허용하고 측정 외 입력은 Unsupported다.
4. 예측 모델은 별도 미관측 CPU–GPU pair 평가, source bias, interval calibration을 통과해야 한다. holdout/독립 pair가 부족하면 학습하지 않는다. 상세 기준은 [엔진 명세](../algorithms/ENGINE_SPECIFICATION.md) 참조.

## 8. 데이터 공개 게이트와 엔진 착수 전제

| Gate | 증거 | 현재 상태 | 막는 것 |
| --- | --- | --- | --- |
| DG-1 카탈로그 권한 | field/source별 collect/store/commercial/redistribute 범위, 보관권 | 미확보 | 실제 SKU 데이터 공개 |
| DG-2 사양 완전성 | 3개 이상 완성 구성의 필수 rule evidence·정정 이력 | 미수행 | 구매 판단용 compatible 보장 범위 |
| DG-3 가격 | 허가된 KRW feed/manual 범위·확인일·snapshot 권한 | 미확보 | 최신 가격/실시간 최저가 주장 |
| DG-4 실측 | 조건·raw logs·반복·권한·품질 검사 | 0건 | FPS 표시 |
| DG-5 예측 | 분리 평가·오차·coverage·지원 범위 문서 | 미수행 | FPS 추정·성능 최적화 |

코어 착수 조건은 **정규화 단위, 4상태 SpecValue, JSON 계약, 규칙 평가 상태, fixture manifest, oracle 시나리오, immutable snapshot/diff와 잠금 의미의 확정**이다. 실제 데이터가 없어도 이 계약과 fixture로 correctness를 개발할 수 있다. 성능이 필요한 branch bound·Pareto 축은 모델 계약 확정 뒤에만 연결한다. 개발 착수 가능과 실데이터 출시 가능을 혼동하지 않는다.

## Phase 2 재검토

[2026-11-25 재검토와 데이터 유형별 비용·갱신·Import 경계](PHASE_2_DATA_REVIEW.md)를 추가했다. 공식 조건을 다시 확인했으나 승인된 production source는 여전히 0건이다.

## Phase 3 재검토

[2026-11-26 데이터 Gate 현황](PHASE_3_DATA_REVIEW.md): 승인된 실제 source/가격/benchmark는 여전히 0건이다. 독립 엔진의 synthetic 검증과 실제 하드웨어 데이터 확보는 분리한다.
