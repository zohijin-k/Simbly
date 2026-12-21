# Simbly

**노트북 사양의 차이를 직접 체험하고 내 작업에 충분한 기준을 찾는 웹앱**

[실제 서비스 열기](https://simbly-six.vercel.app/) · 설치·로그인 없이 체험

같은 작업에서 조건 하나만 바꿔 차이를 확인하고, 선택한 기준을 기록합니다. AI 코딩 도구를 활용해 기획·개발한 개인 프로젝트입니다.

## 실행 화면

| CPU 단계 체험 | GPU 단계 체험 |
| :---: | :---: |
| ![사진 32장 내보내기](docs/screenshots/cpu.gif) | ![GPU 장면 움직임](docs/screenshots/gpu.gif) |

| 메모리 사용량 비교 | 저장 공간 비교 |
| :---: | :---: |
| ![메모리 체험](docs/screenshots/memory.jpg) | ![저장 공간 체험](docs/screenshots/storage.jpg) |

![작업과 기준 — 선택 결과 정리](docs/screenshots/records.jpg)

[직접 비교, 근거 패널 및 모바일 화면 더 보기](docs/PROJECT_DETAILS.md#실행-화면)

## 핵심 기능

- 메모리: 함께 쓸 앱과 용량별 여유 비교
- CPU: 같은 사진 32장 보정의 처리 시간 체험
- GPU: 프레임 간격·입력 반응·끊김을 조건별로 비교
- 저장 공간: 파일 용량과 전송 시간을 비교하고 기준을 기록

## 시스템 아키텍처

```mermaid
flowchart LR
  A["체험 조건 · 사용자 입력"] --> B["독립 시뮬레이션 엔진"]
  B --> C["이산 사건 · 프레임 계획"]
  C --> D["Canvas/UI"]
  D --> E["작업과 기준 · 로컬 기록"]
  B --> T["결정적 결과 · 회귀 검증"]
```

**기술:** JavaScript ES Modules · Canvas 2D · Node.js · Playwright · TypeScript(checkJs)

## 기술적 성과와 검증

| 내용 | 결과 | 측정 조건 |
|---|---|---|
| 입력 지문 계산 최적화 | 약 23~27 ms → 약 0.07 ms | Apple M2, 동일 Node.js 마이크로벤치마크 |
| 렌더링 병목 감소 | 50 ms 초과 작업 57개 → 0개 | 60초 드래그, CPU 4배 감속 headless Chromium |
| 회귀 검증 | 서비스 및 3개 브라우저 CI 4/4 성공 | 고도화 후 main 커밋 |

화면과 엔진을 분리하고 입력 기록 전체 해시를 증분 방식으로 변경했습니다. 같은 입력·조건의 재현성과 경계 입력을 검증합니다. [측정 상세](docs/service/FRAME_PERFORMANCE.md)

> 수치는 가상 체험 또는 제한된 실험 조건이며 실제 칩 성능 예측·구매 추천이 아닙니다. 실제 사용자 검증과 입력→빛 지연 실측은 완료하지 않았습니다.

### 화면에서 확인할 수 있는 기준만 저장하기

30Hz를 모의한 화면에서 갱신 속도를 추정하기 전에 답하면 60fps가 저장됐습니다. 부드러움은 장면을 움직이고 브라우저 갱신 간격 40개를 확인한 다음 답할 수 있습니다. 30Hz에서는 60·45fps를 건너뜁니다. 탭에 돌아오거나 다음 단계로 넘어갈 때 다시 측정하고, 더 느린 화면에서 볼 수 없는 이전 답변은 새 기준에 넣지 않습니다. 6초 안에 측정하지 못하면 기존 기준을 유지하고 다시 시작할 수 있습니다.

[브라우저 검사](tests/e2e/gpu-steps.spec.mjs)에서 30·60·120Hz는 콜백 시각을 제어한 값입니다. 장면을 멈춰도 표본 수집은 계속됩니다. 반응 속도와 끊김 항목은 측정을 기다리지 않습니다. [사용자 관찰 계획](docs/service/USER_OBSERVATION_PLAN.md)에는 5명으로 저장과 재열기, 가상 수치와 실측의 구분, 구매 추천 오해 여부를 먼저 확인합니다.

## 실행 및 테스트

```bash
npm ci
npm run dev
npm test
npx playwright install chromium firefox webkit
npm run test:e2e
```

로컬: http://127.0.0.1:4317/web/

## 상세 문서

- [프로젝트 상세 및 모든 화면](docs/PROJECT_DETAILS.md)
- [엔진 설계와 재현성](docs/service/ENGINE_ALGORITHMS.md) · [성능 측정](docs/service/FRAME_PERFORMANCE.md)
- [수치 출처](docs/service/NUMBER_PROVENANCE.md) · [개발·검증](docs/service/DEVELOPMENT.md)
- [연구 기록](research/README.md) · [초기 PC 구성 플랫폼 아카이브](https://github.com/zohijin-k/Simbly/tree/archive/pc-platform)

프로젝트 자체에는 별도 라이선스를 부여하지 않습니다. 사진·데이터 등 제3자 권리는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 따릅니다.
