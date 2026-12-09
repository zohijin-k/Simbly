# ADR-0004 — Phase 1 실행 스택과 Fixture vertical slice

상태: accepted for local development · 날짜: 2026-11-25 KST

## 배경

Phase 0의 기술 표는 실행 검증 전 후보다. 이번 요청은 서버 저장·Revision·Branch·diff·실제 E2E를 Phase 1에 요구해 Phase 0의 단계 배치보다 우선한다. Node 26.13.1·Java 27·Maven 3.10.0과 기존 Spring 3.5.16/Flyway/PostgreSQL 의존성 캐시를 발견했다. Docker·PostgreSQL CLI는 PATH에 없었다.

## 결정

- Next 16.4.6 / React 19.3.0 / TypeScript 5.9.3, Node 26.13.1을 고정한다. npm lockfile을 포함한다. API는 Spring Boot **3.5.16**, Java **21 bytecode**로 컴파일하고 최종 실행·검증은 추가 발견한 **Temurin 21.0.12.1**을 사용한다. Maven은 3.10.0으로 검증한다. 초기 JDK 27 실험 후, [Boot 3.5 공식 지원 범위](https://docs.spring.io/spring-boot/3.5/system-requirements.html)에 맞춰 `java-env.sh`로 Java 21을 선택한다.
- Boot 4.2 / PostgreSQL 18 후보 대신 이미 확보된 안정 계열 의존성으로 작은 통합 조합을 먼저 검증한다. 후보 조합이 실패했다고 주장하는 결정이 아니다. 4.x 전환 자체는 이번 제품 기능 검증에 필요하지 않다. Boot BOM이 관리하는 의존성을 사용한다.
- DB는 **실제 PostgreSQL 17.11**이다. Zonky embedded-postgres 2.2.2 + binaries BOM 17.11.0으로 개발 환경·임시 테스트 서버를 실행한다. 인메모리 DB나 PostgreSQL 모사 라이브러리가 아니다. 개발 DB는 `.runtime/postgres`에 지속 보관하고 테스트는 별도 임시 cluster, E2E는 `simbly_e2e` DB를 사용한다. 기존 외부 PostgreSQL로 대체할 수 있다. 개발 launcher의 trust 인증은 loopback에만 허용하며 공개 운영용이 아니다.
- JPA 후보 대신 Spring JDBC와 `@Transactional`로 snapshot insert·설치 항목 insert·head 갱신을 명시한다. 작은 append-only 관계 모델에서 ORM의 dirty checking이 필요 없고, SQL 제약·행 잠금·snapshot immutability를 직접 검증하기 쉽다. Flyway가 migration을 관리한다.
- TS 참조 core를 UI 코드와 분리하고 서버에서도 **고정 Node 실행 파일 + CLI 경로 + JSON stdin/stdout**로 호출한다. 동시 실행 2개, 입력 request 상한, 출력 256 KiB, 실행 8초 제한을 둔다. 별도 엔진 HTTP 서비스나 규칙의 Java 재구현을 추가하지 않는다. 서버가 catalog/price snapshot을 resolve한 후 평가한다.
- 저장된 호환성 평가는 **개발 Fixture 한정 참조 결과**다. Phase 0의 Rust native/WASM conformance 및 공개 계정 저장 게이트는 유지한다. 초기 8개 규칙과 추가 PSU 권고만 실행하며 BIOS·connector·topology·복합 geometry를 지원한다고 표시하지 않는다.
- 가격은 decimal string KRW, 길이는 µm, 전력은 mW, 용량은 bytes다. UI mm/W와 입력 정규화가 연결된다. 손실 없는 BigInt 계산을 사용한다. API schemaVersion은 1.0.0이며 기존 `/api/v1/catalog`, `/evaluations`, `/builds`와 revision/branch 경로를 유지한다.
- Tailwind/Zustand/Query는 후보에서 보류한다. 작은 Studio에 plain CSS·React state·fetch·IndexedDB만으로 필요한 흐름을 검증할 수 있다. Web Worker 기반 브라우저 엔진 preview는 도입하지 않고 서버 평가를 사용한다. AbortController로 이전 입력의 응답을 무효화한다.
- 게스트 IndexedDB는 초안을 복구하고 PostgreSQL은 저장된 build/revision/branch를 보관한다. 인증·동기화·공유는 미구현이다. API와 web은 loopback 전용, dev/test만 실행하며 다른 API profile은 시작을 거부하고 Security는 deny-all이다. 운영 배포는 하지 않는다.

## 대안·대가

Docker/Compose 전용 환경은 이 기기에 실행 도구가 없고 이번 단계에 필수이지 않다. SQLite/H2는 PostgreSQL의 FK/JSONB/지연 제약을 검증하지 못해 채택하지 않는다. 모든 규칙의 Java 복제는 conformance 부담을 늘려 제외한다. Node CLI는 process 시작 비용이 있고 큰 catalog나 높은 동시성에 적합한지 측정하지 않았다. embedded launcher의 플랫폼별 바이너리와 실행 권한에 의존하며 macOS ARM에서 resolver의 x64 fallback 경고가 관찰됐다(실제 서버는 arm64라고 보고). Linux/Windows 실행은 이 기기에서 검증하지 않았다.

## 검증·재검토

명령·실제 통과 결과는 [Phase 1 보고](../PHASE_1_REPORT.md)에 기록한다. 4.x/다른 DB major 전환, 운영 인증, native/WASM 교체, 다중 인스턴스, CLI 성능 변경은 별도 검증·ADR로 결정한다. Phase 0 문서는 역사적 설계 기준으로 유지한다.
