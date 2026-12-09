# Phase 5 검증 자료

2026-11-26 KST, 로컬 PostgreSQL / Node 26.13.1 / 실제 Playwright Chromium. [전체 보고](../../PHASE_5_REPORT.md), [검증 요약](verification-summary.json).

| 자료 | 내용 |
| --- | --- |
| [baseline API](baseline-api.log), [baseline E2E](baseline-e2e.log), [JSON](baseline-e2e.json) | 개발 전 기존 API/DB 30 + Chromium 20; 기존 core 68·prototype 7도 사전 실행 |
| [core 결과](core-results.log) | 최종 90: 기존 68 + 공간 22 |
| [API 로그](api-results.log), [JUnit XML](api-results.xml) | 최종 기존 API/DB 30; offline Maven package |
| [전체 E2E](e2e-results.log), [JSON](e2e-results.json) | 기존 20 + Assembly 3 = 23 |
| [Assembly 재검증](assembly-e2e-results.log) | 최종 UI/시각 자료 3개 재검증; 전체 합계에 중복 합산하지 않음 |
| [prototype](prototype-results.log) | 별도 7 |
| [통합 데이터](data-verification.log), [Phase 4 보존](phase4-preservation.json) | 97부품·CPU 2,627측정·23프로파일과 Geometry 검증 |
| [Geometry 조사](geometry-verification.json), [import](geometry-import.json), [반복 import](geometry-import-repeat.log) | 97개 전수 조사, 우선 필드 24 Verified / 51 Unverified / 90 Unknown |
| [GPU 조사](gpu-investigation.json) | 보존된 CC0 archive 재조사; exact board match 0, Unsupported 유지 |
| [엔진 성능](geometry-performance.json), [500회 원본](../../../benchmarks/phase5/geometry.json) | 순수 엔진, warmup 20 + 측정 500, 파일 IO·HTTP·렌더 제외 |
| [브라우저 원본](browser-evidence.json), [리소스 정리](resource-audits.json) | 실제 저장 8부품, Revision/hash/export 보존, API/Canvas 관찰, 정리 후 geometry·texture 0 |
| [타입](typecheck.log), [lint](lint.log), [format](format.log), [계약](contracts.log), [build](build.log), [Phase 0](phase0-validation.log) | 실행 결과 |

실제 화면: [desktop 2D](assembly-1440.png), [tablet 2D](assembly-900.png), [mobile 2D](assembly-390.png), [desktop 3D](assembly-3d.png), [dark](assembly-dark.png), [WebGL fallback](assembly-fallback.png). PNG를 실제로 열어 렌더·치수·상태·배치 경계를 확인했다. 자동 screenshot 캡처만으로 다중 브라우저나 완전한 접근성·조립 인증을 주장하지 않는다.

3D는 외형 규격과 상징 기호, 배치는 표시 전용이다. 원본 제조사 장착 좌표를 확보하지 않았으므로 기본 실제 견적은 0/8 physical solids이고 전체 collision은 Unknown이다. geometry/material 해제와 renderer.dispose 후 관찰한 카운터는 실제 GPU bytes가 아니다. WebGL 불가를 주입한 생성 실패 로그와 기존 API restart 과정의 일시적 연결 로그는 해당 장애 시나리오의 예상 출력이며 최종 실패로 집계하지 않는다. 중간의 미통과 실행을 최종 통과 합계에 더하지 않았다.
