# ADR-0007 — 추적 가능한 실제 데이터와 조건별 실측 프로파일

날짜 2026-11-26 KST. 상태: accepted for local sourced-data development. 운영 배포·제조사 사양 검증·게임 성능 모델 승인 아님.

Phase 3의 정확 탐색/불변 Revision/19개 Fixture와 raw 315회 결과를 보존한다. CC BY 4.0 PC Builder의 행별 출처 subset과 CC0 Blender 공식 snapshot을 원본 bytes·checksum·version과 함께 도입한다. 출처의 공개 접근과 서비스 재사용권을 구분하고 Restricted/Pending/Unknown/Prohibited는 외부 import에서 거부한다. Source registry와 field-level provenance는 제품의 검증 상태와 별개다. 원본에 적힌 사실을 정규화한 Known은 제조사 독립 검증을 뜻하지 않으며 품질에 Unverified를 표시한다.

기존 schema 1.0.0에 optional provenance/quality/userPrice/owned/benchmark version/performance 필드를 추가하고 dataClass fixture/real 및 isFixture boolean을 허용한다. 이전 JSON은 유효하며 다시 쓰지 않는다. runtime 및 fixture validator가 양쪽 혼합을 거부한다. 현재 97개 sourced component와 사용자 등록 쿨러를 기존 compatibility engine에 전달한다. 물리 호환성을 전부 확인했다고 표시하지 않는다.

새 서버·Python service·ML framework 없이 TypeScript pure aggregation/inference + 기존 Node CLI/Spring adapter를 사용한다. ZIP의 streaming 선별만 Python 표준 라이브러리로 수행한다. raw bytes는 수정하지 않으며 preprocessing은 재현 가능하다. 측정 조건·버전·scene hash·OS·backend·thread/script/time limit로 그룹을 분리한다. 단독 장면 samples/min은 FPS/시스템 점수가 아니다. 직접 profile과 큰 오차의 device-group baseline 진단만 제공하고 production extrapolation model은 도입하지 않는다.

전체 평가액과 추가 구매 비용을 분리한다. 소유 여부가 전체 시스템 가치를 0으로 바꾸지 않는다. 현재 optimizer는 전체 가격 자료가 있는 후보만 순위를 제공한다. 새 additionalCost와 workloadPerformance 목적에 비용 B&B를 적용하지 않는다. 기존 단일 비용 목적만 비음수 안전 하한을 유지한다. Pareto는 완성 구성에서만 계산한다. 새 목적도 작은 실제 domain에서 exhaustive와 비교한다.

Catalog/version 관리·source review·correction은 로컬 CLI다. 권한 없는 공개 admin 배포는 하지 않는다. user price/owned metadata는 저장 transaction에 immutable observation과 함께 보존하고 catalog의 공유 reference price로 승격하지 않는다. 평가 결과는 저장 Revision에 dataset/method/conditions와 함께 보존한다. 새 데이터 평가와 과거 저장 결과를 구분한다.

대안: 전체 126개 무조건 편입, generic GPU chip과 AIB 통합, Blender 점수의 FPS 변환, fake price=0, 복잡한 regression 자동 배포를 거부했다. 대가: catalog 100개 목표 미달, GPU/게임/다중 workload 미지원, 최신 제조사 검증 부족, 최적화 가격 후보가 사용자 입력 범위로 좁다. 재검토 조건은 권한이 명확한 추가 자료·정확한 SKU·확장 호환성 evidence·GPU 매칭·독립 평가와 coverage 확보다.

재검토 보완(2026-11-26 KST): 데이터 경계의 세 사용권 상태, raw·normalized checksum과 hardware 매칭을 공통 검사한다. 집계 key에 device type/source/제공된 driver·memory 조건을 추가하므로 이전 데이터를 덮어쓰지 않고 benchmark v3/method 1.1.0을 발행했다. 새 manifest는 원문에서 profile까지의 재현을 검증한다. 같은 CPU의 thread 변경은 별도 조건이고, optimizer는 지정된 단일 workload domain만 사용한다. 아키텍처·저장 Revision 불변성·미측정 외삽 금지 결정은 유지한다.
