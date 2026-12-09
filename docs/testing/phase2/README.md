# Phase 2 브라우저 검증 자료

최종 실행: 2026-11-26 KST. 실제 Playwright Chromium → Next → Spring → PostgreSQL → TS engine. 브라우저 15개 테스트 PASS. 테스트 DB는 개발 견적과 분리된 simbly_e2e다. 구현·검사·한계는 [Phase 2 보고](../../PHASE_2_REPORT.md).

## 보존한 캡처

- [Landing desktop](landing-desktop.png)
- [Studio desktop · 1440×1000](studio-desktop.png)
- [Studio tablet · 834×1112](studio-tablet.png)
- [Studio mobile · 390×844](studio-mobile.png)
- [Studio dark · 오류와 실제 규격 근거](studio-dark.png)

PNG는 full-page 캡처다. 실제 화면의 고정 하단 알림이 캡처의 viewport 아래쪽 위치에 표시된다. 자동 overflow 검사와 PNG 시각 검토를 함께 수행했다. 실제 모바일 기기·Firefox/WebKit·스크린리더 전수 검증은 하지 않았다.

## 측정 원본

[화면 폭·초기 표시·교체·요청 수](browser-metrics.json) · [검색/평가/반복 변경/비교 샘플과 실제 색상 토큰](api-metrics.json).

현재 19개 Fixture, 로컬 dev 환경에서 측정했다. 각 5회 warm sequential API sample과 10회 교대 평가이며, 운영 성능·대형 catalog benchmark가 아니다. 초기 표시 922ms, selector 포함 교체 504ms. API median 검색 3ms / 평가 124ms / 비교 125ms. 서버 부하·다른 기기의 성능은 확인하지 않았다.
