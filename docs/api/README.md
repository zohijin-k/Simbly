# Phase 1 API

로컬 개발 전용 `http://127.0.0.1:8080/api/v1`. Next가 같은 origin의 `/api`를 proxy한다. 인증·계정·공유는 미구현이며 dev/test만 시작한다. 공개 쓰기 API로 배포하지 않는다. [OpenAPI 3.1](openapi.json)과 [JSON Schema](../../datasets/schemas/contracts.schema.json)가 요청/응답을 정의한다.

| Method | 경로 | 결과 |
| --- | --- | --- |
| GET | `/health` | DB readiness, fixture/local 접근 범위 |
| GET | `/catalog/categories` | 8개 ComponentCategory |
| GET | `/catalog?version=&category=&cursor=&limit=&q=` | items, nextCursor, datasetVersion, dataClass |
| GET | `/catalog/{componentId}` | 불변 Component (version ID 사용) |
| POST | `/evaluations` | 서버 resolve 후 reference Evaluation |
| GET | `/builds?cursor=&limit=` | items, nextCursor |
| POST | `/builds` | Build + branches + Revision metadata; HTTP 201 + Location |
| GET | `/builds/{buildId}` | Build + branches + Revision metadata |
| POST | `/builds/{buildId}/revisions` | 새 불변 BuildRevision, 201 |
| GET | `/builds/{buildId}/revisions/{revisionId}` | 전체 snapshot/evaluation/context/hash |
| POST | `/builds/{buildId}/branches` | base=head=선택 Revision인 BuildBranch, 201 |
| GET | `/builds/{buildId}/diff?base=&alternative=` | Historical BuildDiff |

최초 저장 예:

```json
{"schemaVersion":"1.0.0","name":"개발 견적","components":[{"slotKey":"CPU","componentVersionId":"cpu-a@1","quantity":1}]}
```

불완전한 견적도 저장할 수 있다. 누락 규칙은 Unknown이다. 서버가 사양·가격·출처·dataset version을 DB에서 resolve하고, 클라이언트가 보낸 임의 사양/평가 결과는 받지 않는다. `Idempotency-Key`를 최초 저장에 보내면 동일 payload 재시도는 같은 build를 반환한다. 같은 키와 다른 payload는 409다. 서로 다른 JSON key/항목 순서는 현재 동일 요청으로 정규화하지 않으므로 재시도는 같은 본문을 유지한다.

Revision 저장 본문:

```json
{"schemaVersion":"1.0.0","branchId":"UUID","expectedHead":"UUID","message":"GPU 변경","components":[{"slotKey":"GPU","componentVersionId":"gpu-long@1","quantity":1}]}
```

`components`는 전체 구성 교체 요청이며 patch가 아니다. Branch head를 트랜잭션 내에서 잠그고 expectedHead를 비교한다. 새 Revision, revision_components, head 갱신 중 하나라도 실패하면 모두 롤백한다. 연결이 끊겨 성공 응답을 잃은 경우 현재 head/Revision을 조회한다. Revision 재시도는 기존 expectedHead이면 409이며 새 노드를 중복 생성하지 않는다.

Branch 본문은 `{"baseRevisionId":"UUID","name":"GPU 대안"}`이다. 같은 build에 속하는 Revision만 허용한다. 원본 branch가 변해도 base는 고정된다. 다른 build의 Revision/branch 참조는 404다. 같은 build의 branch 이름 중복은 409다.

목록은 opaque cursor로 마지막 ID를 전달한다. 기본 limit 25, 범위 1–100, ID 오름차순이며 nextCursor null이 마지막이다. category는 정확한 enum, version은 현재 fixture-1.0.0만 지원한다. Studio 카탈로그 전체는 100개 한도, selector는 5개씩 요청한다. 현 fixture 19개를 넘는 UI 데이터 확장은 후속 작업이다.

오류 계약:

```json
{"code":"HEAD_CONFLICT","message":"다른 변경이 먼저 저장되었습니다.","fieldErrors":[{"path":"request","code":"HEAD_CONFLICT"}],"requestId":"UUID","retryable":false}
```

HTTP 400: schema/입력/UUID/filter, 403: 비로컬 origin/접근, 404: 미존재·교차 build 참조, 409: expectedHead/중복/멱등성 충돌, 413: Content-Length 상한, 422: 존재하지 않는 component/분류·수량/engine 입력, 503: DB·engine 장애/제한, 500: 예상하지 못한 오류. 엔진 Incompatible/Unknown은 정상 200 domain 결과다. 입력 본문은 256 KiB 이하로 제한하며 인증된 운영 보안/공유 API는 아직 없다.

## Phase 2 additive API

기존 core JSON 계약과 cursor endpoint를 유지하며 다음 API를 추가했다.

| Method | 경로 | 결과 / 정책 |
| --- | --- | --- |
| GET | `/catalog/search?category=&q=&manufacturer=&specField=&specValue=&minPrice=&maxPrice=&sort=&page=&pageSize=` | SQL 조건 조회, items/total/page/pageSize/dataClass. sort는 name/price-asc/price-desc, page≥1, size 1–50 |
| GET | `/catalog/sources` | Fixture DataSource 배열 |
| GET | `/studio/builds` | 최대 100개 활성 견적의 build/latest Revision/가격·호환성/revisionCount/branchCount/updatedAt projection |
| PATCH | `/builds/{buildId}` | `{name}` · BuildData 반환 |
| DELETE | `/builds/{buildId}` | `{archived:true}` · 이력 보존 보관, 물리 삭제 없음 |
| PATCH | `/builds/{buildId}/branches/{branchId}` | `{name}` · main 변경 거부 |
| DELETE | `/builds/{buildId}/branches/{branchId}` | `{archived:true}` · main 삭제 거부, Revision 보존 |
| GET | `/comparisons?baseBuild=&base=&alternativeBuild=&alternative=` | 각 build에 속한 두 불변 Revision의 실제 Historical BuildDiff |

생성/Revision 저장에는 선택적인 `workspace: {budget:"1500000",useCase:"Gaming",locked:["CPU"]}`를 허용한다. 예산 미설정은 빈 문자열, 설정은 1–30자리 양의 정수, 용도는 General/Gaming/Creative/Development다. 이 메타데이터도 같은 transaction에서 revision_workspaces에 append된다. `BuildData.workspaces[revisionId]`로 읽으며, 기존 BuildRevision/core snapshot에는 추가하지 않는다. UI 잠금은 사용자 작업 보호이며 보안/권한 제어가 아니다.

복원은 새 endpoint가 아니라 기존 POST revisions를 사용한다. 과거 Revision의 selections를 현재 expectedHead에 대해 저장해 새 노드를 만든다. archived 견적/분기는 변경 요청을 409로 거부한다. GET 이력은 재현을 위해 계속 허용한다. 동일 이름의 보관 Branch도 중복 이름 예약을 유지한다.

검색은 Known 사양에 대해서만 일치한다. Unknown을 임의의 값으로 바꾸지 않는다. 가격은 numeric으로 정렬하며 누락은 마지막이다. 현재 UI의 전체 필터 facet과 compatibility preview는 19개 Fixture 범위다. production 규모의 facets/batch preview와 My Builds pagination은 후속 확장 조건이다.

Studio의 Revision 저장은 선택적인 `name`도 받는다. 이 이름 변경은 Revision·작업 설정·head 변경과 같은 transaction이므로 저장 실패 시 함께 롤백된다. My Builds의 명시적 이름 변경은 별도 PATCH 작업이다.

## Phase 3 — 실제 Constraint Optimizer

`POST /optimizations/{client-generated-UUID}`는 `{requirements,options}`를 받는다. EngineSearchProblem의 catalog는 클라이언트에서 받지 않고 DB의 현재 immutable Fixture catalog와 가격으로 구성한다. locks/existing selection도 DB version을 resolve해 검증한다. options 상한은 3000ms/100000 nodes/3 results, 기본 engine strategy는 optimized다. 형식/단위 오류는 구조화 API 오류 또는 engine InvalidInput, 완료된 유효 응답은 EngineSearchResult다.

```json
{
  "requirements": {
    "budget": "1200000",
    "minimumMemoryBytes": "17179869184",
    "minimumStorageBytes": "1000000000000",
    "locks": [{"slotKey":"GPU","componentVersionId":"gpu-a@1","quantity":1}],
    "existing": [],
    "excludedIds": [],
    "preferredManufacturers": []
  },
  "options": {
    "objectives": ["cost"],
    "unknownPolicy": "exploratory",
    "maxTimeMs": 2000,
    "maxNodes": 100000,
    "maxResults": 3
  }
}
```

현재 원래 Fixture 19개는 BIOS/connector/slot 사양이 부족하므로 Strict는 InsufficientData를 반환한다. Exploratory는 기존의 확정 위반을 허용하지 않으면서 provisional=true, coverageIncomplete=true, compatibility.verified=false인 후보를 제공한다. Optimal은 이 명시적 정책/가상 탐색 공간 안의 최적성이다. 실제 전체 사양 검증이나 시장 최적해라는 뜻이 아니다.

- `DELETE /optimizations/{searchId}`: 실행/대기 중 job에 취소 요청. `{cancelRequested:true}`면 CLI의 cooperative check에 전달한다. 원래 POST 응답은 Cancelled와 이미 찾은 후보를 반환할 수 있다. 종료된 ID는 false다. 요청 도착 순서에 따라 시작 전 DELETE는 false일 수 있다. durable job queue는 아니다.
- `POST /constraint-evaluations`: `{components,budget?}`를 서버에서 Snapshot으로 resolve하고 partial v1 제약 보고서를 반환한다. Builder Inspector가 이 결과로 확장 Unknown을 별도 표시한다. 초기 9개 규칙의 저장 계약과 과거 평가값은 그대로다.
- `POST /optimizer/compare`: `{before: Selection[], after: Selection[]}`를 같은 서버 catalog로 resolve해 기존 BuildDiff를 반환한다. diff의 compatibility delta는 기존 9개 규칙 범위이며 v1 확장 coverage는 후보 report에서 확인한다.
- `POST /builds/{buildId}/optimizer-branches`: `{baseRevisionId,name,components,workspace?}`로 새 Branch와 child Revision을 하나의 transaction에서 만든다. 실패하면 Branch 생성도 rollback한다. 원본 Revision/head는 변경하지 않는다. 클라이언트가 보낸 가격·사양·최적성 주장을 저장하지 않는다.

서버 동시 subprocess는 2개, 대기 2초/외부 실행 8초, 출력 2 MiB다. engine 오류·취소·timeout을 Infeasible로 바꾸지 않는다. 이 경로도 기존 dev/test loopback guest 경계이며 운영 인증은 구현하지 않았다. 같은 Branch 생성 요청의 네트워크 재시도 중복 방지는 아직 없으므로 UI는 저장 동안 중복 실행을 막는다.

브라우저 없이 CLI에서 같은 core와 schema를 실행할 수 있다. [엔진 사용법과 통계 정의](../algorithms/ENGINE_V1.md), [OpenAPI](openapi.json)를 참고한다.

## Phase 4 실데이터 확장

`GET /data/metadata`는 source registry/품질/current catalog/benchmark pointer/집계 metadata/지원 workload 및 성능 목적에 사용 가능한 CPU ID를 반환한다. `GET /catalog?version=real-pc-...`, `GET /catalog/search?version=real-pc-...`는 Fixture와 분리된 정확한 dataset을 조회한다. 실제 카탈로그의 기본 price는 null이며 다른 사용자의 입력 가격을 반환하지 않는다.

Selection에는 optional `userPrice: {amountMinor: "300000", observedAt: "2026-11-25T00:00:00Z"}`와 `owned: true`를 추가할 수 있다. 원 단위 비음수 정수만 허용하고 미입력은 Unknown이다. Fixture/실데이터와 서로 다른 catalog version을 혼합하면 422다. userPrice의 component spec은 항상 DB에서 resolve하며 클라이언트 specs는 거부한다. 가격과 소유 여부는 immutable Revision에 복사한다.

`POST /data/user-coolers`는 `{name, socket, heightMm}`를 받아 UserProvided 사양의 immutable component를 만든다. `POST /data/performance`는 `{components, workload: "Blender CPU"}`를 받아 직접 연결되는 profile을 조회한다. 지원되는 범위는 방법론 문서를 따른다. Fixture/미지원 장치에서 성능을 만들어내지 않는다.

최적화 요청은 optional `catalogVersion`, `priceSelections`(최대 200개의 개별 Selection), requirements의 `ownedIds` 및 목적 `additionalCost`, `workloadPerformance`를 지원한다. 동일 component에 복수 가격을 넣으면 400이다. 현재 API는 실데이터 검색 범위를 사용자가 가격을 입력한 부품 및 잠금/existing 참조로 제한한다. 실제 값이 없는 가격·성능은 순위에서 제외한다. 데이터 관리 import/review/correction/rollback HTTP endpoint는 없다. 모든 endpoint는 기존 loopback dev/test 보안 경계 안에 있다.

## Phase 5 공간 분석

- `POST /geometry-evaluations`: `{components: Selection[], parameters?, geometryVersion?}`. 기존 BuildService가 DB에서 사양을 resolve한다. 반환값은 `inputKind: UnsavedDraft`, `buildRevisionId: null`이다.
- `POST /builds/{buildId}/revisions/{revisionId}/geometry`: `{parameters?, geometryVersion?}`. 저장된 immutable Snapshot을 사용하며 원본 Revision을 변경하지 않는다. 현재 Geometry Version을 쓰거나 명시한 버전을 고정한다.

공간 보고서는 Build Revision, Catalog/Geometry/Engine/Ruleset Version, 적용 규칙, evidence, 평가 파라미터, canonical 재현 입력 및 SHA-256을 연결한다. 클라이언트 사양·Geometry 파일 경로는 받지 않는다. 버전 불일치·소수 µm·음수 margin·미지원 파라미터는 422다. 현재 API는 97개 실제 카탈로그 버전의 overlay만 지원하고 Fixture를 실제 데이터로 승격하지 않는다.

파라미터는 `safetyMarginUm`(비음수 정수), `frontRadiator`(null 또는 `{thicknessUm,fanThicknessUm,offsetUm}`), `placements` 및 `allowedContacts`다. 카메라·분해도·visibility는 파라미터가 아니다. 실제 장착점이 없어 기본 실데이터 분석의 물리 collision은 Unknown이며, 근거 없는 좌표를 자동 생성하지 않는다. 수치 rule과 근사 collision의 의미·자료 범위는 [Geometry Engine](../algorithms/GEOMETRY_ENGINE.md), [데이터 파이프라인](../data/GEOMETRY_PIPELINE.md)을 따른다. 이 endpoint도 기존 로컬 dev/test 경계를 사용하며 운영 인증은 미완료다.

## Phase 6 secure API

Staging/production use session cookies and `X-CSRF-TOKEN` from `GET /auth/session` for every unsafe method,
including guest requests. Login: `GET /auth/authorize/simbly` → configured OIDC issuer →
`/auth/callback/simbly`. Password/MFA/recovery is provider-owned. `POST /auth/logout` invalidates session;
`POST /auth/migrate` claims only this session's guest builds (no owner IDs accepted).
`DELETE /auth/account` unlinks/archives access and revokes shares; physical erasure policy is pending.

All Build/Revision/Branch/restore/comparison operations enforce server ownership and return 404 for
other owners. Existing local records are not auto-claimed. No public admin import exists.

`POST /builds/{id}/shares {revisionId}` (account required) returns a one-time disclosed random token/path;
`GET /builds/{id}/shares` returns owner-visible hashes and expiry/revocation metadata;
`DELETE /builds/{id}/shares/{shareId}` revokes. `GET /shared/{token}` returns only selected revision parts
and quantities; `POST /shared/{token}/duplicate` with Idempotency-Key copies into current owner scope.
Prices/owned flags/workspaces/other branches are omitted; 30-day expiry and revoked/archived links 404.

`GET /health/live` is liveness; `/health/ready` requires DB + migration + dataset + real engine execution.
`GET /ops/metrics` requires a separate operator bearer token; exclude it at the edge.
Actual body cap 256 KiB, JSON depth48/string32KiB/number128, duplicate-key rejection. HTTP quota240/min
per source address (global behind loopback proxy), guest/account optimizer6/20 per minute, process pool2,
search3s/100k nodes/3 results/500 components/200 price selections. Structured errors expose request ID,
never stack traces. Cancellation is scoped by server owner identity and search ID.
