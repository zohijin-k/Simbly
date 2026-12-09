# Phase 3 — 데이터 확보 Gate

검토일: 2026-11-26 KST. 저장소·실행 환경에서 승인된 production source/가격 계약/실측 benchmark/이미지/geometry 자산을 새로 확보한 증거는 없다. 확보 건수는 0, benchmark 실측 0건이다. 알고리즘용 synthetic 성능점수와 실행시간 측정은 하드웨어 성능 benchmark 데이터가 아니다.

## 이번 확인

- [AMD 공식 Copyright/Terms](https://www.amd.com/en/legal/copyright.html)를 다시 열람했다. 사이트 이용 조건을 열람한 것이 SKU/spec/사진의 구조화 재배포·장기 snapshot 보관 승인은 아니다.
- [Intel 공식 Terms](https://www.intel.com/content/www/us/en/legal/terms-of-use.html)를 다시 열람했다. 개인/정보 목적의 웹사이트 범위 및 자동 접근 제한이 있는 문서다. 자동 catalog importer를 활성화할 별도 허가를 확보하지 않았다.
- [OpenBenchmarking legal](https://openbenchmarking.org/legal)은 이번에도 403이었다. 도구 오픈소스 라이선스와 결과 데이터 재사용 권한은 분리하며 허가 상태를 추측하지 않는다.
- 판매처/제휴 피드 신청·문의·결제·계약·대량 수집은 하지 않았다. Phase 2의 공급처 후보를 새로 승인된 것으로 승격하지 않는다.

## 데이터 유형과 다음 Gate

| 항목 | 현재 | 갱신 비용/조건 | Phase 4 진입 전 필요한 증거 |
| --- | --- | --- | --- |
| 실제 SKU/사양 사용권 | 미확보 | 계약비·검수 인건비 미산정 | collect/store/derive/redistribute 및 immutable 보관 범위 |
| 가격 공급 | 계약 0 | 주기·단가·보관 기간 미확정 | 판매처 승인, KRW tax/shipping/관찰일, 새 observation version |
| benchmark | 접근/재사용 권한·실측 모두 없음 | 장비/소프트웨어/반복 측정 비용 미산정 | workload/driver/setting/raw data·반복·공개/학습 권한 |
| 이미지 | 사용권 없음 | media kit 계약/자체 촬영 비용 미산정 | 개별 SKU 매칭, 사용 기간·재배포 scope |
| 규격·치수 | 원래 Fixture의 기본 사양만 있음 | BIOS/connector/topology/profile별 검수 비용 미산정 | 출처·개별 version·누락 비율·완성 구성 검증 |
| 갱신 운영 | production importer 없음 | 업데이트 빈도·정정 대응 비용 미산정 | 책임자/만료/철회/새 version 발행 절차 |

추가한 synthetic dataset은 `synthetic-v1-*` version/`syn-*` ID를 사용하고 `datasets/synthetic`에 격리했다. seed/LCG/크기/제약/목적은 manifest에 기록했다. 모든 전력 범위·BIOS 지원·connector count·점수는 직접 작성한 가상 모델이다. 원래 Fixture 19개를 새 사양으로 덮어쓰거나 DB 불변 trigger를 우회하지 않았다.

현재 제품 catalog에는 새 규칙용 데이터가 없어 확장 결과가 Unknown이다. Strict의 InsufficientData를 실제 비호환으로 표현하지 않는다. Exploratory 후보를 완전 검증된 구성으로 표시하지 않는다. 실제 시장 최적 견적·게임별 FPS·실시간 가격·실제 전체 호환성 보장은 미완료다.

DG-1–5는 여전히 닫혀 있다. Phase 4 전 최소 1개의 허가된 benchmark 소스 또는 자체 측정 예산/프로토콜을 확보하고, 불가능하면 사양 충족·가격 비교·fixture 알고리즘 범위만 지원한다고 결정해야 한다. 문서 열람만으로 권한 Gate를 통과시키지 않는다. 기존 계획과 미산정 항목은 [Phase 2 검토](PHASE_2_DATA_REVIEW.md)와 [DATA_FEASIBILITY](DATA_FEASIBILITY.md)를 함께 유지한다.
