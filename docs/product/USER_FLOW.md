# USER_FLOW — 주요 흐름

상태: 설계 · 기준일: 2026-11-25 KST · 화면 ID는 [IA](INFORMATION_ARCHITECTURE.md) 기준

## F01. 게스트가 첫 구성을 만든다 (REQ-01–05,08)

```mermaid
flowchart LR
  A[S01 Start Building] --> B[S02 빈 draft]
  B --> C[용도·예산·해상도 입력]
  C --> D[S03 검색·필터·선택]
  D --> E[새 draft hash와 버전으로 평가]
  E --> F{결과}
  F -->|오류| G[관련 부품·원인·해결책]
  G --> D
  F -->|미확인| H[자료 부족 안내·사양 확인]
  H --> D
  F -->|통과/경고| I[필수 부품 완성 확인]
  I --> J[로컬 저장·JSON 내보내기]
```

검색 필터에서 Compatible only를 켜면 Unknown까지 통과로 포함하지 않는다. `호환성 미확인 포함`은 별도 옵션이다. 비호환 부품 선택을 허용하되 오류를 유지한다. 평가 응답 순서가 뒤집히면 현재 hash에 맞는 결과만 반영한다.

중단/복구: 로딩 중 다른 모드로 이동해도 draft 유지. 오프라인에서는 내려받은 카탈로그로 작업하고 최신 확인 불가 배지. IndexedDB 실패 시 메모리에 유지하고 JSON 내보내기. 새로고침 전 저장 실패를 분명히 알린다.

## F02. What-if에서 GPU·PSU를 함께 바꾼다 (REQ-03,06,07)

1. S02의 draft를 revision R1으로 저장하고 S05에서 `GPU 대안` branch를 만든다. parentRevisionId=R1, baseRevisionId=R1을 고정한다.
2. 원본은 R1 읽기 전용, 우측은 branch draft다. CPU·SSD를 잠그고 GPU를 S03에서 교체한다.
3. 커넥터 오류가 발생하면 관련 PSU와 원인을 보고 PSU도 교체한다. 여러 변경을 한 시나리오로 보관한다.
4. R1↔R2를 동일 가격 기준·같은 workload 조건으로 비교한다. 가격 미확인/성능 미지원은 delta 없이 표시한다.
5. `Apply Alternative`에서 현재 원본 head가 R1인지 검사한다. 같으면 대안 내용을 새 원본 revision R3로 기록한다. R1/R2는 보존한다.
6. 원본이 이미 R4로 바뀌었다면 자동 덮어쓰기 대신 R4↔R2 변경 검토 후 명시적 적용 또는 별도 사본을 선택한다.

branch 삭제는 확인 후 포인터를 tombstone 처리한다. 다른 branch/공유가 참조하는 revision은 지우지 않는다. revision 복원은 과거 노드를 변경하지 않고 새 head를 만든다. 잠금된 부품이 대안과 다르면 적용을 차단하고 잠금 해제를 요청한다.

## F03. 성능을 확인한다 (REQ-11,12)

S04에서 workload/version·resolution·preset·RT·upscaling·FG를 선택한다. 선택 조합과 데이터 범위를 먼저 조회한다. exact measured record가 있으면 조건과 반복 요약을 표시하고, 검증된 model의 지원 영역이면 예측과 구간을 표시한다. 둘 다 없으면 `Insufficient Data`/`Unsupported` 이유와 지원되는 조건 보기로 연결한다.

해상도 변경 시 예전 FPS를 유지한 채 새 결과처럼 보여주지 않는다. 이전 결과는 `이전 조건`으로 구분한다. 서로 다른 game/driver/preset/FG의 수치를 What-if에서 단일 향상률로 계산하지 않는다. 1% Low가 없으면 Avg에서 임의 계산하지 않는다.

## F04. 잠금과 예산을 지키는 최적화 (REQ-09,10)

```mermaid
flowchart TD
  A[S06 입력·잠금·기존 부품] --> B{입력/목적 데이터 유효?}
  B -->|아니오| C[필드 오류 또는 Unsupported와 필요한 데이터]
  B -->|예| D[immutable input으로 탐색 job]
  D --> E{종료 원인}
  E -->|완료| F[feasible 후보·탐색 통계·범위 내 보장]
  E -->|제한/취소| G[찾은 feasible만, 보장 없음]
  E -->|후보 없음| H[NoSolution 또는 InsufficientData]
  F --> I[S05 새 실험 branch로 열기]
  G --> I
```

locked SKU가 카탈로그 후보에 없거나 예산보다 비싸면 즉시 원인 표시. 선호 제조사는 기본 soft tie-break이며 `필수 제조사`를 별도로 선택해야 hard constraint가 된다. 미확인 필수 규칙이 있는 후보는 valid result로 내보내지 않는다. 제한 시간에 후보가 0이면 불가능 증명이 아니라 Timeout이다.

## F05. 저장·동기화·공유 (REQ-08,14,15)

S10에서 로컬 견적을 연다. 계정에 저장을 누른 시점에 S12 로그인을 연다. 취소·인증 실패에도 draft는 남는다. 성공 후 업로드 대상·수량을 확인하고 schema 검증과 소유권 부여를 거친다. 서버와 로컬 head가 다르면 자동 합치지 않고 두 사본을 보존한다.

공유는 revision을 선택하고 포함될 이름·가격 시점·부품·자료 한계를 미리 보여준다. 생성한 토큰 링크는 읽기 전용 S11로 연결되며 로그인 이메일·내부 메모·비밀값은 제외한다. 취소하면 공유하지 않는다. 철회 후 같은 링크는 회수 상태를 표시한다. 복제는 방문자의 새로운 로컬 build를 만든다.

## F06. Explore·부품 비교 (REQ-02,18)

S08 검색 → S09 SKU 사양·출처 → 같은 카테고리 최대 3개 비교 → Add to Build. 작업 공간이 있으면 적용 대상과 교체 delta를 확인한다. 없으면 새 draft로 이동한다. filter 0건은 조건 초기화, unknown 사양은 비교표에 미확인으로 유지한다.

## F07. 공간 검사 (REQ-13)

S07 진입 → geometry 데이터 확인 → 지원 시 단순 모델과 모델 범위 표시 → 회전·분해·부품 강조 → 검사 항목 선택 → 여유 치수/간섭/미모델링 표시. WebGL 실패 시 2D 치수표로 계속한다. exploded view는 시각화 offset일 뿐 검사 좌표를 바꾸지 않는다.

## F08. 운영자가 데이터를 게시한다 (REQ-16,18)

S14 관리자 세션 확인 → CSV/JSON staging → schema·단위·중복·권한 검사 → 오류 행 수정/제외 → 기존 버전 대비 diff 확인 → 서버 권한 재검사 → 새 catalog version 원자적 게시. 게시 실패는 이전 catalog 유지. 철회는 과거 데이터를 수정하지 않고 비활성화 버전 또는 이전 버전 재게시로 처리한다. 가격/벤치마크 보관권이 없으면 snapshot 요구와 충돌하므로 게시 단계에서 차단한다.

## 검토 시나리오

| 시나리오 | 기대 결과 |
| --- | --- |
| SC-01 빈 구성에서 CPU 추가 후 모드 이동 | CPU와 예산 유지, 누락 부품 표시 |
| SC-02 잘못된 소켓+DDR 세대+GPU 크기 | 여러 오류 동시 표시, 첫 오류만으로 중단하지 않음 |
| SC-03 GPU 사양 누락 | Unknown, Compatible로 승격 금지 |
| SC-04 branch 생성 후 원본 변경 | branch의 base·부품 snapshot 불변 |
| SC-05 저장 공간/API 장애 | draft 보존, 저장 실패·재시도·export 제공 |
| SC-06 불가능 예산/잠금·전력 | 원인·탐색 상태, 허위 최적 후보 없음 |
| SC-07 unsupported benchmark | FPS와 향상률 없음, 지원 조건 안내 |
| SC-08 share revoke/다른 사용자 접근 | 읽기·변경 불가, 비공개 내용 유출 없음 |
| SC-09 import 권한 미확인 | production 게시 차단, staging 유지 |
| SC-10 전면 radiator 장착 변경 | 유효 GPU clearance 재평가, 근거 없으면 Unknown |
