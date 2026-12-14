> README 간결화 이전의 전체 실행 화면·기술 설명·측정 조건·기여 기록을 보존한 상세 문서입니다. 실행 명령은 저장소 루트 기준입니다. 현재 상태와 최신 검증 요약은 [README](../README.md)를 참고하세요.

# Simbly

## 소개

**노트북 사양의 차이를 숫자 대신 직접 겪어 보는 체험형 웹앱**

같은 작업을 조건만 바꿔 실행하고 차이를 비교합니다. 메모리·CPU·GPU·저장 공간을 체험하며 정한 기준은 **작업과 기준**에 저장됩니다.

AI 코딩 도구를 활용해 기획·구현한 개인 프로젝트입니다.

## 바로 써 보기

**[simbly-six.vercel.app](https://simbly-six.vercel.app)** · 설치나 로그인 없이 브라우저에서 실행됩니다.

- **메모리** · 함께 쓸 app의 창을 쌓고 사용량을 16·24·32GB와 비교합니다. 직접 고른 용량이 기준으로 저장됩니다.
- **CPU** · 사진 32장을 빠른 조건부터 한 단계씩 내보내고, 끝날 때마다 그만큼 기다려도 괜찮은지 답합니다.
- **GPU** · 부드러움·반응 속도·끊김 가운데 하나를 골라, 좋은 조건부터 한 장면씩 움직여 보고 괜찮은지 답합니다.
- **저장 공간** · 파일을 담아 남은 용량을 보고, 전송 속도별로 걸리는 시간을 비교합니다. 직접 고른 용량과 속도가 기준으로 저장됩니다.

CPU와 GPU의 기준은 직접 겪고 '괜찮음'이라고 답한 마지막 단계입니다. 첫 단계부터 '불편함'이면 저장하지 않고, 답하기 전에는 그 단계의 숫자를 보여 주지 않습니다. 조건을 나란히 놓는 '직접 비교'와 상세 비교의 CPU·GPU 탭은 수치만 비교하며 기준을 저장하지 않습니다. **작업과 기준**은 기준을 문장으로 보여 주고, 카드마다 사양표에서 찾아볼 곳을 한 줄로 안내합니다.

## 실행 화면

| 메모리 | 저장 공간 |
| :---: | :---: |
| ![app 창을 쌓아 메모리 사용량과 용량별 남는 양을 확인하는 화면](screenshots/memory.jpg) | ![파일을 담아 용량별 남는 공간을 비교하는 화면](screenshots/storage.jpg) |

| CPU 단계로 찾기 | CPU 직접 비교 · 코어별 타임라인 |
| :---: | :---: |
| ![사진 32장을 한 단계 내보낸 뒤 그만큼 기다려도 괜찮은지 답하고 다음 단계로 넘어가는 CPU 체험](screenshots/cpu.gif) | ![세 처리 조건의 사진 조각을 코어별 작업 막대로 나란히 표시한 직접 비교 화면](screenshots/cpu-cores.jpg) |

![GPU 단계로 찾기: 게임 장면 하나를 움직여 본 뒤 괜찮은지 답하고 다음 단계로 넘어가는 화면](screenshots/gpu.gif)

| GPU 풍경 장면 · 기준을 찾은 뒤 | GPU 직접 비교 · 다크 모드 |
| :---: | :---: |
| ![풍경 장면에서 세 단계에 답한 뒤 내 기준과 지나온 단계의 답이 표시된 화면](screenshots/gpu-landscape.jpg) | ![다크 모드에서 두 프레임 조건의 풍경 장면을 나란히 놓은 직접 비교 화면](screenshots/dark-gpu-landscape.jpg) |

![네 체험에서 정한 기준을 문장과 '사양표에서 찾는 곳' 안내로 정리한 작업과 기준 화면](screenshots/records.jpg)

| 모바일 CPU | 모바일 GPU | 모바일 메모리 |
| :---: | :---: | :---: |
| ![모바일 CPU 체험: 1단계를 내보낸 뒤 괜찮음·불편함으로 답하는 화면](screenshots/mobile-cpu.jpg) | ![모바일 GPU 체험: 1단계 장면을 움직여 본 뒤 괜찮음·불편함으로 답하는 화면](screenshots/mobile-gpu.jpg) | ![모바일 메모리 체험](screenshots/mobile-memory.jpg) |

## 체험 조건과 한계

모든 체험 조건은 **가상 예시**입니다. 같은 작업에서 조건 하나만 바꿔 *내가 느끼는 차이*를 확인하는 도구이며, 특정 노트북·칩의 실제 성능이나 구매 추천이 아닙니다. 값과 근거 분류는 [`data/service/demo1.json`](../data/service/demo1.json)에 있습니다.

| 체험 | 조건 |
| :--- | :--- |
| CPU | 가상 4코어 프로세서(코어당 1.0 CU/s) × 1.0·1.5·2.0배, 32조각, 보정 수준별 조각당 0.4·0.75·1.25 CU |
| GPU | 30·45·60 fps, 추가 입력 지연 0·60·150 ms, 간격 흔들림 3% 또는 35%(+1.2초마다 평균 60 ms 끊김) |
| 메모리 | app별 가상 사용량(GB, 화면에서 수정 가능). app 공식 최소·권장 메모리는 [`app-requirements.json`](../data/service/app-requirements.json)에 따로 두고 합산하지 않음 |
| 저장 공간 | 가상 파일 크기, 시스템 예약 30GB(예시), 전송 속도 500·1,500·3,000 MB/s, 전송 시간 = 크기 ÷ 속도 |

- 화면에는 가상 체험·실측·모델 추정·미확인을 구분해 표시합니다.
- GPU 화면 갱신 간격은 headless 브라우저에서만 검증했고, 입력 지연 실측 검증은 실패 상태로 남아 있습니다([`validation-status.json`](../data/validation-status.json)). 실제 체감 지연은 기기와 모니터에 따라 다릅니다.
- 연구용 실측은 기준 기기 한 대(MacBook Air M2)에서만 했고, 네 체험의 조건은 실측값이 아닙니다. 측정 도구와 기록은 [`research/README.md`](../research/README.md)에 있습니다.
- **아직 사용자 검증 전입니다.** 사양표의 숫자만 볼 때보다 차이를 더 잘 이해하게 되는지는 사람을 대상으로 확인하지 않았습니다. 관찰 계획만 [`USER_OBSERVATION_PLAN.md`](service/USER_OBSERVATION_PLAN.md)에 있습니다.
- 계산 엔진은 시계·난수를 직접 쓰지 않아 같은 조건과 입력이면 같은 결과를 냅니다. 다만 GPU 장면의 카메라 위치는 삼각함수 구현 차이로 브라우저 엔진마다 소수 15번째 자리 정도가 다를 수 있습니다([재현성](service/ENGINE_ALGORITHMS.md#5-재현성)).
- 체험 화면의 fps · 지연 · 끊김은 엔진이 계산한 가상 조건(시뮬레이션)입니다. 이 웹앱 코드가 화면을 제때 그리는지는 따로 실측했고, 성능 개선 수치로는 아래 두 가지만 씁니다. 둘 다 개선 전(`482e757`)과 개선 후 코드를 같은 컴퓨터(Apple M2 · 16GB)에서 같은 스크립트로 번갈아 실행한 값입니다([측정 조건과 한계](service/FRAME_PERFORMANCE.md)).
  - **긴 작업 57개 → 0개** · GPU 직접 비교를 스크립트 입력으로 60초 동안 끄는 동안, CPU를 4배 감속(CDP `Emulation.setCPUThrottlingRate`)한 headless Chromium 159에서 Long Tasks API가 보고한 50 ms를 넘는 작업의 수입니다. 개선 전은 3회 중앙값, 개선 후는 모든 반복에서 0개입니다.
  - **입력 지문 계산 약 23~27 ms → 약 0.07 ms** · 상태 갱신 1회(약 0.5초마다)에 하는 입력 지문 계산만을 Node.js 26에서 잰 마이크로벤치마크입니다. 합성 드래그 입력 약 3,600개(60 Hz × 60초 분량)와 비교 장면 2개에 각 버전의 호출 방식을 그대로 적용했고, 3번 실행(각 10회 반복)의 실행별 중앙값입니다. 화면 그리기를 포함한 프레임 시간이 아닙니다.
  - headless 브라우저 · CPU 감속 · 스크립트 입력은 인위적인 조건입니다. 실물 저사양 기기와 실제 손 입력에서는 확인하지 않았습니다.
- 화면 반응 자체가 조건마다 달라지는 것은 GPU 체험입니다. CPU·저장 공간은 정한 배율과 속도로 계산한 기다리는 시간을, 메모리는 사용량 계산을 장면으로 보여 줍니다.

## 공개 시연과 검증 범위

- 현재 공개 서비스에서는 메모리·CPU·GPU·저장 공간 체험을 제공합니다. 단계별 체험과 직접 비교는 서로 다른 사용자 흐름입니다.
- 성능 개선은 고도화 브랜치의 코드와 실험 조건을 대상으로 했으며, 공개 배포본의 전체 성능을 보증하지 않습니다.
- 고도화 커밋 `45668e7`의 GitHub Actions에서 서비스 검사와 Chromium·Firefox·WebKit E2E 작업 4개가 성공했습니다. 하드웨어 실측과 실제 사용자 검증을 대신하지 않습니다.

## 기술 구성과 데이터 흐름

HTML·CSS·브라우저 ES 모듈로 동작하며 장면은 Canvas 2D로 그립니다. 계산 엔진은 화면과 Node 테스트에서 함께 사용하고, 사용자가 고른 기준은 브라우저 localStorage에 저장합니다. 서비스와 연구 화면은 Vercel에서 정적 파일로 제공합니다. [배포 설정](../vercel.json)

```mermaid
flowchart LR
    User["사용자 조작<br/>(app 선택 · 내보내기 · 장면 끌기)"] --> UI["체험 화면<br/>web"]
    Data[("입력값 · 공식 조건<br/>demo1.json · app-requirements.json")] --> Engine
    UI -->|조건| Engine["계산 엔진 engine<br/>DES · Frame · Memory · Storage"]
    Engine -->|실행 기록| UI
    UI -->|고른 기준| Store[("localStorage")]
    Store --> Records["작업과 기준"]
    UI -->|연구 링크| Research["별도 연구 진입<br/>research/index.html"]
    Evidence[("연구 근거 등록부 · 측정 기록")] --> Research
    Research --> ResearchEngine["연구 엔진<br/>research/engine"]
```

- **보관된 기능** · MacBook 구성과 모델·예산 비교의 예전 주소는 메모리 체험으로 연결합니다. 예전 구성 기록은 계속 읽습니다.
- **연구 화면** · 바닥글의 연구 자료에서 실측 근거와 검증 절차를 보여 주는 별도 화면을 엽니다. [연구 안내](../research/README.md)
- **이전 구현** · 초기 PC 구성 플랫폼과 단계별 기록을 보관했습니다. [archive/pc-platform](https://github.com/zohijin-k/Simbly/tree/archive/pc-platform)
- **CSS 구성** · 공통 토큰·기본 요소·배치·컴포넌트와 화면별 스타일을 나눕니다. 화면 폭 분기는 900px 미만이며 연구 스타일은 필요할 때 불러옵니다.

## 기술적으로 집중한 부분

| 주제 | 내용 | 코드 |
| :--- | :--- | :--- |
| 시뮬레이션 알고리즘 | CPU 체험은 사건 구동 시뮬레이션으로, 단계마다 정책에 따라 스레드별 처리 속도를 정하고 다음 사건(조각 완료 · 도착)까지 시간을 한 번에 건너뜁니다. GPU 체험은 시드 난수로 프레임 계획을 만들고, 입력을 240 Hz 고정 간격으로 적분해 카메라를 움직입니다. | [`engine/shared/des.mjs`](../engine/shared/des.mjs) `simulate` · [`engine/frame-engine.mjs`](../engine/frame-engine.mjs) `createFramePlanner` · `createIntegrator` |
| 독립적인 계산 엔진 | `engine/`은 DOM · 시계 · 타이머 · `Math.random` · 네트워크를 쓰지 않고 `engine/` 밖 모듈을 가져오지 않습니다. 그래서 화면과 Node 테스트가 같은 코드를 쓰고, 반복 · 계산 순서 · 별도 프로세스 · 세 브라우저에서 같은 입력이 같은 결과를 내는지 테스트합니다. | [`engine/`](../engine) · [`engine-purity.test.mjs`](../tests/engine/engine-purity.test.mjs) · [`engine-reproducibility.test.mjs`](../tests/engine/engine-reproducibility.test.mjs) · [`engine-reproducibility.spec.mjs`](../tests/e2e/engine-reproducibility.spec.mjs) |
| 렌더링 병목 분석과 성능 최적화 | 긴 드래그에서 화면 갱신을 놓치는 원인을 측정으로 좁혀, 상태 갱신마다 입력 기록 전체를 다시 해시하던 지문 계산을 새 입력만 해시하는 증분 계산으로 바꿨습니다. 증분 값이 전체 계산과 같은지는 테스트로 고정했습니다. 수치는 위 "체험 조건과 한계"에 있습니다. | [`engine/frame-engine.mjs`](../engine/frame-engine.mjs) `createInputFingerprinter` · [`web/components/frame-lanes.js`](../web/components/frame-lanes.js) · [`input-fingerprint.test.mjs`](../tests/engine/input-fingerprint.test.mjs) · 측정 도구 [`frame-bench.mjs`](../tools/frame-bench.mjs) · [`fingerprint-per-update-bench.mjs`](../tools/fingerprint-per-update-bench.mjs) |
| 입력값 검증과 경계 조건 | 설정은 빈 목록 · 범위 밖 배율 · 음수 · NaN을 거부하고, 장면 입력은 유한하지 않은 값을 기록 전에 막습니다. 저장된 기록은 복원 단계에서 먼저 걸러, 비정상 값이 있어도 화면 계산이 멈추지 않습니다. | [`engine/service/config.mjs`](../engine/service/config.mjs) `loadServiceConfig` · [`engine/frame-engine.mjs`](../engine/frame-engine.mjs) `logInput` · [`engine/configuration/state-codec.mjs`](../engine/configuration/state-codec.mjs) `decodeState` · [`engine-boundaries.test.mjs`](../tests/engine/engine-boundaries.test.mjs) · [`stored-state-guards.test.mjs`](../tests/engine/stored-state-guards.test.mjs) |

2026년 12월의 엔진 경계 검사 보강, 렌더링 병목 수정, 테스트 · 측정 도구 · 문서 보강은 AI 에이전트가 작성하고 작성자가 지시 · 검토했습니다.

## 저장소 구성

| 경로 | 내용 |
| :--- | :--- |
| [`web/`](../web) | 서비스 화면·컴포넌트·CSS·기록 저장 |
| [`engine/`](../engine) | 체험 계산과 기록 형식 검증 |
| [`data/service/`](../data/service) | 체험 입력값과 app 공식 요구 조건 |
| [`research/`](../research) | 연구 화면·엔진·측정·근거 등록부 |
| [`tests/`](../tests) | 서비스·연구·브라우저·타입 검사 |
| [`tools/`](../tools) | 저장소와 문서 검사 도구 |
| [`docs/`](../docs) | 설계와 검증 기록 |

## 개발

```sh
npm ci
npx playwright install chromium firefox webkit
npm run dev
npm test
npm run test:e2e
npm run test:research
npm run test:research:external
npm run typecheck
```

로컬 서비스는 `http://127.0.0.1:4317/web/`에서 열립니다.

[개발 및 검증 상세](service/DEVELOPMENT.md) · [엔진 알고리즘 · 복잡도 · 재현성](service/ENGINE_ALGORITHMS.md) · [화면 수치의 출처 분류](service/NUMBER_PROVENANCE.md) · [프레임 처리 성능 측정](service/FRAME_PERFORMANCE.md)

## 사진 출처

CPU 체험의 풍경 사진은 Mark Burnett의 [Scenic View Of Mountains](https://www.pexels.com/photo/scenic-view-of-mountains-1095817/)(Pexels, [Pexels 라이선스](https://www.pexels.com/license/))입니다. 체험 화면의 `완료 시간과 근거`에도 같은 출처를 표시합니다. 기록은 [`credits.json`](../web/assets/work-scenes/credits.json)에 있습니다. 이 사진을 포함한 제3자 자산의 이용 조건은 [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)에 정리했습니다.

## 라이선스

이 저장소 자체에는 별도의 라이선스를 적용하지 않습니다(`LICENSE` 파일 없음). 저장소에 포함된 제3자 코드 · 사진과 개발 의존성, 사양 데이터의 출처와 상표는 각자의 라이선스와 이용 조건을 따르며 [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)에 정리했습니다.
