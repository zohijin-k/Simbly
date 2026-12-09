# Phase 4A — Hardware Data Platform

2026-11-26 KST. 실제 외부 데이터 import·제품 연결은 구현했다. 모든 사양을 제조사에서 검증한 운영 catalog라는 주장은 하지 않는다.

[출처와 이용 조건](data/PHASE_4_SOURCES.md) · [운영 명령/파이프라인](data/PHASE_4_PIPELINES.md) · [source registry](../datasets/source-registry.json) · [current snapshot](../datasets/real/current.json).

PC Builder 원본 2.1.1의 126개 중 개별 사양 URL이 있는 97개를 채택했다. CPU 24, GPU 19, Motherboard 11, Memory 11, Storage 12, PSU 9, Case 11, Cooler 0. 29개는 원출처 불명/범용 AIB 이유로 제외한다. 목표 100개를 채우려고 나머지를 편입하지 않았다. 실데이터 97개는 Real Unverified, 제조사 독립 검증 Real Verified는 0개다. 라이선스 검토와 사양 검증은 서로 다른 상태다.

8분류 구성이 필요하면 쿨러를 사용자가 제품명·소켓·높이로 등록한다. UserProvided 상태를 표시하고 독립 검증으로 승격하지 않는다. 실제 하드웨어 7분류와 사용자 제공 쿨러를 같은 real snapshot에 저장할 수 있다. 기존 Fixture 19개와 real은 섞이지 않으며 혼합 요청을 거부한다. 소켓/DDR/폼팩터/치수/용량은 기존 compatibility engine을 실제로 통과한다. BIOS/커넥터/전력/슬롯 topology 근거 부족은 확장 Unknown이다. 검증된 실제 완성 PC를 보장하는 단계는 아직 아니다.

원본 bytes, upstream commit JSON, CC BY LICENSE, checksum, source version, collectedAt을 보존했다. dry run/스키마·단위 검증/보수적 entity resolution/duplicate detection/충돌 격리/change preview/atomic version publication/history/idempotence/rollback CLI를 제공한다. DB는 migration V4/V5 후 승인/checksum을 검증해 transaction으로 import하고 기존 불변 trigger를 유지한다. 교정은 새 review 버전/원관측/이유/검토자로 기록한다.

정규화 초기 실험 버전과 n2 버전은 둘 다 남기고 n2를 current로 선택했다. freshness를 component에 동적으로 넣으면 같은 원본의 normalized bytes가 날짜에 따라 달라질 수 있어, n2는 freshness를 manifest 보고서에만 기록한다. 과거 실험 버전을 삭제하거나 덮어쓰지 않았다. 현재 품질 보고는 기본 필수 사양 67필드 Unknown, 97개 모두 원본 관찰 후 90일 초과다. 이 수는 확장 엔진 전체의 missing-field 수가 아니다. 실제 원본 중 중복/충돌은 0건이며 테스트에서 중복/충돌을 주입해 별도로 검사한다.

사용자 가격은 원 단위 정수/시각/유형/source/availability로 보존하고 저장 transaction에서 immutable observation으로 삽입한다. 누락=Unknown, 보유=추가 구매 0원, 시스템 평가액=보유 포함 입력 평가액이다. 다른 사용자의 입력을 카탈로그 공유 가격으로 가져오지 않는다. 공급자의 실시간 가격·재고·배송비 adapter는 미확보다. NAVER의 2026년 이관/종료 공지를 확인했으며 예전 endpoint를 현재 사용권으로 간주하지 않았다.

관리 기능은 로컬 CLI와 읽기 전용 품질/메타데이터 API다. source review/correction/import/rollback 공개 HTTP 관리 기능은 없다. 운영 인증·배포는 이번 단계에서 수행하지 않았다. 다중 CLI writer coordination과 상업적 운영 준비는 후속 조건이다.

최종 검증 결과와 구체적인 browser 증거는 [종합 보고](PHASE_4_REPORT.md)와 [검증 자료](testing/phase4/README.md)를 따른다.

재검토에서 import·검증·교정·rollback의 세 사용권 상태 검사를 통일했다. 반복 import/raw 손상/포인터 불일치/유효하지 않은 날짜를 검사하고, rollback 후 기존 버전 재import가 실제로 current를 복구하도록 수정했다. 최초 import history를 보존하고 활성화 이력은 추가 기록한다. 실데이터 부품 수와 원래 n2 snapshot bytes는 바뀌지 않았다.
