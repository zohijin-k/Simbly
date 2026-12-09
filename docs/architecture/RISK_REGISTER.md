# RISK_REGISTER — 리스크와 대응

상태: 계획·관찰 · 기준일: 2026-11-25 KST

가능성 L/M/H, 영향 L/M/H. 우선도 Critical=출시·정확성·데이터 권한을 직접 막음, High=기능/운영 신뢰에 큰 영향, Medium=완화 가능. 책임 역할은 모두 1인 개발자가 수행할 수 있으며 담당자가 확보됐다는 뜻은 아니다. 매 Phase 종료와 데이터/규칙/배포 변경 시 재검토한다.

| ID | 리스크 / 현재 증거 | 가능성·영향 / 우선도 | 감지·대응·대안 | 책임 / 게이트 |
| --- | --- | --- | --- | --- |
| R01 | 공식 사양 상용 수집·재배포권 미확보. 공개 페이지는 허가 증거 아님 | H·H / Critical | rights matrix와 보관권 확인, 미승인은 staging 격리. 승인 못 받으면 자체 fixture Demo, 공개 SKU 범위 축소 | 데이터 운영 / DG-1 |
| R02 | 연속 가격 피드 없음. 기존 네이버 쇼핑 검색 종료 공지 | H·H / High | API 문서 존재만으로 채택 금지, 판매처 계약/허가된 manual reference, stale·가격 누락 경고. 실시간 최저가 주장 보류 | 데이터 운영 / DG-3 |
| R03 | 조건·권한이 완전한 benchmark 0건 | H·H / Critical | DG-4/5 전 FPS/성능 목적 비활성, exact lookup부터, 자체 측정 비용 산정. 모델 실패 시 수치 없이 지원 범위 공개 | 성능 분석 / DG-4,5 |
| R04 | 알려지지 않은 BIOS/slot/connector를 호환으로 오판 | H·H / Critical | 필드 증거+Unknown 전파, 다중 오류 회귀, unsupported coverage. strict solver는 unknown 제외·제외 수 공개 | 엔진 / INV-05 |
| R05 | 부품 수 증가로 조합 폭발·응답 지연 | H·H / High | nodes/prune/time/memory 계측, propagation/budget/MRV, deadline·cancel·부분 feasible, 전체 최적성 미보장 표시 | 엔진 / Phase 3 |
| R06 | unsafe upper bound/dominance가 최적해 제거 | M·H / Critical | exhaustive differential+pruning ablation, compatibility signature 보존, 입증 안 되면 pruning off | 엔진 / oracle gate |
| R07 | Java–Rust–WASM 통합 복잡도·process overhead | M·H / High | 한 crate·JSON 계약·reference 먼저, native/WASM conformance, bounded process timeout. overhead 실패면 ADR 후 경계 조정 | 아키텍처 / TG-4 |
| R08 | branch가 mutable 객체/최신 catalog를 공유해 원본·과거 훼손 | M·H / Critical | immutable snapshot/hash·version pin·copy-on-write·optimistic head, apply/restore 새 revision | 도메인 / INV-06,10 |
| R09 | schema/단위·JS integer 정밀도 손실 | M·H / High | 정규 단위·decimal string transport·checked arithmetic·TS/Java/Rust round-trip·schema version | 도메인 / TG-3 |
| R10 | 미측정 수치·모델 범위 초과·데이터 누수 | H·H / Critical | pair group split·source lineage·metric 조건 일치·test manifest 고정, unsupported null와 한계 표시 | 성능 분석 / DG-5 |
| R11 | AABB·단순 치수로 실제 모든 간섭을 보증한다고 오해 | H·H / High | 근사 collision Warning, envelope 근거 rule과 구별, unmodeled 목록·2D fallback, cable bend/CFD 제외 | geometry / Phase 5 |
| R12 | 타 사용자 build/job/shared snapshot 노출 | M·H / Critical | 모든 API owner/admin 검사, read-only projection·hashed token·철회·noindex·로그 redaction·IDOR tests | API/보안 / Phase 6 |
| R13 | import 오류/중복/악성 파일이 catalog 오염 | M·H / High | staging/schema/unit/rights/dup/diff, bounded uploads·SSRF 정책, 원자적 manifest publish·audit·rollback | 데이터/API / SC-09 |
| R14 | guest IndexedDB 차단·quota/탭 충돌로 작업 유실 | M·H / High | transaction·저장 상태, 메모리 fallback+JSON export, version conflict copies, multi-tab awareness | Web / SC-05 |
| R15 | async stale evaluation·offline 결과를 최신으로 오인 | M·H / High | requestId/inputHash/version 검사·stale badge·cache scope·re-evaluate | Web / INV-09 |
| R16 | 한 사람이 전 스택·정밀 3D·모델까지 과도한 범위 | H·H / High | MVP/베타 경계·데이터 조건부 기능·단일 crate/monolith·stage gate, 불필요한 서비스/Redis 미도입 | 제품 / 매 Phase |
| R17 | 선택 버전의 실제 peer/build/migration 불일치 | M·H / High | 공식 문서 관찰≠통합 검증. TG-1–4와 exact lock, CI·security patch 정책 | 플랫폼 / Phase 1 |
| R18 | 라이선스/약관 변경·권한 철회와 과거 snapshot 보존 충돌 | M·H / Critical | source terms/evidence/version/expiry 추적, 상용+장기 보관권 선확보. 철회 시 새 import 중지·사용처 추적·필요 데이터 제거/tombstone | 데이터/운영 / DG-1 |
| R19 | 배포비용·job 남용·용량·백업/복원 실패 | M·H / High | user/job CPU limit·queue/lease TTL·budget alert·restore rehearsal·운영 runbook. 유료 연결 전 비용 검토 | 운영 / Phase 6 |
| R20 | 초보자 사용성·밀도/모바일/접근성 실패 | M·M / Medium | 5명 과제 관찰, keyboard·screenreader·축소 레이아웃, technical details는 상세 영역 | 제품/Web / Phase 2,7 |
| R21 | source permission 증거·로그에 개인정보/비밀값 유출 | M·H / High | private evidence storage·public ID only·secret scans·token URL redaction·export allowlist | 운영/보안 / Phase 1,6 |
| R22 | 운영 데이터 정확성 정정 지연 | M·H / High | last verified/stale, correction queue·source priority·disputed 상태, versioned fix와 영향받는 평가 재확인 | 데이터 운영 / Phase 6 |

## 현재 blocker와 진행 가능한 작업

확정 관찰: 저장소 시작 시 비어 있음, 데이터 계약/권한·가격 공급·실측 장비·사용자 검증 미확보, 제품 toolchain 실행 미검증. 공개 구매 판단용 제품 출시는 R01–04/R10/R12/R18 게이트가 닫힌 상태다.

진행 가능: 계약 schema·자체 fixture·unit/oracle·UI·branch/diff·독립 엔진 정확성 검증. 개발용 데이터로 정확성을 증명하는 일과 현실의 하드웨어 결과를 보증하는 일을 구별한다.

## 검토 기록 방식

각 리스크에 `state(open/mitigating/accepted/closed), evidenceRef, lastReviewedAt, residualRisk, nextAction`를 후속 issue/PR에 연결한다. 현재 R01–R22는 open이며 완화 설계가 있다는 이유로 closed 처리하지 않는다. 사용자 결정이 필요한 핵심 제품 정체성·파괴적 작업·유료 계약은 구체적인 영향과 대안을 준비한 뒤 확인한다.
