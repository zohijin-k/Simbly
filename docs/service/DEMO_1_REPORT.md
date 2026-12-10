# Demo 1 Report — Service Phase 1: Interactive Performance Experience

2026-11-30 KST · Simbly · *Find your performance.* · 개발 프로토타입 (공개 출시 승인 아님, 새 릴리스 후보 아님)

관련 문서: [DEMO_1_SCOPE](DEMO_1_SCOPE.md) · [DEMO_1_GUIDE](DEMO_1_GUIDE.md) (시연 순서·실행) · [SERVICE_ROADMAP](SERVICE_ROADMAP.md) (Phase 2 계획) · [BLD-1 결함 기록](../research-history/BLD-1_PNG_HASH_DEFECT.md)

## 1. 결과 요약

- 컴퓨터 입문자가 CPU·GPU·Memory·Storage의 차이를 **직접 조작하며 비교하는** 작동형 Demo 1을 구현했다. 실행은 `node v3/server.mjs` 한 줄이다.
- 첫 화면은 설명 대신 네 가지 체험의 **작동하는 프리뷰**다. 실제 엔진이 돌고 사용자 조작으로 상태가 바뀐다.
- **MacBook Air (13-inch, M5)** 구성 가이드는 Apple 공식 지원 문서(2026-11-30 확인)의 옵션만 쓴다. 각 옵션을 관련 체험과 연결하되 성능 수치는 붙이지 않는다.
- 모든 비교 수치는 그 자리에서 엔진이 계산한다. E2E가 화면의 숫자를 Node에서 같은 엔진으로 다시 계산해 일치를 확인한다.
- 테스트: 단위 **169/169**(서비스 엔진 19 포함), Demo 1 E2E **15/15**, 연구 화면 회귀 E2E **25/25**. 실제 Chromium 159에서 실행했다.
- 기존 엔진과 연구 결과는 그대로다. 해시 고정 DES, rc 아카이브, v2·v3 원본, 등록 프로토콜 모두 변경 없음을 테스트로 확인했다. 추가 Blender·Windows 실측과 측정 큐 실행은 하지 않았다.

## 2. 구현한 것

| 화면 | 주소 | 구현 내용 |
|---|---|---|
| Starter | `#/` | CPU(1.0x vs 2.0x 같은 작업 실행), GPU(60 vs 30 fps·지연·간격, 드래그), Memory(16 vs 32GB, 작업 추가), Storage(500 vs 3,000 MB/s 복사) 프리뷰. 가입이나 부품명 입력 없음. MacBook 가이드 진입 |
| Explore | `#/explore` | 항목마다 ‘사양표에서 보는 말 / 경험하게 되는 차이 / 뜻하지 않는 것’과 라이브 프리뷰, 체험 링크 |
| CPU Studio | `#/studio/cpu` | 복잡도 3단계, 조건 1.0x·1.5x·2.0x 중 2개 이상 선택, 실행·일시정지·초기화, 실행 횟수, 32조각 진행·완료 상태, 완료 시간 표(배율·단축 시간), 충분 선택 |
| GPU Studio | `#/studio/gpu` | 레인별 fps(30·45·60), 추가 지연(0·60·150 ms), 간격(일정·불규칙)을 독립 설정. 2–3개 레인, 비교 프리셋 3종, 나란히 보기와 하나씩 보기(같은 입력 재적용), 같은 입력 다시 재생, 화면·브라우저 한계 감지, 엔진 계산 프레임 간격 표 + 브라우저 실측 표시 간격 |
| Memory Studio | `#/studio/memory` | 가상 프로그램 9종 실행·종료, 작업 데이터 4종 추가·제거, 수요 GB 직접 수정, 예시 조합 4종, 16·24·32GB 동시 수용 판정(남은 용량·초과 수요), 초과 시 동작은 Unknown |
| Storage Studio | `#/studio/storage` | 앱·게임·사진·영상 추가·제거, 용량별 사용·남은 공간, 가득 차면 넣지 못한 파일 표시, 10진·2진 단위와 시스템 예약 구분, 같은 파일을 3개 속도로 복사(10배속 재생, 가상 시간 표시), 공간이 모자라면 복사 거부 |
| Compare | `#/compare/<체험>` | 현재 Studio 설정을 엔진에서 다시 계산한 표, 동기화 재실행(CPU·Storage), 용량×속도 표(용량이 시간을 바꾸지 않음을 보여줌), 충분 선택, 체험 결과 요약, JSON 내보내기 |
| MacBook 구성 가이드 | `#/mac` | 칩(10코어 CPU · 8/10코어 GPU), 통합 메모리(16/24/32GB), SSD(512GB/1/2/4TB). 의미 설명, 옵션 선택, 관련 체험 버튼(선택한 용량을 Studio에서 강조, 4TB 레인 추가), ‘연결하지 않는 것’ 명시, 내 선택 기준 요약 |
| My Specs | `#/my-specs` | Demo 1 체험 요약을 위에, 기존 연구 성능 목표(spec-intelligence)를 아래에 그대로 둔다 |

**기존 기능 보존:** 이전 Starter는 `#/lab`으로 옮겼다. 연구 Studio·Compare(`#/studio|compare/<render-job|dev-build|frame-experience|blender-render>`), Simulations, Packs, Study는 그대로 동작한다. 전역 메뉴는 Starter · Explore · Studio · Compare · MacBook 가이드 · My Specs다. 연구 화면은 푸터와 각 화면의 ‘연구 시뮬레이션’ 링크에서 들어간다.

## 3. 엔진 재사용 내역

| 기존 자산 | 재사용 방식 | 변경 |
|---|---|---|
| v2 Discrete Event Engine `lab/v2/sim/engine.mjs` (simbly-sim-0.1.0, SHA256 고정) | CPU 체험의 32조각 렌더 작업 계산 (`simulate`, fairShare) | 없음 (해시 테스트 통과) |
| v3 Task Completion `task-engine.mjs` | `tilesFromTrace`, `lifecycleAt`로 대기·실행·완료 상태 재현 | 없음 |
| v3 Frame Experience Engine `frame-engine.mjs` | GPU 조건 검증, 프레임 계획, 단일 입력 로그, 지연 적용, 표시 가능성, 리플레이 | 없음 |
| Evidence Registry `evidence.mjs` | Demo 1 레코드 6개를 같은 validator로 검증. 모든 수치를 `evidenced(..., "Illustrative")`로 생성. 초과 동작은 `unknown()` | 없음 |
| 공유 재생 시계 `components/playback.js` | CPU·Storage 레인의 같은 시작 신호와 일시정지 | 없음 |
| 렌더 레인 `components/render-lanes.js` | CPU 체험과 프리뷰 | 선택 옵션 `modeText` 추가 (기본 동작 동일) |
| 프레임 레인 `components/frame-lanes.js`, `scene.js` | GPU 체험과 프리뷰 | 없음 |
| 디자인 토큰 `styles.css`, `ui.js` | 라이트·다크, 버튼, 세그먼트, 근거 태그, transport | 없음 (`service.css` 추가) |

**새 코드:** `v3/engine/service/` (config, cpu, gpu, memory, storage, summary — DOM 없음, Node와 브라우저 공용), `v3/data/service/demo1.json`, `macbook-options.json`, `v3/web/views/service/*`, `v3/web/components/service/*`, `v3/web/service.css`.

## 4. 데이터 신뢰성

| 값 | 등급 | 표시 |
|---|---|---|
| CPU 배율·작업량, fps·지연·간격, 메모리 수요, 파일 크기·예약 공간·전송 속도 | **Illustrative** (레코드 `ill.svc.*` 6개) | 화면마다 ‘가상 조건’ 배너, 수치마다 ◇ 예시 |
| 브라우저 화면 갱신 주기, 표시 간격 | **Measured** (이 브라우저만) | ● 실측. 기존 FX·EVP 규칙과 같음 |
| 메모리 초과 시 압축·스왑·지연, 실제 입력→빛, 이 MacBook의 SSD 속도와 CPU·GPU 성능 | **Unknown** | ? 미확인. 값을 표시하지 않음 |
| MacBook 판매 옵션 | 제품 사양 (성능 근거 아님) | 출처 URL, 2026-11-30 확인 |

**자동 연결 차단:** `loadMacOptions`는 옵션에 성능 필드(speedup·fps·seconds 등)가 있으면 로드를 거부한다(단위 테스트). 선택 요약의 `performance`는 항상 `null`이다. 실제 구매용 사양 추천 차단(`exploreSpecs` limited 모드)도 그대로 유지했다.

**MacBook 출처:** Apple, “MacBook Air (13-inch, M5) - Tech Specs”, https://support.apple.com/en-us/126320 — 2026-11-30 확인. 페이지에 게시일 표시는 없다(‘Data accurate as of product launch’). 어떤 GPU가 기본 구성인지 문서에 없어 화면에 그대로 적었다. SSD 속도가 문서에 없어 Unknown으로 두었다.

## 5. 완료 기준 점검

| # | 기준 | 결과 | 근거 |
|---|---|---|---|
| 1 | Starter에서 즉시 체험 | ✔ | E2E “Starter” — 프리뷰 4개 조작, 가입 폼 없음 |
| 2 | 네 가지 체험 작동 | ✔ | E2E CPU·GPU·Memory·Storage Studio |
| 3 | 2개 이상 조건을 동일 입력으로 비교 | ✔ | 같은 작업 지문(CPU), 같은 입력 지문(GPU, 순차 모드 포함), 같은 작업 조합(Memory), 같은 파일(Storage) |
| 4 | 조작과 설정이 엔진 결과에 반영 | ✔ | 복잡도·배율·fps·지연·간격·수요 수정·파일 추가가 표와 레인에 반영 (E2E) |
| 5 | 체험 결과와 수치 일치 | ✔ | 레인의 ‘완료 X s’ = 결과 표 = Node 엔진 재계산 (CPU·Storage·GPU·Memory·Compare) |
| 6 | MacBook 가이드와 체험 연결 | ✔ | 옵션 → 체험 버튼 → 용량 강조·4TB 레인. 수요와 판정은 그대로 (E2E) |
| 7 | 가상 조건과 실제 근거 구분 | ✔ | 배너, 근거 태그, ‘연결하지 않음’ 문구 3개, 문구 검사 (E2E) |
| 8 | 3–5분 시연 흐름 | ✔ (구성) | 시연 순서 약 4분([GUIDE](DEMO_1_GUIDE.md)). 자동화 흐름 14.8 s. 사람이 진행한 시연 시간은 아직 측정하지 않음 |
| 9 | 기존 엔진·연구 결과 보존 | ✔ | integrity 테스트(DES 해시, rc 아카이브, 보존 파일, fingerprint, gate NOT PASSED), registry 재생성 일치, BLD-1·BLD-2 제안 해시 동일 |
| 10 | 실제 Chromium 전체 흐름 검증 | ✔ | `service.e2e.mjs` 15/15 (Chromium 159.0.8154.6, headless) |

## 6. 테스트 결과

| 테스트 | 명령 | 결과 |
|---|---|---|
| 단위 (전체) | `node --test v3/tests/` | **169/169 pass** |
| 서비스 엔진 단위 | `node --test v3/tests/service.test.mjs` | 19/19. 설정·근거, MacBook 출처와 성능 필드 거부, CPU(DES, 같은 작업, 1/배율, 수명주기), GPU(축 독립, 엔진 수치, 표시 한계, 동기 입력·리플레이), Memory(수요 합, 용량별 판정, Unknown, 수정·종료), Storage(단위, 용량 독립 전송 시간, 가득 참·복사 거부, 진행), 요약 |
| Demo 1 E2E | `node v3/tests/e2e/service.e2e.mjs` | **15/15 pass**, 67.5 s → `v3/results/service-e2e-results.json` |
| 연구 화면 회귀 E2E | `node v3/tests/e2e/starter.e2e.mjs` | **25/25 pass** (실제 tsc 로컬 실행 포함) → `v3/results/e2e-results.json` (이전 결과는 `e2e-results.before-service-phase1.json`에 보관) |
| 근거 재생성 | `node v3/tools/build-evidence.mjs --check` | up to date |
| ESLint | `npx eslint v3/engine/service v3/web v3/tests/...` | 0 문제 |

**E2E 측정값 (이 기기, headless):** 화면 갱신 60 Hz 감지. 메모리 체험 중 JS 힙 증가 0 MB(실제 메모리 할당 없음). 390px 너비에서 서비스 화면 8개 모두 가로 넘침 0 px. axe 위반 중 critical·serious 0개, moderate `heading-order` 2건(CPU Studio, Compare CPU). 테스트 당시 load average 약 3.9–4.5(다른 프로젝트 작업 진행 중).

**연구 E2E 수정 내역:** Starter가 `#/lab`으로 옮겨져서 회귀 테스트의 Starter 주소만 `#/lab`으로 바꿨다(검사 내용은 변경 없음). 해시만 바꾸는 이동에서는 포커스가 남으므로, 원래처럼 Starter는 전체 페이지 로드로 연다. `#/lab`도 첫 Tab이 ‘본문으로 건너뛰기’에 가도록 맞췄다. My Specs의 요약 섹션 이름이 겹치던 문제(`data-section="summary"`)는 서비스 쪽을 `svc-summary`로 바꿔 해결했다.

## 7. 스크린샷

`v3/results/screenshots/service/` — 01 Starter · 02 Explore · 03 CPU · 04 GPU · 05 Memory · 06 Storage · 06a Storage 가득 참(복사 거부) · 07 Compare 요약 · 07a–d Compare CPU·Storage·Memory·GPU · 08 MacBook 가이드 · 09 My Specs · 10–13 다크 모드(Starter·Memory·GPU·MacBook) · 14 390px(Starter·Storage).

## 8. 미지원·한계

| 항목 | 상태 |
|---|---|
| 실제 MacBook 성능 (CPU 배수, GPU 8코어 vs 10코어, SSD 속도) | 미지원 (Unknown). 측정 근거 없음 |
| 실제 상품·가격·구매 추천, 게임별 FPS | 제외 범위 |
| 메모리 부족 시 느려지는 정도 | 예측하지 않음 (Unknown) |
| 실제 파일 복사 속도의 변동(작은 파일 다수, 발열, 연결 방식) | 일정 속도로 가정. 화면에 명시 |
| 45 fps를 60 Hz 화면에서 볼 때 | 갱신 1번·2번이 번갈아 쓰여 ‘일정’도 조금 고르지 않게 보인다. 화면 한계로 표시 (실측: 표시 간격 중앙 16.7 ms) |
| 120 Hz 이상 화면 | 감지 로직만 있음. 고주사율 기기에서 검증하지 않음 |
| 사람 대상 시연 시간과 이해도 | 측정하지 않음 → Service Phase 2 사용성 검증 |
| 접근성 moderate 2건 (heading-order) | 남아 있음 → Phase 2 |
| 모바일 | 반응형 레이아웃만. 터치 조작은 프레임 레인 기존 지원 수준 |
| 공개 배포, 인증, Next/Spring 통합, 3D 조립, Model C | 제외 범위 |

## 9. 보존과 측정 관련

- 측정 큐는 실행하지 않았다. 테스트 전 `v3/results/.measuring`가 없는 것을 확인했다(서비스 E2E는 이 파일이 있으면 시작을 거부한다). 다른 프로젝트의 프로세스는 건드리지 않았다.
- BLD-1 PNG 해시 결함을 [별도 문서](../research-history/BLD-1_PNG_HASH_DEFECT.md)에 기록했다. BLD-2는 파일 무결성(I1)과 픽셀 동일성(I2)을 분리하고, 독립 검증 조건(V1–V6: 이중 디코더, 양성·음성·손상 대조, 사전 해시 고정, 보존 파일로 재현)을 넣은 후보 `v3/validation/BLD-2.protocol.candidate.json`로 준비했다. 미등록이고 미실행이다. 기존 제안 파일은 그대로 두었다.

## 10. 후속 — Service Phase 2

[SERVICE_ROADMAP](SERVICE_ROADMAP.md#다음-우선순위) 참고. 우선순위:

1. 입문자 사용성 검증을 사전 등록하고 실행한다(이해도, 과제 완료, 시연 시간).
2. 시연 피드백으로 문구와 흐름을 다듬는다.
3. GPU 화면 한계 안내를 보강하고 120 Hz 검증을 한다.
4. CPU 실측 탭을 분리해서 연결한다(가상과 섞지 않음).
5. 메모리 예시 값의 출처를 보강한다.
6. 접근성 moderate 2건을 정리한다.
7. 엔진 단계의 대기 결정을 진행한다: BLD-1 판정 창, BLD-2 승인, R2 실측.
