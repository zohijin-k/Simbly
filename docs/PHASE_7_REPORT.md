# Simbly Phase 7 · Release Gate Resolution & Flagship Release

2026-11-26 KST · **0.2.0-rc.3 · Release Candidate · 공개 출시 Blocked**.
권한 없이 수행 가능한 코드/데이터 감사·로컬 검증·패키징·포트폴리오 자료를 진행했다.
Phase 7 전체 공개 출시 조건을 완료했다고 보고하지 않는다. 실제 공개 배포와 공개 서비스 URL은 없다.

## 1. 후보 감사와 실제 변경

Phase 0–6 보고, Phase 6 verification-summary, 기존 README/ADR/위협모델/CI/배포/사용권 문서와
실제 엔진·API·화면을 검토했다. rc.1은 SHA256
`550c0b09a20f9aefb9c315882ff2e353ecda71b69cdd5e07096904b2559734a8`, 46,234,062 bytes,
2,691개 체크섬 파일을 재검증했다. 기존 아카이브를 덮어쓰지 않았다. 중간 rc.2도 봉인해 보존했고, 최종 게이트에 runtime/product/dependency-support 수락을 명시한 rc.3을 별도 생성했다.

- rc 경로 재사용을 거부하는 immutable tar/sidecar/full-file checksum 패키징과 소스 fingerprint.
- 실제 아카이브와 현재 소스를 매번 확인하고, 로컬/CI/배포 증거를 해당 후보에 연결하는 게이트.
- 공개 발행에 모든 Known 필드의 정확 버전/근거, 중복·realpath 검사, 출처의 명시적 수정/재배포/상용 리뷰,
  실제 완성 구성 제약 평가를 추가했다. 공개 가격은 별도 clearance 없이 허용하지 않는다.
- 실제 OIDC filter chain에 issuer/audience/만료/nonce/state/signature 거부와 redirect 검사를 추가했다.
- Assembly hover 대비, 분류 텍스트 대비, 완성도 도식의 ARIA 역할을 수정했다. 기존 디자인을 유지했다.
- 새 화면·보안·복구 증거를 Phase 7 경로로 분리하고 실제 캡처/기술 문서/시연 스크립트를 작성했다.

새 버전은 패키징 버전이며 API artifact는 0.1.0, core simbly-1.1.0, constraints-1.0.0,
geometry engine geometry-1.0.0/rules spatial-1.0.0이다. 실제 Git commit은 없다.
소스 fingerprint를 Git SHA라고 표시하지 않는다.

rc.3 아카이브: `.runtime/releases/simbly-0.2.0-rc.3.tar.gz`, **46,402,376 bytes / 2,689 checked files**.
SHA256 `636b9829a08583142ecd2bbfeae256fc3cf406dff72367df8aa72a1fc402fb2a`.
Source fingerprint `727ae8e4ace7e2e0f07afbf836a4a8f29cb62566d037903310f9426a422e20b8`.
포함 메타데이터는 [후보 기록](release/RELEASE_CANDIDATE.md)에 정리했다.
패키지 디렉터리에서 독립 CLI로 외부 synthetic 입력을 읽어 실제 `Optimal` 결과를 확인했다.
이 시험 입력 파일을 아카이브에 포함하거나 공개 데이터 승인으로 사용하지 않았다.

## 2. 해결 및 잔여 차단 항목

단일 [Release Blocker Register](release/RELEASE_BLOCKERS.md)에 ID/분류/심각도/상태/근거/해결전략/의존/담당/검증법을 기록했다.
로컬 해결: REL-01 기존 후보 덮어쓰기, REL-02 과거 고정 경로 증거 재사용 위험.

필수 잔여: DATA-01/02/03 사용권·완전 참조 구성·운영 발행, CI-01 실제 원격 실행,
STAGE-01 HTTPS staging, SEC-01 배포 보안, SEC-02 지원 프레임워크 계열 검토,
LEGAL-01 개인정보/보관/물리삭제/약관, OPS-01/02 비용·승인·배포 복구/관측, QA-01 외부/기기 접근성 수락,
REL-03 공개 데이터만 있는 런타임의 positive 통합이다. 최종 후보는 내부 검토용이며 승인된 운영 runtime bundle이 아니다.

특히 기존 metadata/performance/readiness 일부 경로는 내부 data pointer를 전제로 한다.
권한이 없는 파일을 다시 패키지에 넣어 가동한 것처럼 보이지 않게 했고, 공개 데이터만으로 시작/조회/저장/분석/rollback하는
positive acceptance를 별도 필수 조건으로 남겼다. 새 공개 bundle은 경계 수정과 별도 새 후보 검증이 필요하다.

## 3. 데이터 사용권과 참조 구성

[사용권 감사](release/DATA_LICENSE_AUDIT.md)는 사양/카탈로그/측정/집계/이미지/geometry/라이브러리/폰트/아이콘을
구분한다. 원저자의 CC BY 선언과 상위 제조사/리뷰 DB의 권리는 별개다. 제조사 사실·HTML·매뉴얼·사진·CAD도 구분했다.
법률 검토나 상위 권한을 확보했다고 주장하지 않는다. 라이브 Blender about은 다시 402였으며 보존 공식 ZIP의 CC0 원문과
SHA가 실제 재현 근거다. 출처 권리 결정은 [공개 검토 파일](../datasets/production/source-reviews.json)에 유지했다.

Production Dataset Manifest는 [rc.3 제외 manifest](../datasets/production/release-0.2.0-rc.3.manifest.json)와
[운영 pointer](../datasets/production/current.json)다. 둘 다 **Blocked / 운영 부품 0개**다.
실제 카탈로그/raw/제조사 evidence/fixture/synthetic/CPU profile/geometry overlay는 후보에서 제외한다.
라이브러리 SBOM 237항목 중 local web coordinate 1개는 license metadata가 없다. 전체 notice/프로젝트 코드 license는
운영자 검토가 남는다. [Third-party notices](release/THIRD_PARTY_NOTICES.md).

[참조 구성](release/VERIFIED_REFERENCE_BUILDS.md): productivity 후보 1개를 실제 카탈로그 7부품으로 평가했다.
AMD Ryzen 9 9950X3D / ASUS TUF B850-PLUS / ASUS Prime RTX5070 / Corsair DDR5 32GB /
Samsung 990 PRO 1TB / NZXT C1000 / NZXT H5 Flow. 쿨러가 없으며 complete=false, aggregateStatus=Incompatible다.
필드 근거·실제 제약·Unknown·CPU 프로파일·공간 결과·버전은 [원본](testing/phase7/reference-build.json)에 있다.
가격은 미입력이고 구매/조립은 하지 않았다. **Fully Verified 실제 구성 0개 / 물리 실증 0개**다.

데이터셋 schema/SHA/중복/재집계/내부 rollback 회귀는 실제 실행했다. 공개 bundle이 없어 public publication/import/rollback은
완료 처리하지 않았다. dry-run의 Blocked/exit2가 현재 올바른 결과다. 공개 구매 지원은 계속 차단한다.

## 4. CPU·GPU·FPS 지원 범위

CPU: 내부 Blender 4.3.0 monster / Windows / CPU / script 등 동일 조건별 23 profile, 18CPU, 2,627측정.
조건과 최소 표본을 충족한 CPU만 What-if/throughput 목적에 사용한다. 표본 p10–p90은 제출 분포이며 미래 예측 구간이 아니다.
GPU는 공식 보존 ZIP 438,671제출을 재조사했다. nonCPU scene 645,687행, 대상 조건 11,279행이지만 정확 AIB/SKU 대응은 없다.
[GPU 원본](testing/phase7/gpu-investigation.json)의 결론은 **Unsupported**다. backend/version을 섞지 않았다.
게임 FPS는 **Unsupported / 출시 범위 제외**. 임의 종합 점수·병목 비율·Blender→FPS 변환은 없다.
실시간 가격·정밀 장착 좌표/CAD/케이블·냉각도 미지원 범위로 남겼다.

## 5. 제품 QA와 보안

실제 Chromium에서 Landing, Studio, Explore, Selector, Inspector, Simulation, What-if, Optimize, Assembly,
My Builds, Guide, Account와 Shared Build를 검토했다. 원본 23개 브라우저 회귀에 새 화면/a11y 시나리오를 추가했다.
[QA 보고](release/FINAL_PRODUCT_QA.md), [실제 캡처](testing/phase7/screen-review.json),
[자동 접근성](testing/phase7/accessibility.json), [Assembly 추가 검사](testing/phase7/assembly-accessibility.json).

자동 검사 범위 내 위반 해소와 반응형 폭/키보드/다크를 확인했지만 전체 접근성 인증은 아니다.
스크린리더·실기기·다른 브라우저와 비개발자 참여 테스트는 미실행이다.
[사용자 테스트 계획](testing/phase7/USER_TEST_PLAN.md)을 개발자 시나리오 증거와 구분했다.

[보안 보고](release/SECURITY_VERIFICATION.md): 서명된 로컬 시험 issuer와 실제 Spring/PostgreSQL에서
로그인/교차계정/게스트 이전/공유 폐기·복제/자원한도/CSRF 등을 실행했다. 잘못된 토큰 6종과 redirect를 거부했다.
PKCE는 현 confidential client에 명시적으로 활성화하지 않아 적용 완료로 표시하지 않는다.
실제 외부 issuer·HTTPS Secure cookie·30분 만료 시간 검증·운영 secret rotation은 미완료다.

신규 npm audit 0건, Maven은 WebMVC6.2.19의 2권고/1패키지 매칭이 남으며 현재 view/SSE 부재 조건에서
not_affected로 평가했다. 미검토 매칭 0개와 취약점 패키지 0개를 혼동하지 않는다.
조건부 평가 만료 2026-12-26, 프레임워크 지원 계열 결정은 남은 gate다.

## 6. 실제 검증 명령과 결과

최종 수·성공 여부·원격/배포 구분은 [verification-summary.json](testing/phase7/verification-summary.json),
각 명령 exit code는 [local-checks.json](testing/phase7/local-checks.json), 원본은 [증거 인덱스](testing/phase7/README.md)를 따른다.
기준 재실행 92 core/data/contracts + 42 API/DB는 통과했다.
최종 **제품 169개 = core/data/contracts/release 99 + API/DB 42 + Chromium 24 + secure Chromium 4**,
prototype **7개**가 모두 통과했다. Format/Lint/Type/Contract/Data/Build와 내부 복구·의존성 감사 정책도 통과했다.
성공 수는 최종 전체 reporter만 사용하며 로컬 성공을 원격 CI 성공으로 올리지 않는다.

```sh
npm test
npm run test:api
npm run build
bash scripts/maven.sh -B -f apps/api/pom.xml package -DskipTests
npm run test:e2e
npm run test:secure
node scripts/local-release-checks.mjs
npm run release:data
node scripts/reference-build-review.mjs
python3 scripts/investigate-gpu.py docs/testing/phase7/gpu-investigation.json
node scripts/publish-dataset.mjs dry-run
npm audit --json
npm sbom --sbom-format cyclonedx
bash scripts/maven.sh -B -f apps/api/pom.xml org.cyclonedx:cyclonedx-maven-plugin:2.9.3:makeAggregateBom
node scripts/audit-maven.mjs
node scripts/summarize-phase7.mjs
node scripts/release-artifact.mjs
node scripts/summarize-phase7.mjs --bind-artifact
npm run release:verify
npm run release:gate
```

local-release-checks가 실행하는 format/lint/type/contracts/core/data/prototype/docs 명령은 JSON에 배열로 기록된다.
원래 테스트를 삭제/약화하지 않았다. 새 단위 검사는 stale gate/누락 승인/후보 덮어쓰기/공개 데이터 증거와
archive 변조·누락 파일·경로 탈출 거부를 검증한다. 원래 315회 성능 실험은 재실행해 덮어쓰지 않았다.

중간 실패는 숨기지 않았다: 최초 Maven cache/network sandbox는 허용된 로컬 실행으로 해결;
새 화면 테스트의 fixture 공간 report 오인과 중복 이름 충돌을 수정;
추가 axe에서 Assembly 분류 글자 대비·완성도 div ARIA 역할을 찾아 실제 UI를 수정했다.
기존 baseline API harness가 Phase6 recovery timing을 갱신한 사실도 preservation에 기록했다.
최종 데이터/벤치마크/rc.1은 원본 SHA와 비교한다. 테스트 실패를 성공 수에 합산하지 않는다.

## 7. CI·staging·복구·정책·배포

**Remote CI: 미실행/Blocked**. 공급 폴더에 .git/remote가 없고 실행 URL/Commit SHA는 null이다.
워크플로는 새 증거/패키징/게이트 회귀를 연결한 설정일 뿐 원격 성공이 아니다.
**HTTPS Staging: 미구축/Blocked**. 외부 계정/도메인/TLS/issuer/비용·사용자 승인이 없다.
실제 환경을 구성했다고 표시하지 않는다.

[재해복구 보고](release/DISASTER_RECOVERY_VERIFICATION.md): 별도 임시 DB backup/restore 14테이블 비교,
corrupt/nonempty 거부와 실패 migration rollback을 재실행했다. local 측정 시간은 운영 RTO/RPO가 아니다.
production dataset/app rollback·secret rotation·실제 사고/경보 연습은 미실행이다.

[개인정보](legal/PRIVACY_POLICY.md), [약관](legal/TERMS_OF_SERVICE.md), [보관](legal/DATA_RETENTION_POLICY.md),
[삭제](legal/ACCOUNT_DELETION_POLICY.md)는 실제 동작과 미완료를 설명하는 **미승인 초안**이다.
운영자/문의처/지역/위탁·국외 이전/보존·물리삭제가 확정되지 않았다. 계정 해제를 물리 삭제라 부르지 않는다.
법률 준수 승인이나 법률 전문가 판단을 대신하지 않는다.

**실제 배포: 없음 / Public URL: 없음 / 유료 클라우드 리소스·계정 연결·대외 메시지: 0건**.
운영 비용은 provider/region/scale/retention에 대한 실제 견적과 승인 전 미정이다.

## 8. 포트폴리오와 운영 인계

- [새 README](../README.md): 실행/CLI/지원·한계/보안/라이선스/상태를 하나의 현행 설명으로 정리.
- [실제 아키텍처 11다이어그램](architecture/IMPLEMENTED_ARCHITECTURE.md): 미구현 Rust/queue/admin을 실제 시스템처럼 그리지 않았다.
- [프로젝트 소개](portfolio/PROJECT.md)와 Solver/Branching/Data/Geometry/Production 사례 5개.
- [벤치마크 보고·표·그래프](portfolio/BENCHMARK_REPORT.md): 원본 315회/조건·환경·node/pruning/gap·한계를 보존.
- 실제 제품 screenshot, [시연 촬영 스크립트](portfolio/DEMONSTRATION.md); 영상 촬영 완료는 아님.
- [CHANGELOG](../CHANGELOG.md), [ROADMAP](../ROADMAP.md), [출시 후 운영 계획](release/POST_RELEASE_PLAN.md).

개발자 이름/실제 기여 범위/기간은 포트폴리오 소유자 확인 후 공개하도록 표시했다. 외부 라이브러리의 역할과
자체 알고리즘을 구분했고, 이 작업의 AI-assisted 구현/검토 사용도 숨기지 않았다. 허구 GitHub/Live 링크는 없다.

사용자가 제공해야 하는 승인/설정은 [구체적 인계](release/EXTERNAL_HANDOFF.md)에 정리했다:
상위 데이터 권한과 리뷰어, 완전 참조 BOM, 승인된 원격 저장소, provider/region/domain/OIDC/secret,
실제 비용 한도, 보관·물리삭제와 법률 검토, staging 보안·복구·모니터링 증거, 최종 artifact-bound 운영 승인.
그 조건이 충족되기 전 공개 출시를 승인하거나 v1.0.0으로 표시하지 않는다.
