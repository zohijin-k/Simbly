# ADR-0002 — 근거·권한·버전과 fixture 경계

상태: accepted for planning · 날짜: 2026-11-25 KST

배경: 공개 사양·가격·benchmark의 존재와 재배포 권리는 다르다. 최신 catalog만 참조하면 과거 build와 branch 비교가 변한다.

결정: SKU와 immutable component version, 필드별 evidence·검증 상태, source별 수집/보관/가공/학습/상용/재배포 권한을 구분한다. unknown permission은 승인 아님. production manifest와 fixture manifest를 분리하고 fixture production import를 거부한다. 견적은 장기 보관권이 확보된 부품/가격 snapshot과 평가 버전을 고정한다. Unknown/Unsupported/N/A를 별도 타입으로 유지한다.

대안: 공개 페이지 일괄 scraping(조건·정정·권리 불확실), 누락값 추론(허위 통과), 최신 FK만 저장(이력 훼손), fixture를 실제 SKU처럼 표시(구매 판단 오도).

대가: dataset 범위와 출시 속도가 제한되고 자료/권한 관리가 필요하다. 과거 snapshot은 권한 철회/삭제 요구와 충돌할 수 있어 도입 전 보관 scope를 확인한다.

검증: import schema/rights gate, source 만료, version re-evaluation, fixture mixing, snapshot immutability 테스트. 실제 승인은 DG-1–5 증거로 별도 기록한다.
