# Phase 4 — Real Hardware Data & Empirical Performance

기준일 **2026-11-26 KST**. 실제 외부 데이터의 수집/권한 기록/재현 import, 사용자 가격, CPU 실측 분석과 기존 Branch/최적화를 연결했다. 전체 하드웨어의 독립 검증이나 운영 서비스·실시간 가격·게임 성능 모델을 완성했다고 보고하지 않는다. 세부 [4A](PHASE_4A_REPORT.md) / [4B](PHASE_4B_REPORT.md) / [4C](PHASE_4C_REPORT.md), [ADR-0007](adr/0007-phase4-sourced-data-and-empirical-profiles.md)을 참고한다.

기존 Phase 4 구현을 재검토하고 데이터 검증 경계와 실제 후보 저장 검증을 보완했다. 현재 benchmark는 **blender-2026-11-25-cpu-v3 / empirical-scene-1.1.0**이다. 최종 제품 테스트 **118개**와 prototype **7개**의 실행 결과는 [검증 요약](testing/phase4/verification-summary.json)에 있다. 지원 범위를 확장하거나 이전 측정값을 새로 만든 작업은 아니다.

## 1. 실제 확보한 출처

[PC Builder Parts](https://github.com/iBlessi/pc-builder-parts)의 실제 JSON 2.1.1/commit/LICENSE와 [Blender Open Data 공식 snapshot](https://opendata.blender.org/snapshots/) ZIP를 다운로드했다. 모든 원본은 `datasets/raw/`에 보존한다. [download manifest](../datasets/raw/download-manifest.json)는 URL/수집 시각/bytes/SHA-256을 기록한다. 열람 실패를 확보 완료로 처리하지 않았다.

## 2. 이용 조건

PC Builder의 CC BY 4.0 저작자 표시·링크·변경 표시를 유지한다. Blender ZIP 내부 README와 LICENSE.txt에서 CC0를 확인했다. PC Builder의 개별 출처 없는 29개는 편입하지 않았고 리뷰/FPS tier/이미지/제3자 DB를 복제하지 않았다. TechPowerUp 일반 서비스 라이선스는 미계약/Restricted, OpenBenchmarking은 403/Pending Review다. 제조사 사이트를 직접 대량 수집하거나 사진/매뉴얼/DB 재배포권을 확보했다고 주장하지 않는다. 상세 조건과 한국 API 검토는 [출처 문서](data/PHASE_4_SOURCES.md), 상태·시각은 [registry](../datasets/source-registry.json)다.

## 3. 실제 부품 수와 분포

원본 126개 → **97개 Real Unverified**. CPU 24 / GPU 19 / Motherboard 11 / Memory 11 / Storage 12 / PSU 9 / Case 11 / Cooler 0. 독립 제조사 검증 Real Verified는 **0개**다. Fixture 19개와 별도 보존한다. 권장 100개 목표는 미달이며, 수량을 채우기 위해 불확실한 29개를 추가하지 않았다. 쿨러는 UserProvided 등록으로 보완한다.

## 4. Import 결과

현재 `real-pc-2.1.1-n2-f07f8282ff17` snapshot을 실제 import했다. schema/단위/source gate/보수적 entity resolution/duplicate·conflict/dry run/change preview/immutable raw·version manifest/history/rollback을 구현했다. 같은 입력 반복은 idempotent이며 추가/변경/삭제 **0개**다. 실패 전 기존 current pointer 유지, source 미승인 및 schema 오류 rollback을 검사했다. DB는 V4/V5와 transactional seed, immutable trigger/FK를 사용한다. 자세한 명령과 제한은 [운영 문서](data/PHASE_4_PIPELINES.md)다.

재검토에서는 source의 검토·재배포·상용 사용 상태를 모두 확인하고 raw 손상도 반복 import/rollback에서 실패하게 했다. rollback 후 기존 dataset을 다시 import하면 current를 복구하며 최초 history와 별도의 activation event를 남긴다. dry run은 디렉터리도 생성하지 않는다. benchmark v3는 raw/archive/selection/measurements/profiles SHA-256과 catalog/method version을 별도 manifest에 연결하고 모든 immutable 파일을 preflight한 뒤 게시한다. `data:verify`는 원문부터 다시 parse·집계하고 미연결 hardware나 다른 집계를 성공으로 보고하지 않는다.

## 5. 품질과 누락 통계

필드 provenance **341개**, 초기 필수 사양 Unknown **67개**. CPU memoryMax/powerLimit와 GPU 권고 PSU 값이 주된 누락이다. 이 수를 확장 규칙 전체 누락 수로 오인하지 않는다. 원본 관찰일 기준 90일 초과 **97개**이며 자동 최신 인증을 하지 않는다. 실제 원본의 중복/충돌은 0개, 테스트 주입 충돌은 양쪽 격리/수동 검토 상태로 남긴다. exact SKU/MPN/Revision 재검증과 BIOS·커넥터·슬롯 topology는 부족하다. 전체 실제 PC 호환 보장은 미완료다.

## 6. 실제 benchmark 규모

공식 snapshot **438,671개 제출**을 scan했다. parser 범위 밖 legacy shape 11,044개, 선택 조건에 맞는 11,107개 중 exact model 연결 2,665개 원문을 보존했다. thread 조건 mismatch 38개 제외 후 **2,627개 측정 / 23개 profile / 18개 CPU 모델**이다. 중복 ID 0개, 임의 outlier 제거 0%다. 조건 필터와 제거 사유/비율의 분모를 구분한다. [selection manifest](../datasets/raw/blender/selection-manifest.json)와 versioned measurements/profiles를 제공한다.

## 7. 지원 작업과 하드웨어

**Blender 4.3.0 monster, 단일 CPU, Windows, CPU backend, 정상 thread count, 30초**만 지원한다. script 3.1.1/3.1.2는 분리한다. CPU 24개 중 18개가 연결 측정을 가지고, 16개는 script 3.1.1에서 최소 5표본의 비교/최적화 대상이다. GPU 렌더링·다른 OS/scene/version·게임은 Unsupported다. metric은 전체 Blender score가 아닌 단일 장면 samples/min이다.

## 8. 모델 선택

동일 조건의 직접 측정 통계가 있어 empirical profiles를 사용한다. single result=Measured, multiple=Aggregated, 범위 밖=Unsupported다. 미측정 제품용 regression/predictor는 도입하지 않았다. UI와 독립된 pure TypeScript performance API, 파일 IO CLI와 기존 Spring adapter를 사용한다. AI API/LLM은 수집 후 핵심 분석·집계·최적화에 사용하지 않는다.

## 9. Baseline 비교

오프라인 device-group leave-one-hardware-out 16개 CPU 진단에서 global median MAE **54.7915**, RMSE **66.7550**, MAPE **40.9205%**, R² **-0.2566**. Manufacturer median은 MAE **44.4801**, RMSE **56.3317**, MAPE **30.1569%**, R² **0.1052**다. 일부 지표 개선을 신뢰할 수 있는 제품 예측으로 승격하지 않았다. [원본 평가 artifact](../benchmarks/phase4/baseline-evaluation.json)에 fold의 train/test hardware ID와 모든 prediction을 남긴다.

## 10. 실제 평가 결과

동일 장치가 train/test 양쪽에 들어가지 않는다. 고정된 device median 대상의 deterministic LODO이며 같은 원본으로 재현된다. Median AE는 global **38.2269**, manufacturer **49.6749**다. 개선 모델/architecture-level evaluation/독립 lab holdout은 없고 production model은 null이다. 직접 profile의 정확한 집계·버전 분리·소표본·out-of-domain은 unit test로 검증했다. baseline을 서비스 추론에 사용하지 않는다.

## 11. 오차와 불확실성

5표본 이상에 empirical p10/p90을 표시하고 그 미만은 구간을 null로 둔다. 이것은 관측된 제출 분포이며 future prediction interval/confidence interval이 아니다. prediction interval coverage는 미측정/null이다. 메모리/driver/OC/power 상태가 미확인인 커뮤니티 제출을 독립 실측처럼 보장하지 않는다. 정확도 99%·신뢰도 95% 같은 수치를 만들지 않는다. [방법론](data/PERFORMANCE_METHODOLOGY.md)에 의미와 한계를 명시했다.

## 12. 실데이터 최적화

브라우저의 사용자 가격 후보 2개 CPU와 나머지 7분류 구성을 대상으로 추가 구매 비용/CPU throughput Pareto 탐색을 실행했다. 실제 결과는 **Optimal**, complete assignment **2개**, explored nodes **10**, cost bound pruning **0**이다. 잠정 후보는 전체 평가액 **800,000 / 850,000원**, 추가 구매 비용 **700,000 / 750,000원**, CPU 장면 약 **83.822 / 86.234 samples/min**이다. 금액은 테스트 사용자의 입력이며 실제 시세가 아니다. 현재 입력 범위 내 최적성이며 실제 전체 시장의 최적 PC가 아니다. Unknown이 있어 fully verified PC가 아니다. [실제 search JSON](testing/phase4/browser-evidence.json)에 결과·조건·통계를 보존한다.

기존 단일 cost B&B만 비음수 안전 하한을 사용한다. 새 목적에는 임의 bound를 사용하지 않았고 실제 소규모 domain에서 exhaustive와 목적값/Pareto를 비교했다. missing price를 무료로 취급하지 않는다. 보유 부품은 additional cost에서 제외하되 현 optimizer는 전체 평가액을 여전히 요구한다.

## 13. What-if 통합

실데이터 부품 7분류+사용자 쿨러로 8개 구성을 브라우저에서 만들고, 직접 가격/Storage 보유를 입력해 저장했다. Ryzen 5 7600→7600X Branch에서 전체 평가액 **800,000→850,000원**, 추가 구매 **700,000→750,000원**, CPU 중앙값 **83.8222(n=44)→86.2341(n=135)**로 비교했다. 원본 Revision 전체 JSON이 유지된다. catalog/price/ownership/benchmark/method/engine/ruleset/input hash 및 측정 조건을 snapshot/evaluation에 보존한다. 현재 초안의 새 평가와 저장된 Revision 비교를 구분해 표시한다.

## 14. 기존 정확성과 회귀

사전 기준은 core 47 + API 23 + Chromium 18 = 제품 88개, prototype 7개다. 기존 엔진 원본 측정 315회/raw CSV/summary/chart를 다시 쓰지 않았다. 사전 hash와 현재 bytes 일치 테스트를 통과했다. 기존 47개 differential/exhaustive/Pareto/경계 테스트를 그대로 실행한다. migration 개수 기대값만 3→5로 맞추고 기존 불변성·rollback·CAS 조건을 유지했다.

[추가 Phase 3 감사](testing/phase4/audit-phase3.json)에서 9개 dataset × 7개 전략 × 5회 = 315개 raw와 63개 summary의 nearest-rank p50/p95·timeout 비율을 다시 계산해 일치를 확인했다. 당시 warmup 1회/단일 동시 실행/300ms·100000노드/CLI·HTTP·DB 제외 조건을 유지해 해석했다. 과거 엔진 1.0.0 timing을 현재 1.1.0의 새 측정으로 표시하지 않는다.

## 15. 실제 실행 명령과 결과

```sh
npm test
npm run test:api
bash scripts/maven.sh -o -B -f apps/api/pom.xml package
bash scripts/maven.sh -B -f apps/api/pom.xml package -DskipTests
npm run test:e2e
npm run typecheck
npm run lint
npm run format:check
npm run contracts
npm run build
npm run data:dry-run
npm run data:import
npm run data:verify
python3 scripts/extract-blender.py
npm run data:benchmark
npm run data:evaluate
python3 scripts/validate_phase0.py
node --test scripts/verify_wireframe.cjs
```

최종 제품 검사: core/data/contracts **68**, API/DB **30**, Chromium **20**, 합계 **118**. Prototype **7**은 별도다. formatter/lint/type/contracts/production build/data verification/Phase 0 문서 검사를 포함해 [실행 요약](testing/phase4/verification-summary.json)과 원본 결과를 남긴다. API의 최종 30개는 offline Maven `package`에 포함된 test lifecycle에서 통과했다. Maven 캐시 잠금·loopback 접근은 승인된 로컬 실행을 사용했다. 과도기 실패를 최종 성공으로 합산하지 않는다. 이번 재검토는 보존된 원본을 재처리했으며 새 외부 데이터를 다운로드한 것으로 계산하지 않는다.

## 16. 브라우저 검증

실제 Playwright Chromium에서 구성/입력/검사/DB 저장/실측/Branch/교체/성능·가격 비교/최적화와 원본 보존을 검증했다. **1440 / 900 / 390px**에서 새 실데이터 화면을 확인하고 가로 overflow를 검사했다. 실제 PNG를 열어 desktop/mobile의 수치 단위·상태 표시를 점검했다. 기존 다크·장애/오프라인·실제 API process restart 검사를 유지한다. [화면·원본 JSON](testing/phase4/README.md)을 참고한다. 외부 CUA 수동 조작이나 다중 browser 검증은 수행한 것으로 표시하지 않는다.

실데이터 최적화의 첫 Pareto 후보를 검사하고 현재 구성과 **-50,000원** 비교 후 세 번째 Branch로 저장했다. 저장 Revision은 실제 dataClass, v3 benchmark, 전체 평가액 **800,000원**, 보유 Storage 제외 추가 구매 **700,000원**을 유지했다. 초기 원본 Revision 전체 JSON도 그대로다. 이 금액은 브라우저 테스트의 사용자 입력이다.

## 17. 데이터·운영 제약

97개 제품의 제조사 사양을 개별 재검증하지 않았다. MPN/board revision/BIOS/커넥터/topology와 full-system power가 부족하다. 사용자 가격은 시장 관측이 아니고 재고/배송/세금 검증도 부족하다. 일반 제조사 DB/TPU 서비스 계약, OpenBenchmarking 사용권, 한국 live price credentials는 미확보다. import CLI는 단일 writer 운영이며 분산 조정·자동 주기 수집·운영 backup/restore SLA는 없다. raw ZIP 보존 때문에 저장소 용량이 증가한다.

## 18. 미지원 기능

Gaming FPS/전체 PC 성능 예측/GPU rendering profiles/새 하드웨어 외삽/독립 lab validation/실시간 가격·재고/보유 수량 일부만 재사용/정밀 peak·AC·열/대형 catalog 성능/운영 인증·공개 배포/3D·CFD는 미완료다. 학습 모델이 없는 상태에서 예측 모델 완료를 주장하지 않는다. 비용 대비 전체 시스템 성능은 CPU 단독 score와 혼동할 수 있어 제공하지 않는다.

## 19. 알려진 문제와 수정 기록

사용자 쿨러의 Spring proxy 필드 직접 참조를 별도 DB injection으로 수정했다. 기존 단일 가격 UNIQUE 때문에 같은 부품의 새 사용자 관측이 409가 되던 문제는 V5의 reference-only unique index로 해결하고 실제 반복 저장 테스트를 추가했다. 새 ownership metadata에 의한 잠금 비교와 변경 부품 오표시, Fixture catalog 장애 URL 회귀, milli score의 표시 단위를 수정했다. 초기 normalized freshness가 날짜에 의존할 수 있어 n2로 새 버전을 만들고 과거 버전을 보존했다. 남은 제약은 bounded search/자료 부족/provisional 결과/로컬 quote book/관리 인증 부재다. 실패했던 중간 실행은 `.runtime/`에 남아 있으며 최종 검사로 대체해 보고한다.

추가 수정: 일부 경로에서 verification 상태만 검사하던 사용권 gate, 미연결 benchmark를 valid=true로 보고하던 검사, rollback 후 기존 버전 import의 조기 반환, raw 재추출의 무조건 덮어쓰기, benchmark manifest/집계 재현 검증 누락을 보완했다. v3는 device type/source/알려진 driver·memory를 분리한다. 같은 CPU의 스레드 변경은 비교 불가이고 object field 순서는 결과에 영향을 주지 않는다. 최적화는 하나의 scene checksum·버전·OS·backend·script·시간·단위 domain만 사용한다. 현재 측정 수·중앙값·baseline 오차는 이전 v2와 같다.

## 20. Phase 5 진입 조건

실데이터 통합 기반은 실행 가능하다. 구매 확신/일반 운영 단계로 진행하려면 정확한 SKU/MPN/Revision과 확장 호환성 evidence, 최신 사양 재검증·source별 권리 검토, 더 넓고 적법한 benchmark/GPU 매칭, 독립 lab holdout/예측구간 평가, 실제 가격 공급 계약, 사용자별 인증/소유권/보안·백업·복구·원격 CI를 확보해야 한다. 그 전에는 이번의 제한된 CPU 실측·사용자 가격·Unknown 보존 범위를 유지한다.
