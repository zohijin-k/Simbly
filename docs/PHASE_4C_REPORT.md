# Phase 4C — What-if Simulation Integration

2026-11-26 KST. 기존 Studio·Branch·Revision UI를 확장했다. 전면 재작성이나 새로운 서비스는 없다.

상단 catalog selector로 Fixture/real을 분리한다. 전환할 때 기존 초안은 기존 shelf에 보관하고 새 구성을 시작한다. real의 각 행에는 직접 가격/보유 여부를 입력한다. source가 부족한 쿨러는 사용자 등록으로 추가한다. 일반 사용자 화면은 실제 부품/미검증/가격 미확보/보유 0원/Unknown을 구분하고 기술 상세는 field provenance panel에 둔다.

Simulation은 실제로 지원되는 Blender CPU만 선택할 수 있다. 선택 장치·single scene throughput·observed range·evidence·n·conditions·dataset/method version·source·범위/한계를 표시한다. unsupported GPU/Gaming에는 수치를 채우지 않는다. CPU 단독 결과를 전체 PC 성능으로 부르지 않는다.

기존 저장 → Branch 생성 → 부품 교체 → 가격 입력 → Revision 저장 → 원본/대안 비교 흐름을 사용한다. 저장된 평가액·추가 구매 비용·호환성 및 CPU empirical performance를 비교한다. 동일 dataset/작업/버전/scene/backend/OS/script/time limit와 양쪽 최소 5표본을 확인한다. thread count는 각 CPU의 정규 thread 설정으로 표시하며 CPU간 비교의 하드웨어 차이로 취급한다. 예측하지 않은 전력·FPS 변화는 데이터 부족/Unsupported다. 비용 대비 전체 시스템 성능 비율은 단독 장치 점수와 혼동할 수 있어 제공하지 않는다.

Optimize는 실제 입력 가격 후보와 supported profile로 cost/additionalCost/workloadPerformance/reuse/preference/Pareto를 탐색한다. 현재 CPU가 지원 대상일 때만 UI의 성능 목적을 활성화한다. 가격 없는 후보를 무료로 취급하지 않는다. 보유 부품은 추가 구매에서 제외하지만 현 optimizer의 전체 평가 가격은 여전히 요구한다. 기존 전체 가격 하한은 단일 cost에만 사용하고 새 목적의 pruning에는 사용하지 않는다. exact/exhaustive parity 검사를 추가했다.

Analysis context는 immutable component version·catalog version·user price snapshot·ownership·benchmark version·method version·existing engine/ruleset version·conditions/input hash로 남는다. 저장 Revision을 새 데이터로 자동 덮어쓰지 않는다. 기존 evaluation과 다른 context에서 새로 저장/복원한 평가는 새 Revision이다.

브라우저 통합은 실제 Chromium E2E를 사용한다. 사양 미확인 때문에 v1 Strict는 여전히 데이터 부족이며 Exploratory 결과는 잠정 후보다. 관측된 자동 테스트 결과·화면·원본 Revision 보존과 실제 금액/성능은 [검증 자료](testing/phase4/README.md) 및 [종합 보고](PHASE_4_REPORT.md)에 기록한다. 운영 인증/배포/실시간 가격/게임·GPU 성능은 완료로 취급하지 않는다.

재검토에서는 최적화 profile의 scene checksum·OS·backend·버전·시간·단위를 고정하고 다른 조건의 순위 혼합을 차단했다. 동일 CPU의 스레드 변경은 비교 불가이며 다른 CPU의 정규 스레드 차이만 허용한다. 최신 benchmark pointer를 사용하는 브라우저 시나리오에서 실데이터 Pareto 후보 검사 → 현재 구성 비교 → 새 Branch 저장 → 저장된 가격/보유/성능 version 확인 → 원본 Revision 전체 JSON 일치를 추가 검증한다.
