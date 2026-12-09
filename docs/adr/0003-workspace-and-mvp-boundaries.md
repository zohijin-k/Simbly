# ADR-0003 — 작업 공간과 MVP 범위

상태: accepted for planning · 날짜: 2026-11-25 KST

배경: Simbly의 핵심은 직접 설계·분기·비교이며, 성능·가격 데이터를 임의로 만들어 기능을 채우면 제품 철학이 훼손된다.

결정: Studio 내 5개 모드에 공통 workspace와 draft를 유지한다. 게스트 로컬 저장·JSON을 먼저 제공하고 로그인은 계정 저장 시 요청한다. Phase 4 내부 MVP에 What-if/immutable revision/diff와 제약 탐색을 포함한다. 성능 자료가 없으면 비용·부품·규칙 비교와 사양 충족 최소 비용 탐색을 제공하고 FPS/성능 최적화는 Unsupported로 유지한다. 계정·공유·운영 admin·배포는 Phase 6, 단순 geometry는 Phase 5.

대안: landing/쇼핑부터 구현(핵심 실험 가치 지연), 초기 로그인 필수(진입 장벽), 모든 모드 일괄 구현(검증 범위 과대), 가상 FPS(신뢰 훼손).

대가: 처음에는 실데이터와 분석 범위가 좁다. MVP와 public beta를 구분하고 미구현 기능/데이터 부족을 명확히 표시한다. 모든 주요 화면의 IA와 실패 상태는 지금 설계한다.

검증: 게스트 완성·새로고침, 원본 보존 분기, lock·apply 충돌, JSON 복구, unsupported metric 부재. 5명 이상의 핵심 과제 관찰로 범위와 흐름을 재검토한다.
