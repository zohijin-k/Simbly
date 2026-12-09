# Phase 3 검증 자료

2026-11-26 KST. 실제 local Chromium → Next → Spring → PostgreSQL → Node engine을 실행했다. Optimizer 응답·후보 가격·호환성·Branch 저장을 mock하지 않았다.

- [Desktop](optimizer-desktop.png), [Tablet](optimizer-tablet.png), [Mobile](optimizer-mobile.png), [Dark](optimizer-dark.png): 기존 디자인 시스템에서 실제 후보를 반환한 화면이다. 캡처 파일의 page 전체 높이는 스크롤 영역을 포함한다. fixed notification은 캡처 당시 viewport 하단 위치에 나타난다.
- [폭 측정](browser-metrics.json): 1440/900/390px에서 document scrollWidth가 viewport를 넘지 않았다. PNG를 열어 모바일과 다크 테마의 배치·텍스트를 확인했다. 테마 캡처는 CSS transition을 완료한 상태다.
- `tests/e2e/optimizer.spec.ts`: 일부 부품 → GPU 잠금 → 예산/최소 요구 → 실제 탐색 → Unknown 근거 검사 → 현재 구성 비교 → 새 Branch 저장 → 8개 설치와 원본 Revision JSON 불변 확인. Strict 데이터 부족/불가능 예산/실제 0ms deadline/새 견적 저장/반응형/다크를 추가했다.
- `tests/engine-v1.test.mjs`: 5개 exact 전략·독립 수식 oracle, 12개 seed 속성, 20개 adversarial 가격/치수 변형, 전체 Pareto/동률/수량/Unknown/취소/CLI. oracle은 엔진 validator/objective/dominance/pruning을 호출하지 않는다.
- `apps/api/src/test/java/dev/simbly/IntegrationTest.java`: 기존 17개에 optimizer의 authoritative DB resolve·unknown·실행 제한·atomic Branch rollback·process cancellation·확장 Inspector 검사를 추가해 23개다.
- `test-results/e2e-results.json`, `apps/api/target/surefire-reports/`, `.runtime/phase3-*.log`: 실제 실행 로그. 아래 보존한 JSON은 최신 실행에서 복사했다.

제품 검증은 core/contract 47 + API/DB 23 + E2E 18 = 88개다. 기존 제품 59개를 삭제하거나 성공 수를 새로 포장하지 않았다. 새 검증 29개가 늘었고 prototype 7개는 별도다. 테스트 수는 성능/실제 데이터 품질의 증거가 아니다. Phase 0 문서·prototype 검사와 format/lint/type/schema/production build도 별도로 실행했다.

[벤치마크 원본과 환경](../../../benchmarks/phase3/SUMMARY.md)은 core steady-state 실험이며 HTTP latency나 실제 하드웨어 성능이 아니다. 원격 CI·운영 배포·다중 브라우저·운영 규모·전체 접근성 검증은 수행하지 않았다.

보존한 결과: [Phase 2 기준](baseline.json) · [47개 core/contract 원본 로그](core-results.log) · [23개 API/DB 결과](api-results.json) · [18개 Chromium 결과](e2e-results.json) · [도구 검사 원본 출력](checks.json).

추가 회귀: 반복 실행 후 E2E DB가 100개를 넘으면서 기존 UUID 앞 100개 목록이 새 견적을 누락했다. Studio projection을 최근 변경 시각 순으로 제한하도록 수정했다. 별도 임시 DB에서 101개 이상을 실제 생성한 API 테스트와 누적 E2E DB에서 전체 브라우저 시나리오를 검증했다. 기존 저장 자료를 지우거나 테스트 DB를 초기화해 문제를 숨기지 않았다.

[최종 검증 요약과 benchmark 코드 해시](verification-summary.json) · [production build 로그](production-build.log). 테스트용으로 이 작업에서 시작한 DB launcher는 검증 후 정상 종료했으며 `.runtime/postgres`의 저장 데이터는 보존했다.
