# Simbly

**노트북 사양의 차이를 숫자 대신 직접 겪어 보는 체험형 웹앱**

사양표의 16GB, 1.5배, 60fps 같은 숫자로는 그 차이가 내 작업에서 어떻게 느껴지는지 알기 어렵습니다. Simbly는 같은 작업을 조건만 바꿔 나란히 실행합니다. 메모리·CPU·GPU·저장 공간의 차이를 화면에서 직접 겪어 보고, 나에게 충분한 기준을 고르면 그 기준이 기록으로 남습니다.

## 바로 써 보기

**[simbly-six.vercel.app](https://simbly-six.vercel.app)** · 설치나 로그인 없이 브라우저에서 바로 실행됩니다.

- **메모리**에서 함께 쓸 app을 고르면 작업 창이 쌓이고, 사용량을 16·24·32GB와 비교합니다.
- **CPU**에서 `사진 32장 내보내기`를 누르면 같은 보정 작업이 처리 속도 1.0·1.5·2.0배로 동시에 진행됩니다. 도중에 `멈추기`로 멈췄다가 `이어서 보기`로 계속할 수 있고, 끝난 뒤 기다릴 만한 완료 시간을 고릅니다.
- **GPU**에서 장면을 누른 채 좌우로 끌면 두 화면이 각자의 프레임 조건으로 따라옵니다. 부드러움(프레임 수), 반응 속도(입력 지연), 끊김(간격 흔들림)을 비교해 편한 쪽을 고릅니다.
- **저장 공간**에서 파일을 담아 용량을 채우고, 전송 속도에 따라 파일을 옮기는 시간을 비교합니다.
- CPU·GPU의 `작동 원리`를 켜면 장면 대신 엔진이 계산한 기록이 보입니다. CPU는 코어별 작업 타임라인, GPU는 새 장면·반복 장면·입력 반영 타임라인입니다.
- 네 체험을 마치면 **작업과 기준**에서 고른 기준을 한눈에 보고 다시 열 수 있습니다.

![같은 사진 32장 보정 작업이 기준 속도·1.5배·2배 처리에서 동시에 진행되는 CPU 체험](docs/screenshots/cpu.gif)

## 실행 화면

### 메모리 · 저장 공간

| 메모리 | 저장 공간 |
| :---: | :---: |
| ![브라우저·메신저·사진 편집·코딩 도구 창이 쌓이고 14.8GB 사용, 16GB 기준 1.2GB 남아 메모리 압박이 빠듯함으로 표시된 화면](docs/screenshots/memory.jpg) | ![앱 묶음과 사진을 담아 55GB가 필요하고 512GB·1TB·2TB별 남는 공간을 비교하는 화면](docs/screenshots/storage.jpg) |

메모리는 app 창을 열수록 사용량 막대와 압박 단계(여유·빠듯함·부족)가 바뀝니다. 저장 공간은 내 파일과 시스템 예약 공간을 나눠 표시합니다.

### CPU · 작동 원리

| 내보내는 중 | 작동 원리: 코어별 타임라인 |
| :---: | :---: |
| ![세 처리 속도의 사진 격자가 서로 다른 속도로 보정되는 중간 화면](docs/screenshots/cpu-export.jpg) | ![4개 코어가 사진 조각을 나눠 처리한 막대가 6초·4초·3초에 끝나는 타임라인](docs/screenshots/cpu-cores.jpg) |

코어 수를 늘려 배속을 만들지 않습니다. 같은 4코어 가상 프로세서의 처리량만 바꿔, 32개 조각이 코어에 어떻게 나뉘어 언제 끝나는지를 엔진 실행 기록 그대로 그립니다.

### GPU · 작동 원리

![게임 장면이 움직이는 동안 A 화면(초당 60장)과 B 화면(초당 30장)의 새 장면·반복 장면 타임라인이 갱신되는 화면](docs/screenshots/gpu.gif)

| 풍경 장면 | 다크 모드 |
| :---: | :---: |
| ![언덕과 숲, 길이 있는 풍경 장면을 두 프레임 조건으로 나란히 비교하는 화면](docs/screenshots/gpu-landscape.jpg) | ![밤하늘 아래 숲과 길이 있는 풍경 장면을 비교하는 다크 모드 화면](docs/screenshots/dark-gpu-landscape.jpg) |

GIF는 초당 15장이라 실제 부드러움 차이는 담기지 않습니다. 차이는 [데모](https://simbly-six.vercel.app/v3/web/#/studio/gpu)에서 직접 장면을 끌어 확인할 수 있습니다. 타임라인의 채운 칸은 새 장면, 빈 칸은 같은 장면을 한 번 더 보여 준 것이고, ▼는 입력이 들어온 시점과 그 입력이 처음 반영된 장면을 잇습니다.

### 작업과 기준 · 모바일

![처리 속도 4.00초, 화면 움직임 60fps, 메모리 24GB, 저장 공간 1TB 기준이 카드로 정리된 작업과 기준 화면](docs/screenshots/records.jpg)

| CPU | GPU | 메모리 |
| :---: | :---: | :---: |
| ![모바일 CPU 체험](docs/screenshots/mobile-cpu.jpg) | ![모바일 GPU 체험](docs/screenshots/mobile-gpu.jpg) | ![모바일 메모리 체험](docs/screenshots/mobile-memory.jpg) |

> 예시 조건으로 촬영한 화면입니다. 데스크톱 1280×720에서는 작업 화면을 스크롤 없이 모두 쓸 수 있습니다.

## 체험 조건과 한계

모든 체험 조건은 **가상 예시**입니다. 같은 작업에서 조건 하나만 바꿔 *내가 느끼는 차이*를 확인하는 도구이며, 특정 노트북·칩의 실제 성능이나 구매 추천이 아닙니다. 값과 근거 분류는 [`v3/data/service/demo1.json`](v3/data/service/demo1.json)에 있습니다.

| 체험 | 조건 |
| :--- | :--- |
| CPU | 가상 4코어 프로세서(코어당 1.0 CU/s) × 1.0·1.5·2.0배, 32조각, 보정 수준별 조각당 0.4·0.75·1.25 CU |
| GPU | 30·45·60 fps, 추가 입력 지연 0·60·150 ms, 간격 흔들림 3% 또는 35%(+1.2초마다 평균 60 ms 끊김) |
| 메모리 | app별 가상 사용량(GB, 화면에서 수정 가능). app 공식 최소·권장 메모리는 [`app-requirements.json`](v3/data/service/app-requirements.json)에 따로 두고 합산하지 않음 |
| 저장 공간 | 가상 파일 크기, 시스템 예약 30GB(예시), 전송 속도 500·1,500·3,000 MB/s, 전송 시간 = 크기 ÷ 속도 |

- 화면에는 가상 체험·실측·모델 추정·미확인을 구분해 표시합니다.
- GPU 화면 갱신 간격은 headless 브라우저에서만 검증했고, 입력 지연 실측 검증은 실패 상태로 남아 있습니다([`validation-status.json`](v3/data/validation-status.json)). 실제 체감 지연은 기기와 모니터에 따라 다릅니다.
- 연구용 실측은 기준 기기 한 대(MacBook Air M2)에서만 했고, 네 체험의 조건은 실측값이 아닙니다. 측정 도구와 기록은 [`v3/README.md`](v3/README.md)에 있습니다.
- **아직 사용자 검증 전입니다.** 사양표의 숫자만 볼 때보다 차이를 더 잘 이해하게 되는지는 사람을 대상으로 확인하지 않았습니다. 관찰 계획만 [`USER_OBSERVATION_PLAN.md`](docs/service/USER_OBSERVATION_PLAN.md)에 있습니다.
- 화면 반응 자체가 조건마다 달라지는 것은 GPU 체험입니다. CPU·저장 공간은 정한 배율과 속도로 계산한 기다리는 시간을, 메모리는 사용량 계산을 장면으로 보여 줍니다.

## 기술 구성과 데이터 흐름

빌드 도구와 외부 패키지 없이 브라우저 ES 모듈로 동작합니다. 계산 엔진은 DOM에 의존하지 않아 브라우저와 Node 테스트가 같은 코드를 씁니다.

| 역할 | 구현 |
| :--- | :--- |
| 화면 | HTML, CSS, JavaScript(ES modules), 장면은 Canvas 2D로 직접 그림 |
| CPU 체험 | 이산 사건 시뮬레이션(`simbly-sim-0.1.0`)이 32개 조각을 코어에 배정하고, 실행 기록으로 사진 보정과 코어 타임라인을 그림 |
| GPU 체험 | Frame Experience Engine(`simbly-frame-0.2.0`)이 프레임 간격·흔들림·끊김과 입력 지연을 적용해 화면마다 보여 줄 장면을 결정 |
| 메모리·저장 공간 | 사용량·남는 공간·압박 단계, 전송 시간 계산 (`v3/engine/service/`) |
| 기록 | 브라우저 localStorage (로그인·서버 저장 없음) |
| 배포 | Vercel 정적 호스팅. 로컬 서버가 허용하는 경로만 올리고 같은 CSP(`script-src 'self'`)를 적용 ([`vercel.json`](vercel.json)) |

```mermaid
flowchart LR
    User["사용자 조작<br/>(app 선택 · 내보내기 · 장면 끌기)"] --> UI["체험 화면<br/>v3/web"]
    Data[("입력값 · 공식 조건<br/>demo1.json · app-requirements.json")] --> Engine
    UI -->|조건| Engine["계산 엔진 v3/engine<br/>DES · Frame · Memory · Storage"]
    Engine -->|실행 기록| UI
    UI -->|고른 기준| Store[("localStorage")]
    Store --> Records["작업과 기준"]
    Evidence[("근거 등록부 · 검증 상태<br/>registry.json · validation-status.json")] --> UI
```

GPU 체험은 매 화면 갱신마다 엔진에 현재 시각을 넘기고, 엔진은 그 화면이 새 장면을 보여 줄지 이전 장면을 반복할지, 입력이 언제 반영될지를 돌려줍니다. 입력은 `입력 시각 + 지연 ≤ 장면 시각`이 된 첫 장면부터 반영됩니다. 두 화면이 같은 입력을 받아 조건만 다르게 처리하므로, 보이는 차이는 조건에서만 생깁니다.

## 저장소 구성

| 경로 | 내용 |
| :--- | :--- |
| [`v3/web/`](v3/web) | 현재 서비스 화면 (`views/service/` 체험, `components/` 장면·타임라인, `css/` 역할별 스타일: 토큰·기본·레이아웃·공통 요소·화면별, 연구 화면 전용 `research.css`는 연구 화면을 열 때만 불러옴) |
| [`v3/engine/`](v3/engine) | 체험·비교 계산 엔진 |
| [`v3/data/service/`](v3/data/service) | 체험 입력값, app 공식 요구 조건, 보관된 제품 옵션 |
| [`v3/tests/`](v3/tests) | 회귀 테스트 |
| [`v3/README.md`](v3/README.md) | 연구 시뮬레이션·측정 도구 안내 |
| [`lab/v2/`](lab/v2) | 연구 시뮬레이션 엔진과 측정 기록 (CPU 체험 엔진과 검증 테스트가 사용) |
| [`docs/`](docs) | 이전 단계의 설계·검증 기록 (작성 당시 기준이라 일부 링크는 보관 브랜치로 옮긴 파일을 가리킴) |

**보관된 기능** · MacBook 구성 비교(`#/mac`)와 모델·예산 비교(`#/decision`)는 체험 결과를 실제 칩 성능으로 옮길 근거가 없어 2026-12-09에 화면에서 뺐습니다. 두 주소는 메모리 체험으로 이동하며, 코드와 제품 옵션 데이터, 브라우저에 저장된 예전 구성 기록은 그대로 보관합니다. 제품 이미지는 라이선스 근거가 없어 저장소에서 뺐습니다.

**연구 화면** · `#/lab`·`#/simulations`·`#/packs`·`#/study`·`#/usability`와 연구용 스튜디오·비교(`#/studio/render-job` 등)는 Simbly 본 기능이 아니라, 이전 실측 연구와 검증 절차를 확인하는 화면입니다. 바닥글의 `연구 자료와 버전 정보`나 주소로만 들어가며, 열 때 근거 등록부와 연구 엔진을 따로 불러오므로 첫 화면에는 포함되지 않습니다. 측정 원본(`v3/data/measurements`)은 저장소에만 두고 배포하지 않습니다.

**이전 구현** · 처음 만든 PC 구성 플랫폼(Next.js·Spring·PostgreSQL)과 단계별 보고서·테스트 기록은 [`archive/pc-platform`](https://github.com/zohijin-k/Simbly/tree/archive/pc-platform) 브랜치와 `archive-2026-12-09` 태그에 보관했습니다.

## 개발

AI 코딩 도구를 활용해 기획·구현한 개인 프로젝트입니다.

외부 패키지 설치 없이 Node.js 26.13.1(`.node-version`)로 실행합니다. `npm run test:v3`는 `v3/tests`의 테스트 29개 파일, 295개를 실행하고, GitHub Actions에서도 같은 명령을 실행합니다.

- **지금 화면 47개** · 네 체험의 설정과 계산 20개, GPU 프레임 엔진 12개, GPU 예시 입력 1개, 저장된 기록을 읽고 복구하는 동작 14개
- **보관된 기능·연구 도구 248개** · MacBook 구성·결정·구매 안내·카탈로그와 연구용 실측·근거 기록·측정 도구. 이 중 4개는 연구용 TypeScript 도구나 저장소에 넣지 않은 측정 압축본이 있을 때만 실행되고, 없으면 이유를 남기고 건너뜁니다.
- 기본 명령과 CI에는 브라우저 테스트가 없습니다. `@playwright/test`·`@axe-core/playwright`가 필요한 예전 브라우저 e2e 테스트(`v3/tests/e2e`)는 [`archive/pc-platform`](https://github.com/zohijin-k/Simbly/tree/archive/pc-platform/v3/tests/e2e) 브랜치에 보관했습니다.

```sh
npm run dev       # http://127.0.0.1:4317/v3/web/
npm run test:v3
```

## 사진 출처

CPU 체험의 풍경 사진은 Mark Burnett의 [Scenic View Of Mountains](https://www.pexels.com/photo/scenic-view-of-mountains-1095817/)(Pexels, [Pexels 라이선스](https://www.pexels.com/license/))입니다. 체험 화면의 `완료 시간과 근거`에도 같은 출처를 표시합니다. 기록은 [`credits.json`](v3/web/assets/work-scenes/credits.json)에 있습니다.
