# Phase 2 — 데이터 확보 및 Import 경계 재검토

확인일: 2026-11-25 KST. 실제 SKU·가격·benchmark·사진·geometry 확보 건수는 모두 0이다. 열람 가능한 자료를 상용 재배포 허가로 해석하지 않는다. 문의·계정 신청·계약·제품 데이터 수집은 하지 않았다.

## 공식 출처 재확인

- [AMD Copyright/Terms](https://www.amd.com/en/legal/copyright.html): 개인·정보 목적 자료 이용과 상업/공개 복제·배포의 제한을 확인했다. 기존 permission_pending 유지.
- [Intel Terms](https://www.intel.com/content/www/us/en/legal/terms-of-use.html): 무허가 자동 검색·자료 mining·정기 다운로드 제한을 확인했다. 자동 import 채택 보류. 일반 문서 열람과 별도 데이터 라이선스를 구분한다.
- [Amazon Creators API 소개](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/introduction): 제휴 참여·신청·자격 조건이 있는 카탈로그 접근 후보다. [PA-API 종료 안내](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/paapiv5-deprecation)는 기존 PA-API 5 대신 Creators API로의 이전을 명시한다. 오래된 PA-API 예제로 신규 피드를 설계하지 않는다. [지역별 라이선스 안내](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/license-agreement)를 확인했으며, 보관·불변 snapshot·이미지·재배포 조건 검토와 계약은 미완료다. 승인된 가격 공급원이 아니다.
- [OpenBenchmarking legal](https://openbenchmarking.org/legal): 이번에도 403으로 원문을 확인하지 못했다. 공개 결과·도구 오픈소스 라이선스만으로 데이터 재배포를 승인하지 않는다.

이 기록은 접근과 조항 관찰 결과이며 법적 이용 가능성의 확정이 아니다. 기존 [DATA_FEASIBILITY](DATA_FEASIBILITY.md)의 DG-1–5는 그대로 미충족이다.

## 데이터 유형별 확보 계획

| 유형 | 접근 가능성 / 권한 | 품질·누락 | 확보 비용 | 갱신·대체 전략 |
| --- | --- | --- | --- | --- |
| Manufacturer Specification | 공식 페이지 열람 가능, 상용 구조화 재배포 미승인 | SKU별 BIOS/조건부 clearance/connector/검증일 필요 | 라이선스 견적 미확보, 수작업 검토 인건비 미산정 | 허가된 CSV/피드 → 필드 근거 검토 → 새 immutable version. 현재 자체 Fixture |
| Product SKU | 제조사 MPN은 확인 후보, DB 전체 이용권 없음 | region/revision/kit/칩셋과 판매 SKU 구별 필요 | 계약·정규화 비용 미산정 | 제조사/판매처가 허가한 식별자 feed. chip family로 merge하지 않음 |
| Price Observation | 국내 계약 공급처 없음. Amazon은 신청 조건 있는 후보 | 통화·세금·배송·관찰 시각·장기 보관 범위 필요 | API/제휴 비용·자격 미확정 | 허가된 판매자 CSV, 관찰마다 append. 현재 Fixture KRW; 누락 시 부분합 |
| Benchmark Result | 공개 결과 열람 후보, 데이터 사용권·자체 실측 없음 | 게임/드라이버/설정/반복·raw frame time 없음 | 장비·소프트웨어·운영 비용 견적 없음 | 허가된 자체 측정부터. 현재 FPS 표시하지 않음 |
| Component Image | 공개 사진은 존재, 재사용 허가 없음 | SKU와 이미지 매칭·권리·해상도 필요 | 별도 라이선스/촬영비 미산정 | 허가된 media kit 또는 자체 촬영. 현재 제품 사진 대신 UI category glyph |
| Geometry Data | 공식 치수 일부 존재, geometry 자산 권한 없음 | 장착점·간섭 조건·메시 정확도 없음 | CAD/모델링·검증비 미산정 | 허가된 치수 기반 검증부터. 현재 정밀 3D 미지원 |

0원이라고 추정한 항목은 없다. 계약 비용을 조사하지 못한 경우 미산정으로 남겼다.

## 현재 실행 가능한 import 계약

`datasets/schemas/contracts.schema.json`의 Dataset/Component/SpecValue/PriceObservation/DataSource가 입력 계약이고 `scripts/validate-fixtures.mjs`의 `validateDataset(dataset)`가 검증 함수다. DB seed는 이 validator 실행 성공 후 transaction 안에서 immutable ID/version/source를 insert한다. 동일 version 내용 변경은 거부한다. manifest checksum도 검사한다.

검증 범위: schema version, Fixture namespace, category·MPN·version identity, source/evidence 참조, 단위 정수·precision, RAM kit 일관성, price 참조·중복, scenario slot 연결. 실데이터가 Fixture namespace에 섞이면 거부한다. 기존 계약 테스트가 이 실패 조건을 실제 검사한다.

**Production importer는 활성화하지 않았다.** 현재 schema의 `isFixture: true`와 `dataClass: fixture` 및 DB CHECK가 이를 의도적으로 차단한다. 실데이터 교체는 다음의 구체적인 migration이 필요하다.

1. 승인된 SourceRecord(권한 scope·근거 ID·기간·reviewer)와 field evidence 레코드 추가.
2. production용 새 schema/manifest namespace 및 권리 gate validator, fixture와 분리된 staging command.
3. SKU 정규화·누락 필드와 검증 근거 확인, core conformance 회귀 검사.
4. 원자적 catalog version 게시 및 과거 snapshot 보관권 검토. 실패 시 이전 버전 유지.

지금 생산 데이터 importer가 존재한다고 표현하지 않는다. Phase 2는 현 검증 함수·schema·seed 경계를 확인하고 무승인 데이터 유입을 막는 상태를 유지한다.
