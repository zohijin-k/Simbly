# Simbly Phase 6 · Production Readiness & Release Engineering

2026-11-26 KST · product candidate **0.2.0-rc.1** · 전체 공개 출시 판정 **Blocked**.
코드·로컬 검증·운영 산출물을 구현했다. 원격 CI, 외부 HTTPS staging, 공개 운영 배포는 하지 않았다.
외부 권한 미확보와 데이터/운영 잔여 조건이 있어 Phase 6의 모든 완료 조건을 달성했다고 보고하지 않는다.

## 1. 실제 구현

실제 스택은 Next16.4.6/React19.3.0, Java21/SpringBoot3.5.16, PostgreSQL17.11,
JDBC/Flyway, 독립 TypeScript 엔진/NodeCLI다. Rust·LLM·Kubernetes·마이크로서비스·브로커를 추가하지 않았다.
[사전 계획과 문제 분류](PHASE_6_PLAN.md)에 구현 전 출시 차단 조건을 기록했다.

- Spring Security OIDC code flow, 서버 세션/CSRF/로그아웃, 서버 소유권 검사.
- Build/Revision/Branch/복원/비교/목록의 교차 계정 접근 차단, 기존 legacy 격리.
- 세션 소유 게스트 견적의 명시적 계정 이전·재시도, 직접 등록 부품의 소유권.
- Revision 고정·가격/보유/다른 Branch를 제외한 읽기 전용 공유·폐기·복제.
- 실제 body/depth/duplicate-key/페이지/요청/탐색/동시 CLI/사용자 quota 제한 및 취소 namespace.
- 동시 가격 관측 삽입 race 수정, 내부 재현 JSON과 외부 입력 파서 제한 분리.
- 실제 백업/별도 DB 복원/실패 마이그레이션 rollback, readiness/요청ID/구조화 로그/운영 메트릭.
- 기존 디자인의 계정·공유·법적/데이터 안내 화면, 다크 대비/모바일 계정 접근 마감.
- 공개 데이터 분리 manifest/publisher/gate, CI/배포설정/runbook/SBOM/checksum 산출.

## 2. 공개 지원 범위와 데이터

[Release Scope](release/RELEASE_SCOPE.md)의 Supported/Limited/Experimental/Unsupported/Development Only와
최종 Ready for Limited Release/Experimental/Blocked/Unsupported 판정을 구분한다.
카탈로그/Builder/가격/Revision/Branch/What-if/제약/Pareto/CPU/공간 표는 내부 제한 배포 범위다.
인증·공유는 설정된 보안 환경에서 검증됐지만 외부 제공자·HTTPS 운영 승인 전 공개 완료가 아니다.

[검증 보고](release/HARDWARE_VERIFICATION.md): 실제 부품97개(CPU24/GPU19/보드11/메모리11/
Storage12/PSU9/Case11/Cooler0), 원래 카탈로그 사양408필드. 별도 공식 리뷰로10 Verified,
332 Unverified,66 Unknown. 보충 공식 관찰15건에는 identity3개와 원래 schema 밖 보드 슬롯2개가
포함된다. 공식 제조사MPN 확인2개, 완전히 검증된 부품0개, 완전 검증한 PC구성0개다.
기존 우선 공간 조사165필드의24 Verified/51 Unverified/90 Unknown·부분 검증9부품은 그대로 보존한다.
범위가 겹치므로 이 수들을 더해 검증 사양 수를 부풀리지 않는다.

모든97부품/408필드와 규칙별 분모·Known/Verified 확보율은 [원본](testing/phase6/data-coverage.json)에 있다.
AMD/Corsair/ASUS 핵심 필드의 원문 SHA/locator/time/version을 기록했다. SSD 페이지의 일반목록
리디렉션과 쿨러429를 검증으로 사용하지 않았다. 쿨러·BIOS·PSU연결·storage mapping 부족을
사용자 주장으로 대체해 실제 PC 검증을 완료하지 않았다. 내부 리뷰는 기존 엔진 데이터를 덮어쓰지 않는다.

## 3. 사용권·생산 데이터 발행

[감사](release/DATA_LICENSING_AUDIT.md), [공개 검토](../datasets/production/source-reviews.json),
[Notices](release/THIRD_PARTY_NOTICES.md), [발행 절차](release/DATA_PUBLICATION.md).
하위 CC BY 저장소만으로 상위 제조사/리테일러/DB/리뷰 권리가 확보되었다고 판단하지 않았다.
역사적 내부 Approved와 공개 승인을 분리했다. 제조사 HTML/사진/매뉴얼/CAD를 공개 패키지에 넣지 않는다.
Blender 보존 공식 ZIP의 CC0원문/원본/선택/집계를 검증했고 라이브 about 조회의402도 기록했다.
라이브 가격 권한/계약은 없다. 시스템 폰트/직접 SVG/규격 박스만 사용한다.

운영 manifest는 **Blocked,0부품**이며 개발 pointer와 분리했다. dry-run은 권한·정확SKU·핵심필드·
원문 SHA·스키마/엔진 검증을 요구하고, publication은 immutable files/lock/history/atomic pointer,
rollback은 원문/승인 재검증을 제공한다. 실제 공개 승인 bundle이 없어 positive publication/import/
rollback acceptance는 실행하지 않았다. 기존 내부 import/rollback 회귀는 통과했다. 공개 판정 없이
서버가 운영 fixture를 제공하거나 정상 준비 상태로 뜨지 않도록 fail-closed 경계를 적용했다.

## 4. CPU/GPU/FPS와 정확성·재현성

CPU는 기존 Blender4.3.0/monster/Windows/CPU/script3.1.1 등 조건별23프로파일·18CPU·2,627측정이다.
matching domain/sample gate만 최적화에 쓴다. median/표본/관측 p10–p90/출처/버전은 제출 분포다.
전체 PC 성능이나 미래 예측 구간이 아니다. Gaming FPS는 근거 측정이 없어 **Unsupported**.

GPU는 공식 CC0아카이브438,671제출을 다시 조사했다. nonCPU scene645,687행, 대상조건11,279행,
정확 보드명 대응0. backend/version/scene 조건을 섞지 않고 AIB/SKU/메모리/PCB를 추측하지 않았다.
따라서 GPU profile도 **Unsupported**. 원본은 [GPU조사](testing/phase6/gpu-investigation.json).

기존 독립 oracle·5 exact 전략·Pareto·제약·예산·잠금·Unknown·시간/취소 검증 유지.
새 성능 목적1개 및 비용/추가비용 복합 목적을3seed에서 exhaustive와 비교했고 nonempty Optimal,
동일 후보/목적값 및 성능 목적 cost-bound 비활성화를 확인했다. 원래315회 측정은 보존했고 새 측정과
합치지 않았다. Revision·catalog·user price snapshot·benchmark/model·constraint/core·geometry
및 평가파라미터 context를 유지한다. 새 데이터 공간 평가는 별도 결과이며 과거 Revision은 불변이다.

## 5. 인증·권한·위협 대응

[Threat model](operations/THREAT_MODEL.md), [ADR0009](adr/0009-production-boundaries-and-oidc.md).
Spring의 OIDC state/nonce/signature/issuer/audience 검증과 세션 ID회전을 사용한다.
비밀번호·이메일을 따로 저장하지 않고 issuer+subject 해시를 소유권에 쓴다. password/MFA/계정복구는
선택한 제공자가 담당한다. 비활동30분 세션·HttpOnly/SameSiteLax·배포 Secure cookie·logout 적용.
운영자 제공자/국외이전/HTTPS 검토는 미완료다. 로컬 fixture issuer는 시험 도구이며 배포하지 않는다.

모든 private service 경로에서 owner를 검사하고 타 계정은404다. 게스트 identity는 서버 세션에만
발행한다. body에서 ownerID를 받지 않는다. 계정 이전은 transaction/lock으로 멱등적이다.
기존 legacy 견적/소유권 없는 직접 등록 부품을 첫 사용자에게 자동 배정하지 않는다.
공유는256-bit capability의 hash만 저장하고 특정Revision/30일 만료/매요청 폐기를 검사한다.
사용자 가격·보유여부·workspace·다른Branch/이력은 공개하지 않는다. 복제는 새 owner의 견적/쿨러다.

API는 실제256KiB(청크 포함), JSONdepth48/string32KiB/number128/중복키/참조/타입/Origin/CSRF를
검사한다. 공개 admin은 거부한다. 탐색3s/100k노드/3결과/500부품/200가격·CLI2개·owner당분당
게스트6/계정20회, 일반HTTP240/min source bucket을 적용했다. loopback proxy 뒤 source quota는
실질적인 instance 전역 제한이며 실제 클라이언트IP별 분산 quota라고 주장하지 않는다.

보안 검사는 비회원 private 접근, 타계정 Build/Branch/복원/컴포넌트, admin, JSON, body/chunked,
CSRF, quota/Retry-After, 세션 무효화, 공유폐기/복제, metrics권한, 원본 보존을 포함한다.
의존성은 npm감사0건, Maven초기7매칭 패치 후 WebMVC6.2.19의2권고가 남는다.
[공식 조건 및 평가](release/DEPENDENCY_REVIEW.md): 앱에 SSE view fragments/XsltView가 없어
조건부 not_affected이며 기능부재 테스트/평가 만료일이 있다. Maven advisory0건이라고 쓰지 않는다.
프레임워크 지원계열 검토와 실제 침투테스트는 별도 잔여 작업이다.

## 6. 품질·접근성·성능·부하

생산 Next standalone + 실제 Chromium + Spring/PostgreSQL로 측정했다. 기존 디자인을 유지하고
다크 전환 중 버튼 대비와 모바일에 숨겨진 계정 버튼을 수정했다. [axe/키보드/폭 결과](testing/phase6/accessibility.json),
1440/900/390 PNG와 dark PNG를 보관한다. 자동검사0위반은 전체 접근성 완료가 아니며 incomplete
항목, 수동 스크린리더/터치 실기기/다른 브라우저 미실행을 별도로 기록한다. 기존 Assembly의 텍스트
규격표/2D fallback·키보드/장애 회귀를 유지했다.

실측 원본: [browser/API](testing/phase6/performance.json), [mixed load](testing/phase6/load.json),
[요약](testing/phase6/performance-summary.json). LCP/CLS/JS전송량은 단일 로컬 관찰이다.
검색24회씩 동시1/4/8, 8부품견적 생성8회/Revision8회 동시4, 호환12회·CPU8회 동시4,
공유24회 동시8, 최적화4회 동시4를 실행했다. 청크 body초과413을 확인했다.
최적화/일반조회 처리 특성과 엔진 pool을 구분하며 max users/SLA로 환산하지 않는다.
상세 실제 수치는 요약JSON을 기준으로 한다. 테스트 quota1000/min은 측정 환경 설정이며 운영 기본은240다.

초기 실패와 수정 후 원본도 별도 보관했다. 프런트 전환효과 수정 전후를 서비스 속도 향상으로
주장하지 않는다. 초기부하/기기/네트워크 통제를 하지 않았으며 대표 field INP, 지속3D frame time,
전체SQL query latency, 대규모 메모리/장치검증은 미실행이다. 근거 없는 캐시를 추가하지 않았다.

## 7. DB·복구·CI·배포

[복구runbook](operations/RECOVERY_RUNBOOK.md): 14 application table을 repeatable-read로 export,
SHA/Flyway checksum/빈 대상 검사 후 별도DB에 한transaction으로 복원했다. 모든14테이블 rowJSON을
비교하고 nonempty/corrupt 복원을 거부했다. 실패마이그레이션은 별도DB에서 실제rollback 확인.
[복구실측](testing/phase6/recovery.json)은 작은 로컬 테스트시간이며 운영RTO/RPO가 아니다.
운영 백업 스케줄/보존/암호화/물리 개인정보 삭제는 아직 실행 중인 기능이 아니다.

[CI설정](../.github/workflows/ci.yml)은 로컬에 작성한 workflow다. 공급된 폴더는 Git저장소가 아니고
remote가 없어 **원격실행 없음**. 로컬 성공과 GitHub Actions 성공을 혼동하지 않는다.
Node/npm/Java/Maven을 고정하고 의존성감사/SBOM/manifest/DB/전체브라우저 검사를 연결했다.
실패 시 후보패키지가 생성되지 않으며 배포 job은 없다. 승인 파일을 자동으로 만들어 gate를 열지 않는다.

[배포구성](operations/DEPLOYMENT.md), [관측](operations/MONITORING.md): 단일host/관리형후보,
loopback Node/JVM/Postgres+TLS edge+systemd examples. staging/production 분리, actual engine readiness,
requestID·safe structured logs·request/error/latency/DBprobe/engine/optimization/OIDC/heap metrics.
외부uptime/경보/장기보관/hostresource/importfailure dashboard는 구축 전이다.

Frontend production output, APIJAR, coreJS, migration, blocked production manifest, 배포설정,
SBOM과SHA256 candidate를 생성했다. 약149.8MB였던 APIJAR에서 개발용 내장PostgreSQL
바이너리를 제외한 실제 전후크기는 [패키지실측](testing/phase6/packaging-size.json)에 보관했다. [artifact기록](testing/phase6/release-artifact.json).
권한 미검토 real/raw/fixture/synthetic/testissuer/secret은 패키지에서 제외한다. 이 산출물은 공개
데이터가 없는 내부candidate이며 승인된 production runtime bundle의 positive통합은 아직 미완료다.
원격 HTTPS staging·외부OIDC·실제 배포·운영네트워크검증은 **미실행/Blocked**다.
비용은 compute+DB+disk/backup+egress+domain+OIDC의 미견적 산식만 있다. provider/region/보존/규모를
정하지 않아 허구의 월비용을 쓰지 않았다. 유료리소스 생성/결제/운영변경은0건이다.

## 8. 실제 명령과 증거

기준143제품(90core+30API/DB+23Chromium), prototype7 재실행을 보존했다.
최종 제품160개(92core/data/contracts +42API/DB +23기존Chromium +3보안/품질/부하Chromium),
prototype7을 별도로 실행했다. 최종 성공 여부는 [검증요약](testing/phase6/verification-summary.json) 및 연결한 원본을 따른다.
기존 테스트는 삭제/약화하지 않았고 migration건수 assertion만 추가V6에 맞췄다. 새 테스트는
성능목적 참조비교, 공개gate, 실제소유권/로그인/마이그레이션/공유/자원한도/복구/접근성/부하를 검증한다.

```sh
npm run format:check
npm run lint
npm run typecheck
npm run contracts
npm test
npm run test:api
npm run build
bash scripts/maven.sh -B -f apps/api/pom.xml package -DskipTests
npm run test:secure
npm run test:e2e
npm run data:verify
npm run release:data
python3 scripts/investigate-gpu.py docs/testing/phase6/gpu-investigation.json
node scripts/publish-dataset.mjs dry-run  # expected Blocked / exit2
npm audit --json
npm sbom --sbom-format cyclonedx
bash scripts/maven.sh -B -f apps/api/pom.xml org.cyclonedx:cyclonedx-maven-plugin:2.9.3:makeAggregateBom
node scripts/audit-maven.mjs
node scripts/release-artifact.mjs
node scripts/release-gate.mjs  # expected Blocked / exit1
python3 scripts/validate_phase0.py
node --test scripts/verify_wireframe.cjs
```

중간 실패: 내부 JSON string제한, 동시가격 race, 다크 대비, test설정/selector/Java구문 수정.
브라우저 두 묶음이 같은 trace폴더를 지워 발생한 실행오류는 결과경로/격리DB를 분리하고 순차재실행했다.
성공 테스트에 중간 실패를 합산하지 않는다. Maven의 embedded PostgreSQL native-stream 경고는 기록에
남기고 JUnit결과0실패를 따로 확인했다. 샌드박스/네트워크실패는 허용된 로컬권한으로 재실행했다.

## 9. 남은 출시 차단과 Phase 7 조건

1. 상위 데이터 사용권 공개승인, 정확SKU/BIOS/커넥터/쿨러/storage를 포함한 실제PC 핵심 검증.
2. 승인된 production bundle의 발행/가동/rollback positive통합; 현재manifest는 Blocked.
3. 운영 제공자·domain/TLS·계정/secret·지역·비용 및 배포에 대한 사용자 승인.
4. 실제 원격Git/CI통과와 HTTPS staging 전체 사용자 시나리오/보안/부하/복구 검증.
5. 개인정보 operator/문의처/위탁/국외이전/guest정리/물리삭제/백업보존 정책 구현·법률검토.
6. 외부 모니터링/경보·백업 자동화와 복구연습, 배포환경 성능·접근성 잔여 검증.
7. 조건부 VEX 유효성/프레임워크 지원계열을 재확인하고 공개 gate 전부 충족.

GPU/FPS/실시간가격/정밀CAD장착/케이블간섭/전체시스템예측/임의이력JSONimport/계정동기설정은
미지원 또는 별도후속 범위다. 제한·위험·판정은 [scope](release/RELEASE_SCOPE.md)와
[gate](testing/phase6/release-gate.json)에 명시한다. 이 조건을 해소한 뒤 Phase7 공개 검증으로 진입한다.
