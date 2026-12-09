# WIREFRAMES — 전체 Low-fidelity 화면

상태: 구조 검토안 · 기준일: 2026-11-25 KST · 브랜드 디자인 미확정

`[ ]`는 행동, `( )`는 입력/선택, `—`는 데이터 placeholder다. 모든 수치 예시는 fixture로만 사용한다. 화면 계약은 [SCREEN_SPECIFICATION](SCREEN_SPECIFICATION.md), 실행 가능한 일부 흐름은 [로컬 프로토타입](../../prototypes/phase-0/index.html)을 참고한다.

## 공통 shell / 디자인 토큰 초안

```text
┌ Simbly ─ Studio ─ Explore ─ My Builds ─ Guide ─ 저장 상태 / 사용자 ┐
│ Demo/실제 데이터 범위 · 현재 build · branch · 평가 버전             │
├────────────┬──────────────────────────────────┬───────────────────┤
│ Builder    │ 중앙 workspace                   │ Inspector         │
│ Simulation │ 작업 모드가 바뀌어도 build 유지  │ 가격/예산         │
│ What-if    │                                  │ 규칙/누락         │
│ Optimize   │                                  │ 성능/전력/자료    │
│ Assembly   │                                  │ 문제 해결 행동    │
└────────────┴──────────────────────────────────┴───────────────────┘
```

간격 4/8/12/16/24/32px, 반경 2/4px, 본문 16px, table/label 14px, metadata 13px. light/dark는 surface/text/border/accent/status semantic token으로 분리한다. 임시 검정·회색·흰색, 시스템 한글 sans, 숫자 tabular. 최종 브랜드색/로고/폰트는 Phase 1 디자인 검토 후 ADR 보완. 표·행·분할 패널을 기본으로 하고 장식 카드·네온·gradient·이모지를 사용하지 않는다.

## S01 Landing

```text
┌ Simbly      Studio   Explore   My Builds   Guide                 ┐
│ Build your PC. Before you buy it.                               │
│ 나만의 컴퓨터를 직접 구성하고, 구매 전에 성능을 확인하세요.       │
│ [Start Building]  [Explore Parts]                               │
├────────────────────────────────────────────────────────────────┤
│ Studio 제품 프리뷰 — Demo Data 배지                              │
│ CPU / GPU / RAM 부품 행      │ 가격·호환성 Inspector               │
├────────────────────────────────────────────────────────────────┤
│ 원본을 보존하는 분기 │ 근거가 있는 검증 │ 같은 조건에서의 비교    │
│ [분석 방법·데이터 범위]                                          │
└ Footer · 지원 범위 · 출처 · 개인정보                            ┘
```

## S02 Builder

```text
┌ 모드 ┬ (Build Name) (용도) (예산) (해상도) [저장] ┬ Inspector    ┐
│      │ 부품       선택 SKU     주요 사양    작업   │ 부분합 —    │
│      │ CPU        —            — [추가/교체/메뉴] │ 예산 —      │
│      │ GPU        —            — [잠금/사양/삭제] │ 규칙 상태   │
│      │ Board/RAM/SSD/PSU/Case/Cooler/Fans          │ 오류 —      │
│      ├───────────────────────────────────────────┤ 미확인 —    │
│      │ 관련 부품 · 원인 · 출처 · [해결할 부품]   │ 누락 부품   │
│      │ revision · 평가 시점 · data version       │ 성능 미지원 │
│      │ [새 실험 분기] [JSON 내보내기]            │ 전력/근거   │
└──────┴───────────────────────────────────────────┴─────────────┘
```

Empty: 행을 없애지 않고 필수/선택·Add를 보여준다. Partial: `확인된 부분합`과 미확인 규칙. Error: 행 바로 아래 해결 방법, Inspector 상단에 오류 요약. 저장 실패: header 실패 상태+export.

## S03 Selector / specs drawer

```text
┌ GPU 교체 · 현재 —                                 [닫기] ┐
│ (검색) (제조사) (가격 범위) (길이/커넥터) (정렬)           │
│ [ ] 호환 확인된 부품만   [ ] 미확인 포함                  │
├ SKU ─ 사양 ─ 현재 구성 상태/원인 ─ 가격 ─ 차액 ────────────┤
│ [비교] 부품 A  —   Compatible     —     —      [선택]     │
│ [비교] 부품 B  —   Incompatible: 길이 초과      [선택]     │
│ [비교] 부품 C  —   Unknown: 커넥터 자료 없음    [선택]     │
├──────────────────────────────────────────────────────────┤
│ 비교 선택 최대 3개 · [비교 보기] · paging                 │
└──────────────────────────────────────────────────────────┘
```

Specifications drawer는 동일 영역에서 field/value/unit/source/verified-at를 표시한다. 조회 실패에도 원래 build는 뒤에 남는다.

## S04 Simulation

```text
┌ 모드 ┬ (workload/version) (resolution) (preset) ─ Inspector ┐
│      │ (RT) (upscaling/version) (FG) [분석]                 │
│      ├─────────────────────────────────────────────────────┤
│      │ Measured / Model / Insufficient Data                │
│      │ Avg FPS —    1% Low —    Prediction interval —      │
│      │ 조건별 범위 chart / 제약 설명 / 소비전력 범위       │
│      │ coverage · source · measured at · model version     │
│      │ [지원 조건 보기] [출처 확인]                        │
└──────┴─────────────────────────────────────────────────────┘
```

Unsupported: 숫자·그래프 대신 부족한 조건과 지원 설정 선택. Partial: Avg만 확인되면 Low 타일은 미확인. Loading: 이전 설정 표시를 분리한다.

## S05 What-if

```text
┌ 모드 ┬ (branch) [생성] [복제] [이름 변경] [삭제]            ┐
│      │ R1 원본 ───── R3 원본 변경                         │
│      │       └───── R2 GPU+PSU 실험                       │
│      ├ 원본 R1 (고정) ─────────┬ 대안 R2 ─────────────────┤
│      │ CPU — 잠금             │ CPU — 동일               │
│      │ GPU —                  │ GPU — 변경 [교체]        │
│      │ PSU —                  │ PSU — 변경 [교체]        │
│      ├────────────────────────┴──────────────────────────┤
│      │ 비용 Δ — │ 성능 비교 불가 │ 전력 Δ — │ 규칙 변화   │
│      │ 추가 교체 이유 / 평가 조건 / [복원 preview]        │
│      │ [Apply Alternative]                               │
└──────┴────────────────────────────────────────────────────┘
```

충돌 dialog: `현재 원본 R3 / 비교 기준 R1 / 대안 R2`, 변경 목록, [사본 보존] [검토 후 적용] [취소]. Delete는 branch만/공유 영향 안내.

## S06 Optimize

```text
┌ 모드 ┬ 제약 입력 ─────────────────┬ 결과 ──────────────────┐
│      │ (최대 예산) (목적)         │ 목적 탭/미지원 이유     │
│      │ (RAM/SSD 최소 용량)        │ SKU 후보 표             │
│      │ (workload/resolution)      │ 비용 · 목적값 · 전력    │
│      │ (제조사 선호/필수)         │ compatibility · 이유    │
│      │ (전력 상한)               │ Pareto plot: 축·단위     │
│      │ locked/existing/excluded  │ 알고리즘/탐색/제거 수    │
│      │ [탐색] [취소]             │ 시간/범위/보장 여부      │
│      │                           │ [새 실험 분기로 열기]   │
└──────┴───────────────────────────┴─────────────────────────┘
```

NoSolution: 충돌 제약과 완화 후보. InsufficientData: 필수 미확인 사양/목적 데이터. Timeout: 찾은 유효 후보만+최적성 미보장, 0건이어도 불가능이라 쓰지 않음.

## S07 Assembly

```text
┌ 모드 ┬ [Orbit] [Zoom] [Pan] [Reset] [Exploded] [Dimensions] ┐
│      ├ 부품 트리 ──┬ 단순 geometry viewport ───┬ 검사표 ───┤
│      │ CPU [표시]  │ 케이스/보드/GPU box       │ GPU 길이  │
│      │ GPU [강조]  │ 장착 위치·치수           │ 두께/PSU  │
│      │ Board/...   │                           │ 쿨러/RAM  │
│      │             │                           │ 미모델링  │
│      ├─────────────┴───────────────────────────┴───────────┤
│      │ 근사 모델 · 검사 범위 · [2D 치수표로 보기]          │
└──────┴─────────────────────────────────────────────────────┘
```

WebGL 미지원은 빈 canvas 대신 표로 대체. 간섭 클릭 시 관련 부품·치수 식·출처 표시. 팬 visibility와 설치 여부는 분리.

## S08 Explore

```text
┌ Simbly / Explore                                           ┐
│ Category │ (검색) (제조사) (가격/사양) (정렬)                │
│ CPU      ├ SKU ─ 주요 사양 ─ 가격 시점 ─ 자료 ─ 행동 ──────┤
│ GPU      │ —     —          —          —   [상세] [추가]   │
│ Board... │ —     —          —          —   [비교 선택]     │
│          ├──────────────────────────────────────────────────┤
│          │ 비교 tray A/B/C · [비교] · paging                │
└──────────┴──────────────────────────────────────────────────┘
```

## S09 SKU detail / comparison

```text
┌ SKU · maker/MPN/revision · Demo/verified      [Add to Build] ┐
│ Specifications | Benchmarks | Prices | Sources              │
│ field         value         unit         source/date        │
│ —             Unknown       —            —                  │
├ 비교 ──────────────────────────────────────────────────────┤
│ field           SKU A           SKU B           SKU C        │
│ dimension       —               —               Unknown     │
│ power/price     —               —               —           │
└ [카탈로그로] · [비교 해제]                                  ┘
```

## S10 My Builds / History

```text
┌ (로컬 / 계정) (검색) [새 구성] [JSON 가져오기]               ┐
│ 이름      branch 수     저장 시각     데이터 버전    메뉴    │
│ —         —             —             —             [열기]  │
│ [이름 변경] [복제] [삭제] [비교] [공유] [내보내기]          │
├ revision history ───────────────────────────────────────────┤
│ R1 ─ R2 ─ R3  / parent / 변경 요약 / 평가 시각              │
│ [선택 revision 비교] [복원 preview]                         │
└ 저장 실패: 재시도 / JSON 복구                               ┘
```

## S11 Share / Export

```text
┌ 읽기 전용 · Build / revision / 평가 기준일                    ┐
│ 데이터 범위·가격·규칙·미지원·부품 목록                       │
│ [내 구성으로 복제] [허용된 JSON 내보내기]                   │
├ 소유자 공유 preview ────────────────────────────────────────┤
│ 공개될 필드 목록 / 포함되지 않는 개인정보                   │
│ [링크 생성] [기존 링크 철회] [닫기]                         │
└ 철회 링크: 접근 불가 / 새 구성                              ┘
```

## S12 Sign-in / Guest Migration

```text
┌ 계정에 저장하기                                     [닫기] ┐
│ 이 기기의 작업은 유지됩니다.                               │
│ [선정된 provider로 로그인] [로컬 작업 계속]                 │
├ 로그인 성공 이후 ──────────────────────────────────────────┤
│ [ ] 업로드할 로컬 구성 / 충돌 사본 preview                   │
│ [선택 항목 저장] [취소]                                    │
│ 실패한 항목 / [실패 항목 재시도]                            │
└─────────────────────────────────────────────────────────────┘
```

## S13 Guide

```text
┌ 시작하기 │ 호환 상태 읽기 / 예산·가격 시점                   ┐
│ Branches │ 원본/분기/복원 예시                               │
│ 방법론   │ 실측 vs 추정 / 지원 범위 / 전력 불확실성           │
│ 출처     │ 데이터 버전·허가 범위·정정 경로                    │
└──────────┴───────────────────────────────────────────────────┘
```

## S14 Admin / Import Review

```text
┌ Admin · actor · environment · 접근 권한                     ┐
│ Catalog    │ (source) (CSV/JSON) [staging import]             │
│ Imports    ├ 행 ─ SKU ─ 오류 ─ 중복 후보 ─ 권한 ─ 수정 ─────┤
│ Sources    │ —    —     —      [비교]       미확인           │
│ Rules      ├ 기존/신규 version diff · 검증 보고서            │
│ Operations │ [오류 수정] [검토 후 게시] [취소]              │
│            ├ history · checksum · actor · rollback          │
└────────────┴─────────────────────────────────────────────────┘
```

가격·벤치마크 import는 동일 구조에서 전용 필드/검증을 바꾼다. source 화면은 수집·보관·파생·상용·재배포 권한, evidence와 만료일. rules는 선언 diff와 회귀 결과. operations는 오류·request ID·감사 로그·버전 철회.

## 작은 화면과 공통 예외

```text
┌ Simbly [메뉴]                      ┐
│ build / branch / 저장 / Demo       │
│ (Builder / Simulation / …)         │
│ 부품 단일 열 / 비교 원본·대안 tab  │
│ —                                  │
├ [Inspector: 오류 — / 총액 —] ──────┤
│ drawer로 요약·문제 해결            │
└────────────────────────────────────┘
```

modal/drawer·confirm·권한 차단·404·offline banner·timeout·복구 dialog는 [화면 명세](SCREEN_SPECIFICATION.md)의 공통 상태를 적용한다. UI 검토는 S01–S14 모두의 정보 순서, 주요 행동과 실패 복구 경로를 대상으로 한다. 3D와 추정 결과의 시각적 디테일은 이번 단계에서 확정하지 않는다.
