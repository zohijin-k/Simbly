# Simbly

**노트북 사양의 차이를 숫자 대신 직접 겪어 보는 체험형 웹앱**

사양표의 16GB, 1.5배, 60fps 같은 숫자로는 그 차이가 내 작업에서 어떻게 느껴지는지 알기 어렵습니다. Simbly는 같은 작업을 조건만 바꿔 나란히 실행합니다. 메모리·CPU·GPU·저장 공간의 차이를 화면에서 직접 겪어 보고, 나에게 충분한 기준을 고르면 그 기준이 기록으로 남습니다.

## 바로 써 보기

**[simbly-six.vercel.app](https://simbly-six.vercel.app)** · 설치나 로그인 없이 브라우저에서 바로 실행됩니다.

2026-12-10 공개 배포(`18fb4a3`) 확인: `/`와 `/v3/web/`는 HTTP 307로 `/web/`에 연결되며, `/web/`와 `/research/index.html`은 HTTP 200을 반환합니다. 두 공개 HTML의 SHA-256이 배포 소스와 일치했고, Chrome에서 예전 `/#/studio/cpu` 및 `/#/lab` 해시 주소를 `/v3/web/`에 붙여 열었을 때 각각 새 CPU 체험과 연구 시작 화면이 표시되었습니다.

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

모든 체험 조건은 **가상 예시**입니다. 같은 작업에서 조건 하나만 바꿔 *내가 느끼는 차이*를 확인하는 도구이며, 특정 노트북·칩의 실제 성능이나 구매 추천이 아닙니다. 값과 근거 분류는 [`data/service/demo1.json`](data/service/demo1.json)에 있습니다.

| 체험 | 조건 |
| :--- | :--- |
| CPU | 가상 4코어 프로세서(코어당 1.0 CU/s) × 1.0·1.5·2.0배, 32조각, 보정 수준별 조각당 0.4·0.75·1.25 CU |
| GPU | 30·45·60 fps, 추가 입력 지연 0·60·150 ms, 간격 흔들림 3% 또는 35%(+1.2초마다 평균 60 ms 끊김) |
| 메모리 | app별 가상 사용량(GB, 화면에서 수정 가능). app 공식 최소·권장 메모리는 [`app-requirements.json`](data/service/app-requirements.json)에 따로 두고 합산하지 않음 |
| 저장 공간 | 가상 파일 크기, 시스템 예약 30GB(예시), 전송 속도 500·1,500·3,000 MB/s, 전송 시간 = 크기 ÷ 속도 |

- 화면에는 가상 체험·실측·모델 추정·미확인을 구분해 표시합니다.
- GPU 화면 갱신 간격은 headless 브라우저에서만 검증했고, 입력 지연 실측 검증은 실패 상태로 남아 있습니다([`validation-status.json`](data/validation-status.json)). 실제 체감 지연은 기기와 모니터에 따라 다릅니다.
- 연구용 실측은 기준 기기 한 대(MacBook Air M2)에서만 했고, 네 체험의 조건은 실측값이 아닙니다. 측정 도구와 기록은 [`research/README.md`](research/README.md)에 있습니다.
- **아직 사용자 검증 전입니다.** 사양표의 숫자만 볼 때보다 차이를 더 잘 이해하게 되는지는 사람을 대상으로 확인하지 않았습니다. 관찰 계획만 [`USER_OBSERVATION_PLAN.md`](docs/service/USER_OBSERVATION_PLAN.md)에 있습니다.
- 화면 반응 자체가 조건마다 달라지는 것은 GPU 체험입니다. CPU·저장 공간은 정한 배율과 속도로 계산한 기다리는 시간을, 메모리는 사용량 계산을 장면으로 보여 줍니다.

## 기술 구성과 데이터 흐름

빌드 도구 없이 브라우저 ES 모듈로 동작합니다. 실행에는 외부 패키지가 없고, 개발용 화면 테스트에는 Playwright, 타입 검사에는 TypeScript를 씁니다. 계산 엔진은 DOM에 의존하지 않아 브라우저와 Node 테스트가 같은 코드를 씁니다.

| 역할 | 구현 |
| :--- | :--- |
| 화면 | HTML, CSS, JavaScript(ES modules), 장면은 Canvas 2D로 직접 그림 |
| CPU 체험 | 이산 사건 시뮬레이션(`simbly-sim-0.1.0`)이 32개 조각을 코어에 배정하고, 실행 기록으로 사진 보정과 코어 타임라인을 그림 |
| GPU 체험 | Frame Experience Engine(`simbly-frame-0.2.0`)이 프레임 간격·흔들림·끊김과 입력 지연을 적용해 화면마다 보여 줄 장면을 결정 |
| 메모리·저장 공간 | 사용량·남는 공간·압박 단계, 전송 시간 계산 (`engine/service/`) |
| 기록 | 브라우저 localStorage (로그인·서버 저장 없음) |
| 배포 | Vercel 정적 호스팅. 로컬 서버가 허용하는 경로만 올리고 같은 CSP(`script-src 'self'`)를 적용 ([`vercel.json`](vercel.json)) |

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

GPU 체험은 매 화면 갱신마다 엔진에 현재 시각을 넘기고, 엔진은 그 화면이 새 장면을 보여 줄지 이전 장면을 반복할지, 입력이 언제 반영될지를 돌려줍니다. 입력은 `입력 시각 + 지연 ≤ 장면 시각`이 된 첫 장면부터 반영됩니다. 두 화면이 같은 입력을 받아 조건만 다르게 처리하므로, 보이는 차이는 조건에서만 생깁니다.

## 저장소 구성

| 경로 | 내용 |
| :--- | :--- |
| [`web/`](web) | 서비스 진입점 `index.html`·`app.js`, 체험과 비교 화면 `views/`, 공통 요소·장면 `components/`, 역할별 `css/` |
| [`web/store/`](web/store) | 기록 읽기·저장, 예전 형식 복구 및 MacBook 기록 호환(`legacy.js`); localStorage 키와 기록 형식 유지 |
| [`engine/`](engine) | 서비스 계산·저장 형식 검증. `service/`는 네 체험, `shared/`는 공통 계산(해시 고정 DES 포함) |
| [`data/service/`](data/service) | 체험 입력값, app 공식 요구 조건, 보존한 제품 옵션 |
| [`research/`](research) | 서비스와 별도인 연구 진입점, `web/` 연구 화면·스타일, `engine/` 연구 엔진, `data/` 근거 등록부 |
| [`research/README.md`](research/README.md) | 측정·검증·작업 키트·실물 도구 준비 안내 (`measure/`, `validation/`, `workload-kit/`, `results/`, `lab/`) |
| [`tests/`](tests) | `engine/` 서비스 및 보존 엔진 검사, `e2e/` 화면 검사, `research/` 연구 검사, 컴파일 전용 `typecheck/` |
| [`tools/`](tools) | CSS·링크·도달 범위 검사, 화면 비교, 테스트 그룹 |
| [`docs/`](docs) | 설계·검증 기록. 과거 단계의 링크는 보관 브랜치 또는 실제 남은 경로를 가리킴 |

**보관된 기능** · MacBook 구성 비교(`#/mac`)와 모델·예산 비교(`#/decision`)는 체험 결과를 실제 칩 성능으로 옮길 근거가 없어 2026-12-09에 화면에서 뺐습니다. 두 주소는 메모리 체험으로 이동하며, 제품 옵션 데이터와 브라우저에 저장된 예전 구성 기록은 그대로 읽습니다. 현재 진입점에서 닿지 않는 보관 파일 중 보관 브랜치와 SHA256이 같은 10개를 제거했고, 해시가 다르거나 해당 경로가 없는 6개는 삭제하지 않았습니다([검사 목록](tools/legacy-archive-audit.json)). 제품 이미지는 라이선스 근거가 없어 저장소에서 뺐습니다.

**연구 화면** · `#/lab`·`#/simulations`·`#/packs`·`#/study`·`#/usability`와 연구용 스튜디오·비교(`#/studio/render-job` 등)는 Simbly 본 기능이 아니라, 이전 실측 연구와 검증 절차를 확인하는 화면입니다. 바닥글의 `연구 자료와 버전 정보`나 주소로 별도 연구 진입 페이지를 열며, 연구 진입에서만 근거 등록부·연구 엔진·연구 화면 스타일(`research/web/css/research.css`)을 불러옵니다. 서비스 코드에는 연구 모듈 import가 없습니다. 저장소의 서버·배포 설정은 예전 공개 주소 `/v3/web/#/...`를 서비스 `/web/` 또는 연구 `/research/index.html`로 연결하며, 로컬 세 브라우저에서 검증했습니다. 2026-12-10 확인 시 실제 Vercel 도메인은 이전 배포를 가리켜 새 진입점의 공개 반영은 별도 확인이 필요합니다. 측정 원본(`research/data/measurements`)은 저장소에만 두고 배포하지 않습니다.

**도달 검사** · `node tools/reachability.mjs`는 서비스·연구 브라우저 진입과 Node 테스트·실행 도구의 로컬 참조를 검사합니다. 132개 모듈·CSS 중 116개가 도달 가능했고, 동일 해시 보관 파일 10개 제거 후 122개 중 116개가 도달 가능합니다. 화면 모듈 분리 뒤에는 145개 중 139개가 도달 가능했습니다. 남은 6개의 현재 원본을 [`archive/pc-platform`](https://github.com/zohijin-k/Simbly/tree/e19f3f5519d6b59a6a2645d0004af51bd593e271/archive/main-2026-12-10)에 보관하고 원격 커밋 및 SHA-256 6개가 일치함을 확인한 뒤 main에서 제거했습니다. 현재 139개 중 139개 도달 가능(미도달 0)입니다. 실제 진입점에서 쓰는 서비스 화면 JS의 400줄 초과 파일은 7개에서 0개로 줄었습니다. `mac-guide.js`(915줄)는 최신 버전을 보관하고 제거했으며, SHA256 고정 연구 엔진 `engine/shared/des.mjs`(451줄)는 변경하지 않았습니다.

**이전 구현** · 처음 만든 PC 구성 플랫폼(Next.js·Spring·PostgreSQL)과 단계별 보고서·테스트 기록은 [`archive/pc-platform`](https://github.com/zohijin-k/Simbly/tree/archive/pc-platform) 브랜치와 `archive-2026-12-09` 태그에 보관했습니다.

### CSS 구성과 감사

- `tokens.css`: 색·글꼴·간격 등 토큰, `base.css`: 기본 요소, `layout.css`: 머리글·바닥글·페이지와 체험 공통 배치.
- `components.css`: 여러 화면에서 쓰는 버튼·카드·대화 상자·작업 창과 함께 움직여야 하는 변형 규칙. `home.css`, `memory.css`, `cpu.css`, `gpu.css`, `storage.css`, `records.css`: 각 화면 고유 규칙.
- `research.css`는 연구 진입 시에만 불러옵니다. 화면이 만들지 않는 것으로 확인된 선택자의 `archived-features.css` 원본도 보관 브랜치 스냅숏으로 이동했으며 어떤 화면에서도 불러오지 않습니다.

[CSS 감사 결과](tools/CSS_AUDIT.json)는 실제 Chromium 화면에서 같은 요소·의사 요소, 같은 실효 CSS 속성, 우선순위, 중요도와 활성 조건을 비교한 기록입니다. 아래 표는 CSS 정리 당시 768개 상태의 동일 방식 전후 측정값입니다.

| 항목 | 정리 전 | 정리 후 |
| :--- | ---: | ---: |
| 파일 간 겹침 쌍 | 149 | 0 |
| 동일 선택자·조건·속성 겹침 쌍 | 17 | 0 |
| 전체 겹침 쌍 | 1,185 | 1,171 |
| 역할 경고 규칙 | 695 | 369 |
| 크롤링 미확인 고유 선택자 | 397 | 375 |

폴더 이동 후에는 CSS 파일의 내용·규칙 해시를 그대로 유지하고 호버 상태를 명시적으로 재현하는 12개 샘플을 추가했습니다. 780개 상태에서 파일 간 겹침 0, 역할 경고 369, 미확인 선택자 375로 재확인했으며, 이미 있던 파일 내부 색상 겹침 1쌍을 추가로 관찰했습니다(1,172쌍). 연구 진입 분리 후 연구 기록 렌더링 완료도 기다려 미확인 선택자 373개와 기존 `.empty` 규칙의 역할 경고 1개(합계 370개)를 확인했습니다. CSS 선언은 수정하지 않았습니다. 미도달 파일 보관·제거 후 같은 780개 상태의 재감사에서는 파일 간 겹침 0, 동일 규칙 중복 0, 파일 내부 겹침 1,172쌍, 역할 경고 370개, 미확인 고유 선택자 373개(실제 CSS 선언 동일)이며 나머지는 별도 정리 대상입니다.

역할 경고에는 공통 요소로 함께 유지한 화면별 변형이 포함됩니다. 파일 안의 조건부 덮어쓰기, 역할 경고와 미확인 선택자는 감사 결과에 개별 이유·조건·파일과 줄 번호를 남겼습니다. 생성 불가능을 입증하지 못한 선택자는 삭제하지 않았습니다. 따라서 역할 경고와 미확인 선택자를 0으로 정리한 것은 아닙니다. 기본 검사에서 규칙이나 화면 코드가 바뀌면 감사 결과를 다시 생성해야 하며, 파일 간 겹침과 동일 선택자·조건·속성 중복이 다시 생기면 실패합니다.

감사와 직전 커밋 화면 비교는 기존 Playwright로 실행합니다. 3개 브라우저 × 5개 화면 크기·테마 × 34개 화면·상태(510개)를 비교하며 계산 스타일·배치도 대조합니다. CPU에서 관찰된 최대 2단계의 화면 그리기 차이는 실제 차이 수를 유지해 보고하고, 특히 WebKit 설정 창은 배포 입력 바이트가 동일할 때만 제한적으로 분류합니다.

```sh
node tools/css-audit.mjs /tmp/simbly-css-audit.json
node tools/css-audit-report.mjs /tmp/simbly-css-audit.json
node tools/ui-regression.mjs --ref HEAD --output /tmp/simbly-ui-regression
```

## 개발

AI 코딩 도구를 활용해 기획·구현한 개인 프로젝트입니다.

실행에는 외부 패키지 설치가 필요 없습니다(Node.js 26.13.1, `.node-version`). 개발용 의존성은 화면 테스트용 `@playwright/test` 1.65.2와 타입 검사 전용 `typescript` 5.9.3입니다(`npm ci` 후 `npx playwright install chromium firefox webkit`). 실행용 의존성은 0개입니다. GitHub Actions는 기본·연구 테스트와 타입 검사, 세 브라우저별 화면 테스트를 실행합니다. 액션 자체는 Node 24 런타임(`checkout@v5`, `setup-node@v5`, `upload-artifact@v6`)을 쓰고, 테스트 실행 Node 버전은 `.node-version`을 유지합니다.

### 테스트 명령과 범위

```sh
npm ci
npx playwright install chromium firefox webkit
npm run dev                 # http://127.0.0.1:4317/web/
npm test                    # 서비스·저장소 회귀 + JS 타입 검사
npm run test:e2e            # Chromium, Firefox, WebKit 화면 검사
npm run test:research       # 고정 자료로 연구·예전 엔진 검사
npm run test:research:external # 실물 원본·도구가 필요; CI에서는 실행 안 함
npm run typecheck           # 타입 검사만 별도 실행
```

| 명령 | 검사 범위 | 마지막 기본 검증 |
| :--- | :--- | ---: |
| `npm test` | 서비스 엔진·기록 호환·저장소 회귀 14개 파일 + 타입 검사 | 101개 통과, 타입 오류 0 |
| `npm run test:research` | 연구 엔진·근거·고정 자료·보존 기능 및 역사적 lab 검사 28개 파일 | 246개 통과 |
| `npm run test:e2e` | 9개 파일, 브라우저마다 74개 | 222개 통과 |
| `npm run test:research:external` | 원본 압축본·등록된 실제 도구·실제 하드웨어 실행·JSON Schema 검사 | 별도 6개, 1개 통과·5개 미제공 실패; CI 제외 |

2026-12-10 기준 기본 Node 테스트는 42개 파일, 347개 통과, 건너뜀 0입니다. `tools/test-groups.mjs`는 서비스·연구·외부 그룹을 나누고 누락·중복을 회귀 검사합니다. 연구 그룹에는 기존 연구 153개, 보존 엔진·연구 전용 검사 60개, 역사적 lab 고정 자료 검사 33개가 포함됩니다. 새 주소와 예전 주소, 기록 호환, 서비스에서 연구 import 금지, CSS·링크·도달 범위, 배포 소스의 테스트 연결 고리와 모듈 길이도 검사합니다. 예전 명령 `npm run test:v3`는 기본 검사와 연구 검사를 함께 실행하는 호환 별칭입니다.

**타입 검사** · `checkJs: true`, `tsc --noEmit`으로 `tsconfig.engine.json`은 `strict: true`로 엔진 MJS 25개와 선언 3개, 전용 컴파일 계약 검사 1개(29개 프로젝트 파일, 오류 0)를 검사합니다. `tsconfig.json`은 기존 `strict: false` 웹 점진적 검사와 서비스 계약 검사를 유지합니다(94개 프로젝트 파일, 오류 0). `npm run typecheck`는 두 검사를 함께 수행하며, 계산·기록·프레임과 레거시 복구 계약을 검사합니다. 연구 코드는 범위 밖입니다. SHA256 고정 DES 소스(`engine/shared/des.mjs`) 본문은 역사적 원본 무결성을 위해 제외하고, 실제 이벤트·호출 계약을 선언 파일로 strict 검사합니다. 실행 시 TypeScript에 의존하지 않습니다. 첫 화면의 정적 ES 모듈 의존성 80개를 `modulepreload`로 명시하고, 실제 import URL(버전 쿼리 포함)과 일치하는지 검사합니다. 연구·예전 구성 전용 동적 import는 미리 받지 않습니다.

**첫 화면의 냉간 로딩 비교** · `node tools/home-load.mjs HEAD^ /tmp/home-load.json` (로컬 서버, 매번 새 브라우저 컨텍스트, 브라우저별 전후 각각 7회 교차 실행의 중앙값, 응답 본문 기준). 세 브라우저 모두 요청 95개 유지, 712,669 → 717,976바이트(+5,307).

| 브라우저 | 리소스 수신 완료(ms) 전 → 후 | 화면 준비(ms) 전 → 후 |
| :--- | ---: | ---: |
| Chromium | 79.6 → 64.8 | 87.9 → 72.1 |
| Firefox | 91 → 85 | 103 → 97 |
| WebKit | 89 → 82 | 101 → 95 |

공개 CDN이나 실제 네트워크에서 같은 속도 개선을 보장하지는 않습니다. 첫 화면 75개 상태(3개 브라우저 × 5개 크기/테마 × 5개 홈 상태)의 직전 커밋 비교 최종 실행에서 픽셀·계산 스타일 차이는 모두 0이었습니다.

**고정 자료와 실물 검증의 구분** · 기본 연구 테스트에서 해시 확인은 실제 `verifyFileHashes`를, 키트 구성은 `planKit`·`buildKit`·`verifyKitConstruction`·`verifyKitArchive`를, tsc 결과 처리는 실제 `runDevJob`·`runTsc` 및 진단·단계 처리 함수를 호출합니다. 고정 자료는 실제 압축본이나 컴파일러의 실행 결과가 아닙니다. 실제 v2 ZIP·RC 압축본 해시, 실제 tsc 및 Windows 키트 실행, 역사적 lab의 실제 실행과 스키마 검증은 `npm run test:research:external`에서만 합니다. 실물 원본·도구가 없으면 필요한 경로와 이유를 출력하고 실패하며, CI에서는 이 명령을 돌리지 않습니다. 마지막 외부 검사에서는 실제 lab 스모크 1개가 통과했고, v2 ZIP 2개·RC 압축본 3개·등록된 연구 도구 및 Ajv 미제공으로 5개가 실패했습니다(건너뜀 0). 실제 등록 도구는 `research/.external-tools/node_modules/`에 별도로 준비하며 서비스 타입 검사 패키지와 섞지 않습니다. 상세 준비 조건은 [연구 안내](research/README.md)에 있습니다.

### 화면 테스트 (`npm run test:e2e`)

`tests/e2e`의 9개 파일, 74개 테스트를 Chromium·Firefox·WebKit에서 각각 실행합니다(2026-12-10 실행: 총 222개 통과).

- **네 체험 흐름** · 메모리·CPU·GPU·저장 공간을 끝까지 하고 기준을 고른 뒤, 작업과 기준에서 다시 열어 같은 조건으로 돌아오는지 확인합니다. 화면의 핵심 숫자는 같은 엔진 함수로 다시 계산해 대조합니다.
- **배치** · 1494 라이트와 390 다크에서 서비스·연구 화면 15곳의 콘솔 오류와 가로 넘침이 없는지, 설정 dialog가 Esc로 닫히고 초점이 돌아오는지 확인합니다.
- **저장 기록** · 예전 형식(MacBook 구성 기록 포함)은 그대로 읽히고, 손상되거나 일부만 맞는 기록은 원본을 보존한 채 복구되는지 확인합니다. 예전 구성 기록이 없으면 MacBook 데이터를 불러오지 않는지도 확인합니다.
- **GPU 모션 줄이기** · 1494×948·1280×720 라이트, 390×844 다크에서 장면의 픽셀로 캐릭터·나무·동전·드론, 해의 비율과 정지 상태를 검사합니다.
- **예전 공개 주소** · 서비스·연구의 예전 해시 주소 20개와 미리보기 쿼리 보존을 확인합니다.
- **연구 화면 불러오기** · 연구 화면 모듈이나 스타일을 받지 못하면 `다시 시도` 화면이 뜨고, 연구 화면 스타일은 첫 화면에서 받지 않는지, 근거 분류 안내는 한국어로 표시하는지 확인합니다. 연구 프레임 측정값과 입력 지문은 전역 테스트 연결 대신 실제 화면의 데이터 속성으로 읽습니다.

## 사진 출처

CPU 체험의 풍경 사진은 Mark Burnett의 [Scenic View Of Mountains](https://www.pexels.com/photo/scenic-view-of-mountains-1095817/)(Pexels, [Pexels 라이선스](https://www.pexels.com/license/))입니다. 체험 화면의 `완료 시간과 근거`에도 같은 출처를 표시합니다. 기록은 [`credits.json`](web/assets/work-scenes/credits.json)에 있습니다.
