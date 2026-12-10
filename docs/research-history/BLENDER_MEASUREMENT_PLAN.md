# Simbly 3.0 · Blender 지원을 위한 측정 계획

2026-11-30 KST · 상태: **어댑터·테스트·도구·작업(장면) 준비 완료. Blender는 설치되지 않았다. 측정은 하지 않았다. Blender 지원을 주장하지 않는다.**
현재 3D 렌더링 시뮬레이션은 자체 제작 CPU 타일 작업이며 Blender 성능과 무관하다. 엔진은 Blender 값을 모두 Unknown으로 둔다.

## 1. 지금 있는 것

| 구성 | 경로 | 상태 |
|---|---|---|
| 작업(장면) | `v3/workloads/blender-scene/scene.py` + `manifest.json` | 자체 작성 Python 스크립트가 장면을 실행 시점에 절차적으로 만든다(.blend·텍스처·HDRI 없음, 권리 전부 자체 보유). Cycles · CPU · 시드 0 고정 · 적응 샘플링 끔 · 디노이즈 끔 · 타일 1개(2048) · 디더 0 · Standard 색 변환 · PNG 8-bit RGB · 프레임 1. 사전 설정 4개 = 해상도 2종(640×360, 1280×720) × 샘플 2종(32, 128). 실행 시 실제 적용값을 `SIMBLY_SCENE {json}` 한 줄로 로그에 남긴다 |
| 어댑터 | `v3/measure/blender/adapter.mjs` | `detectBlender()`(설치·다운로드 없음, 못 찾으면 `{found:false}`), `buildCommand()`(열거된 사전 설정만, 셸 없음, 사용자 문자열 argv 금지), `runJob()`(시작·각 출력 줄·종료 시각, 종료 코드, 전체 로그, 출력 PNG SHA256·픽셀 SHA256), `parseProgressLine()`(Blender 3.x–5.x `Sample N/M`, `Rendered N/M Tiles`, `Path Tracing Tile`, `Time:`, `Remaining:`, `Finished`, `Saved:`, 총 시간 줄 — 모르는 줄은 null) |
| 진행률 정직성 규칙 | `PROGRESS_RULE` | 진행 줄이 8개 이상, 분수가 줄지 않음, 마지막 ≥ 0.9, 도착 시각이 Blender 자체 `Time:`과 0.5 s + 10% 안에서 일치(버퍼링 탐지)일 때만 `measured-progress`. 아니면 `completion-only` — 시작·완료만 실측, 중간 진행률을 보간하거나 만들지 않는다 |
| GPU | `BLENDER_DEVICES.GPU` | 정의만 있고 `supported:false`. 명령 생성 단계에서 거부. CPU 결과로 추정하지 않는다 |
| 이미지 검증 | `v3/measure/blender/png.mjs` | 순수 Node PNG 디코더(8-bit RGB/RGBA, 비인터레이스, 필터 0–4; 16-bit·회색조·팔레트·인터레이스·CRC 오류는 명시적으로 거부). 같은 기기: 파일 SHA256 정확히 일치. 기기·버전 간: PSNR(≥ 40 dB면 “허용 오차 안에서 같은 이미지”, 동일 출력이라고 하지 않음) |
| 기록기 | `v3/measure/blender/record-blender.mjs` | DEV-1 기록기와 같은 규칙(AC 전원, 저전력 모드 꺼짐, 실행 전 외부 CPU ≤ 100%, 시드 순서, 반복, 냉각, 동시 작업 0/4 = `lab/v2/measure/worker.mjs`). Blender가 없으면 거부, BLD-1 미등록이면 거부, 등록된 버전·바이너리 SHA와 다르면 거부, 기존 파일 덮어쓰기 거부. **실행한 적 없음** |
| 프로토콜 | `v3/validation/BLD-1.protocol.draft.json` | **초안. 등록되지 않음** (REGISTRATION 파일 없음). B1 반복성(CV ≤ 5%), B2 출력 결정성(PNG 해시 100%), B3 재생 충실도, B4 진행률 충분성, B5 기기 간 이미지 비교(탐색) |
| 엔진 | `v3/engine/blender-engine.mjs` (`engine/index.mjs`로 공개) | `evaluateBlender()`는 (기준 기기, 프로파일, 사전 설정, 동시 작업, CPU)가 정확히 일치하는 Measured 기록에서만 값을 낸다. 그 외 전부 Unknown. 모델·예시 값 없음, 타일 렌더 기록에서 유도하지 않음. 재생 모드 `measured-progress-replay` / `measured-completion-only` / `none` |
| 테스트 | `v3/tests/blender-adapter.test.mjs`, `blender-recorder.test.mjs`, `blender-engine.test.mjs` (+ 테스트 전용 가짜 실행 파일 `blender-stub.mjs`) | 파서는 손으로 쓴 형식 예시 줄(실제 Blender 출력 캡처 아님), runJob은 임시 폴더의 가짜 실행 파일로만 검증. v3/data·v3/results에 아무것도 쓰지 않는다 |
| R2(Windows) | `v3/workload-kit/` | Windows 키트에 선택 단계로 포함. 사용자가 직접 넣은 포터블 Blender가 있고 `-Blender` 옵션을 줄 때만 실행, 없으면 “not-installed”로 기록하고 건너뜀. 키트는 Blender를 내려받지 않는다 |

## 2. 왜 지금 Blender 값을 쓰지 않는가

| 후보 | 판단 |
|---|---|
| 기존 Blender Open Data 아카이브(CC0, `lab/v2/results/cross-hardware-blender.json`) | 장치별 단일 점수라 시간축·진행·동시 작업 조건이 없고 가상 사양팩과 대응되지 않는다. 체험 재생 값으로 쓰지 않음 |
| 자체 커널 결과를 “Blender 렌더 시간”으로 표시 | 금지. 작업이 다르다 (엔진·테스트로 차단) |
| 이 기기에 Blender 설치 후 측정 | 소유자 승인 전 프로그램 설치 금지. 하지 않음 |

## 3. 소유자 승인이 필요한 것

1. **R1에 공식 Blender 설치** (blender.org 공식 배포본, LTS 권장). 설치 위치와 바이너리 SHA256을 기록한다. Simbly는 Blender(GPL)를 재배포하지 않는다.
2. **버전 고정**: 승인된 버전 하나(예: 4.2 LTS의 특정 패치 버전)를 BLD-1에 고정한다. 다른 버전의 결과는 다른 작업으로 취급한다.
3. **BLD-1 등록**: 초안을 확정해 `v3/validation/BLD-1.protocol.json`으로 저장(버전·바이너리 SHA256·출처·등록 시각 기입)하고, 첫 측정 **전에** SHA256을 `BLD-1.REGISTRATION.json`에 기록한다.
4. (선택) R2에서 Blender 단계를 실행할지, 그 기기에 포터블 Blender를 둘지.

## 4. 승인 후 실행 순서 (그대로 실행)

```sh
# 0) 설치 확인 (설치 자체는 소유자가 공식 배포본으로 직접)
node -e 'import("./v3/measure/blender/adapter.mjs").then(m=>console.log(m.detectBlender()))'
#    → found:true, version, sha256 를 BLD-1에 기입

# 1) 장면이 매니페스트와 같은지
node -e 'import("./v3/measure/blender/adapter.mjs").then(m=>console.log(m.verifyScene("v3/workloads/blender-scene").sceneSha256))'

# 2) 확정 프로토콜 저장 후 등록 (측정 전)
cp v3/validation/BLD-1.protocol.draft.json v3/validation/BLD-1.protocol.json   # status·blender.version·binarySha256·source·registeredAt 기입
node -e 'const c=require("crypto"),f=require("fs");const s=c.createHash("sha256").update(f.readFileSync("v3/validation/BLD-1.protocol.json")).digest("hex");f.writeFileSync("v3/validation/BLD-1.REGISTRATION.json",JSON.stringify({protocol:"validation/BLD-1.protocol.json",sha256:s,registeredAt:new Date().toISOString(),measurementsBeforeRegistration:0},null,2)+"\n");console.log(s)'

# 3) 사전 조건만 점검 (아무것도 실행하지 않음)
node v3/measure/blender/record-blender.mjs --check

# 4) 측정 (AC 전원, 조용한 시간, 다른 측정·테스트가 돌지 않을 때; 약 15–30분)
node v3/measure/blender/record-blender.mjs --attempt 1
#    → v3/data/measurements/r1-bld1-a1.json (+ r1-bld1-a1-outputs/<preset>.png)
```

이후 연결(엔진 기록 변환 `blenderRecordsFromRecording()` → Evidence Registry, 카탈로그 게이트 `blender.outputDeterminism`, B1/B2 판정 스크립트)은 아직 하지 않았다. 판정 스크립트(`evaluate-blender`)는 미작성이다.

## 5. 제품에서의 표시 원칙

- “Blender (버전 X) · Simbly 절차 생성 장면 · 640×360 · 32 샘플 · CPU · 기준 기기 R1에서 측정”처럼 프로그램·버전·장면·설정·기기를 함께 표시한다.
- 측정하지 않은 장면, 다른 버전, GPU 렌더(Cycles GPU/Eevee)는 Unknown.
- 진행률은 B4를 통과한 기록에서만 Blender 출력 그대로(계단식, 보간 없음) 보여 준다. 아니면 “실행 중 / 완료”만.
- 자체 타일 작업과 Blender 결과는 서로 다른 시뮬레이션이며 한쪽 값을 다른 쪽 근거로 쓰지 않는다.
