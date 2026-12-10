# Simbly 2.0 · Cross-platform Simulation Validation

2026-11-29 KST 등록 · **2026-11-30 KST Windows 결과 반영** · 프로토콜 `simbly-v2-xplat-protocol-1` · 키트 `simbly-xplat-kit-1.0.0` · 엔진 `simbly-sim-0.1.0` (변경 없음)
실험 경로: [`lab/v2/xplat/`](../../research/lab/xplat)

## 0. 현재 상태

**Galaxy Book3(i7-1355U, Windows 11) 측정을 완료하고 평가했다. 결과: Model B 교차 장비 기준 FAIL (측정은 유효) → G5 FAIL (이 장비, Model B).**
세션 1(확증)에서 Model B 보류 중앙 APE는 6.4%로 기준 ≤10%를 통과했다. 그러나 최대 APE가 22.8%(B-s4)로 기준 ≤20%를 넘었다. 실패는 메모리 스트림이 들어간 조건에 몰려 있다. 결과와 판정 전체는 **§11**에 있다.
§1–§10은 측정 전에 작성한 설계·등록 기록이며 그대로 보존한다.

| 항목 | 상태 | 근거 |
|---|---|---|
| Windows 측정 키트 | **Windows 실행 확인.** Smoke 12회 PASS, 본 측정 280회 완료. 위상 2P+8E를 실측(EfficiencyClass)으로 수집했고 텔레메트리는 동작함 | §11.1 |
| 사전 등록 프로토콜 | **등록 (측정 전), 변경 없음** | `xplat-protocol-1.json` SHA256 `a453c2b2…7a724` |
| 교차 플랫폼 작업 동등성 | **Windows 실행 수준에서 확인.** 280회 모든 작업의 체크섬이 등록값과 일치 | 검증기 PASS |
| Galaxy Book3 측정 | **유효.** 세션 1·2 모두 complete, conforming. 세션 2에 텔레메트리 누락 1회가 기록됐고 판정에는 영향 없음 | §11.2 |
| Model A/B 평가 | **Model B FAIL** (중앙 6.4% / 최대 22.8%). 경합 가치 PASS (7.3배). 반복성 FAIL (78.6% / 85.7%) | §11.3–11.6 |
| Feasibility Gate | **G5: FAIL (평가 불가) → FAIL (평가됨).** 전체 NOT PASSED, 제품 개발 차단 유지. 원본 `feasibility-gate.json`은 수정하지 않고 재평가를 별도 파일로 기록 | §11.9 |

## 1. 기존 자산 보존

다음 파일은 작업 전후 SHA256이 같다. 새 작업은 모두 `lab/v2/xplat/`에 있으며, rc 소스 fingerprint 범위 밖이다.

| 대상 | SHA256 (앞 8자리) |
|---|---|
| `measure/protocol-v1.json` / `protocol-v2.json` | `6e1112d8` / `8a0d5ffd` |
| `results/measurements-m2-run1.json` / `run2.json` | `6acb293f` / `cfe2ae5f` |
| `results/validation-run1.json` / `run2.json` | `c5ab2b77` / `4c40f59c` |
| `results/feasibility-gate.json` / `cross-hardware-blender.json` | `c0a180e1` / `9e94afe8` |
| `sim/engine.mjs` / `measure/harness-lib.mjs` / `kernels.mjs` / `worker.mjs` | `19049e62` / `00187c52` / `19d1c01c` / `606741b1` |
| rc.1 / rc.2 / rc.3 아카이브 | `550c0b09` / `e61222be` / `636b9829` |
| rc.3 소스 fingerprint | `727ae8e4…` (fingerprint 범위 파일은 수정하지 않음) |

## 2. Windows Measurement Kit

패키지: `lab/v2/xplat/dist/simbly-xplat-kit-1.0.0.zip`. 51,988 bytes, SHA256 `dcd8c73bf33060498d8c9e69e9b4b6ada25d1746f1d4680aa4d849f846e24748`,
`KIT_MANIFEST.json` SHA256 `1f73cf22…`. `build-kit.mjs`는 같은 버전이 이미 있으면 다시 만들지 않는다.

| 구성 | 파일 | 역할 |
|---|---|---|
| 실행 가이드 | `WINDOWS_MEASUREMENT_GUIDE.md` | 사용자 절차, 반환 파일, 문제 해결, 수집 범위 |
| 진입점 | `run-measurement.cmd` → `run-measurement.ps1` | Node 확인, 실행, 결과 zip과 `.sha256` 생성 (Ctrl+C 이후에도 생성) |
| 런타임 준비 | `setup-runtime.ps1` | 공식 Node zip 다운로드, SHA256 고정값 대조, `runtime\`에 압축 해제 |
| 작업 실행기 | `node/kernels.mjs`, `worker.mjs`, `harness-lib.mjs` | Mac 하네스와 **바이트 동일** |
| 측정 실행기 | `node/xrun.mjs` | 세션, 워밍업, 안전 정지, 실행 사이 텔레메트리, 실행별 체크섬 검증, manifest |
| 메타데이터 수집기 | `node/metadata.mjs` + `windows/collect-metadata.ps1` | 플랫폼 어댑터 (win32 / darwin / 기타) |
| 텔레메트리 | `node/telemetry.mjs` + `windows/telemetry.ps1` | 실행 사이에만 표본 수집. 절전 방지 (SetThreadExecutionState) |
| 결과 검증기 | `node/validate-result.mjs` | 측정 장비와 Mac 양쪽에서 같은 코드로 검증 |
| Manifest·체크섬 | `KIT_MANIFEST.json`, `SHA256SUMS` | 실행할 때마다 키트 파일 SHA를 대조하고, 다르면 시작하지 않음 |

### 2.1 새 런타임이 필요한 이유 (보고 사항)

Windows에는 Node.js가 기본으로 없다. 측정에는 **Node.js v26.13.1 포터블 zip**이 필요하다. 이 결정이 측정 의미를 좌우하므로 측정 전에 보고한다.

- **이유:** Mac 측정은 Node `worker_threads`와 V8 JIT로 실행됐다. PowerShell이나 .NET으로 커널을 다시 작성하면 컴파일러, 런타임, 스레드 모델이 모두 바뀌어 "같은 작업"이라고 말할 수 없다. 같은 버전의 Node를 쓰면 작업 소스, 스레드 생성, 동기화(SharedArrayBuffer/Atomics), 시간 측정 코드가 같다.
- **방법:** `setup-runtime.ps1 -Download`가 `nodejs.org/dist/v26.13.1/node-v26.13.1-win-x64.zip`을 내려받아 공식 SHASUMS256 값 `e2edda75…f1f7`과 대조한 뒤 키트 폴더 안에 푼다. 직접 내려받는 방법도 가이드에 있다.
- **영향 범위:** 설치 프로그램이 아니고 관리자 권한이 필요 없다. PATH, 레지스트리, 시스템 설정을 바꾸지 않으며, 키트 폴더를 지우면 함께 제거된다. 컴파일러는 설치하지 않는다.
- **다른 방법을 택하지 않은 이유:** 기본 .NET Framework의 `csc.exe`로 C# 커널을 쓸 수는 있다. 하지만 작업 의미가 바뀌고 Mac 데이터와 비교할 수 없게 된다. 이 경우 Mac 데이터를 새로 재측정해야 한다.

### 2.2 요구하지 않는 것

관리자 권한, 보안 기능 해제, BIOS 변경, 시스템 실행 정책 변경을 요구하지 않는다. `-ExecutionPolicy Bypass`는 해당 프로세스에만 적용된다. 외부 의존성은 Node 표준 라이브러리와 Windows 기본 구성요소(PowerShell 5.1, CIM, powercfg)뿐이다.

## 3. 사전 등록 프로토콜

[`xplat-protocol-1.json`](../../research/lab/xplat/protocol/xplat-protocol-1.json) · 등록 기록 [`REGISTRATION.json`](../../research/lab/xplat/protocol/REGISTRATION.json).
importer와 evaluator는 이 SHA와 다른 `protocol.json`으로 측정한 결과를 받아들이지 않는다.

| 항목 | 등록 내용 |
|---|---|
| 조건 | Mac 28개 조건을 **그대로** 사용 (id·정의·작업 단위 동일. 테스트로 protocol-2와 deep-equal 확인) |
| Calibration | 규칙: A-c1, A-c{P}, A-c{P+E}, B-s1, B-s8, P-t1. 2P+8E이면 **A-c1, A-c2, A-c10, B-s1, B-s8, P-t1** (6개). 이 규칙을 Mac(4P+4E)에 적용하면 protocol-2 훈련 세트와 정확히 같다 |
| Held-out | 나머지 22개 |
| Workload | compute 3.3억 회, tile 8,250만 회, stream 64 MiB × 128회. 기대 체크섬 2935881088 / 1735417422 / 274609471488 |
| 반복 | 조건당 5회 × **2세션** (세션 1 확증, 세션 2 반복 재현). 시드 20261201 / 20261202 |
| Warm-up | 세션마다 A-c1, B-s1, P-t1 각 1회. 기록은 남기되 채점하지 않음. 워커별 JIT 워밍업은 Mac과 동일 |
| Cooldown | 실행 사이 1,000 ms (Mac과 동일), 세션 사이 의무 휴식 300 s |
| 순서 | 반복×조건 계획을 mulberry32 Fisher–Yates로 섞음 (Mac 하네스와 같은 알고리즘. 기록된 Mac 순서를 재현하는지 테스트) |
| 동시 실행 제어 | `runScenario`를 그대로 사용: 모든 워커 ready → 백그라운드 150 ms 선행 → 공유 go 신호. 시작 편차를 기록 |
| Timeout | 실행 1회 60 s, 세션 1,800 s |
| 실패 처리 | 오류, 체크섬 불일치, 타일 수 불일치, 시간 초과, 전원·열 이상이 나면 즉시 세션을 중단하고 자동 재시도하지 않음. 부분 결과는 보존. 재측정은 새 시도 폴더로 하고 모든 시도를 보고 |
| 반복성 기준 | CV ≤ 5% 시나리오 ≥ 90% (protocol-2와 동일) |
| 오차 기준 | Model B 보류 중앙 APE ≤ 10%, 최대 ≤ 20% (protocol-2와 동일. 완화하지 않음) |
| 수락 기준 | 측정 유효성, 반복성, Model B 교차 장비 기준, Model A가 Model B 대비 2배 이상 나쁠 것 |

### 3.1 Mac 실험과 달라진 점과 비교 가능성

| 변경 | 이유 | 비교 가능성 |
|---|---|---|
| 세션 2회 | Mac run 1·2 사이에 노이즈 차이가 있었다. Windows에서도 같은 장비의 세션 간 변동을 확인한다 | 판정은 세션 1만 사용 |
| 채점하지 않는 워밍업 3회 | 유휴 상태 전원 계획의 상승 구간을 측정에서 뺀다 | 측정 대상 실행의 조건은 그대로 |
| 실행 사이 텔레메트리 표본 (5회마다) | 전원·온도 안전 정지 | 측정 구간 밖에서만 수집. 쉬는 시간이 늘어나면 `restMsBefore`에 기록 |
| 안전 정지 (메모리, 시간, 전원, 열) | 측정 안전성 | 정상 측정에서는 발동하지 않는다. 발동하면 비적합으로 기록 |
| `loadBefore` 대신 `cpuBusyBefore` | Windows의 `os.loadavg()`는 항상 0 | 진단용이며 모델 입력이 아니다 |

## 4. 교차 플랫폼 작업 동등성

`lab/v2/xplat/tests/equivalence.test.mjs`로 검증했다.

| 검증 | 결과 |
|---|---|
| 측정 구간 코드(`kernels.mjs`, `worker.mjs`, `harness-lib.mjs`)가 Mac 하네스와 바이트 동일 | 통과. 빌드 시에도 다시 확인 |
| 측정 구간에 플랫폼 종속 import가 없음 (`worker.mjs`는 `node:worker_threads`와 `./kernels.mjs`만 사용) | 통과. 플랫폼 어댑터는 메타데이터·텔레메트리·메모리 확인에만 쓰이며 모두 실행 사이에 동작 |
| 조건·작업 단위·반복·휴지가 protocol-2와 같음 | 통과 |
| 기대 체크섬 = Mac 원본 280회의 모든 체크섬 = 이 Mac에서 다시 계산한 값 | 통과. 정수 xorshift와 0.5 배수 합(< 2⁵³)이라 IEEE 연산에서 플랫폼과 무관하게 정확함 |
| 시드 셔플이 기록된 Mac run 1·2 순서를 재현 | 통과 |
| 결과 검증기가 Windows 결과의 모든 실행에서 체크섬, 작업 수, 타일 수, 순서를 다시 확인 | 측정 후 확인 (실행기는 실행마다 확인하고 불일치하면 중단) |

**코드로 증명할 수 없는 부분:** V8은 arm64와 x64에서 서로 다른 기계어를 생성한다. Windows의 `performance.now()`(QPC)와 스레드 깨우기 지연도 macOS와 다르다.
같은 작업량은 체크섬으로 보장된다. 다만 같은 명령어 수는 보장하지 않는다. 그래서 시간 측정 분해능 자체 시험 값과 시작 편차(go 신호 이후 마지막 작업 시작)를 기록한다.
Mac 원본의 시작 편차는 중앙 1.0 ms, 최대 103 ms(makespan의 6.4%)였다 (run 2 재분석).

## 5. Hardware Metadata

스키마: [`hardware-metadata.schema.json`](../../research/lab/xplat/schemas/hardware-metadata.schema.json). 모든 필드는 `{value, source, status}` 형식이며,
status는 Measured, Derived, UserReported, Unknown 중 하나다. **Unknown 값은 공급사 사양으로 채우지 않는다.** Intel ARK 사양은 프로토콜의 `vendorSpec`에만 분리해 둔다.

| 항목 | Windows 출처 (관리자 권한 불필요) |
|---|---|
| CPU 모델, 아키텍처, 코어, 논리 프로세서, 캐시 | `Win32_Processor` |
| P/E 위상, SMT | `GetLogicalProcessorInformationEx(RelationProcessorCore)`의 EfficiencyClass와 `LTP_PC_SMT` |
| 메모리 용량, 가용, 모듈 규격 | `Win32_PhysicalMemory` (일련번호 제외), `Win32_OperatingSystem` |
| OS 버전 | `Win32_OperatingSystem` + 레지스트리 DisplayVersion/UBR |
| 런타임, 컴파일러 | `process.version`. JIT = V8 버전. AOT 컴파일러는 쓰지 않으며 `compiler`로 명시 |
| 전원, 배터리, 전원 계획, 전원 모드 | `SystemInformation.PowerStatus`, `powercfg /getactivescheme` (GUID만 저장), 레지스트리 오버레이 |
| 배경 CPU 부하 | `os.cpus()` 유휴 시간 차이 (합계만, 프로세스 이름 없음) |
| CPU 주파수, 온도 | `Win32_PerfRawData_Counters_ProcessorInformation`, `…ThermalZoneInformation` (ACPI 영역이며 CPU 접합 온도가 아님). 읽을 수 없으면 Unknown |
| 작업 버전 | 작업 소스 3개의 SHA256 |

수집하지 않는 항목: 일련번호, 컴퓨터 이름, 사용자·계정 이름, 도메인, 제품 ID, 파일 경로, 프로세스 목록, 네트워크 정보, 사용자가 입력한 전원 계획 이름.
검증기는 사용자 경로가 들어 있는 결과를 실패로 처리한다.

## 6. 모델

| 모델 | 정의 | 보정 비용 |
|---|---|---|
| **Model A** 독립 작업 기준 | protocol-2의 M0. 장비 단독 시간으로 계산하고 경합은 무시 | 3조건 (A-c1, P-t1, B-s1) |
| **Model B** 기존 구조 (판정 대상) | 엔진·fairShare 정책·M4 보정 절차를 그대로 쓰고 코어 수만 일반화. pCores=P, eCores=E (**물리 코어**) | 6조건 × 5회 = 30회 |
| 보조 M1 논리=물리 | 논리 프로세서 12개를 동일 코어로 보는 단순 모델. 반례 확인용 | 3조건 |
| 보조 M2 정적 배치 | P부터 채우고 E에 고정 (Windows 스케줄링 진단용) | 6조건 |
| 보조 B-ratio 전이 | Model B 구조 + Mac 비율(E/P 0.645, P 전체 활성/단독 0.922, 대역폭/단일 스트림 3.07) + 장비 단독 3조건 | 3조건 |
| Model C | **정의하지 않음.** Model B가 실패하거나 구조적 한계가 확인된 경우에만 새 프로토콜과 새 측정으로 진행. Model B의 최초 결과는 보존 | — |

보조 모델은 판정하지 않는다. 보조 모델이 더 정확하게 나오면 그것은 Model C **후보**일 뿐이며, 같은 데이터로 검증했다고 주장하지 않는다.

### 6.1 Hybrid CPU 차이를 다루는 방식

| 차이 | 처리 |
|---|---|
| P/E 구성 (M2 4+4, i7-1355U 2+8) | 측정한 위상에서 가져옴. P 속도표와 E 속도는 장비 측정으로만 보정 |
| 물리 코어와 논리 스레드 | **논리 12개를 코어 12개로 모델링하지 않는다.** Model B는 물리 10코어만 쓰므로 11–12 스레드(SMT 범위)에서는 시분할로 계산한다. 이 구간의 오차를 따로 보고한다 (§7 동시 실행 수준별 지표) |
| SMT 자원 공유 | 모델링하지 않음 (근거 없음). 구조적 한계로 기록. SMT 범위 오차가 그 크기를 보여 준다 |
| OS 스케줄링 | fairShare 가정을 그대로 시험. 정적 배치 보조 모델과의 차이로 진단. Thread Director 내부 동작은 가정하지 않음 |
| 주파수 변동 | "다중 P 속도 저하" 경험 계수로만 반영 (클럭 메커니즘이라고 주장하지 않음). 유효 성능 카운터는 기록만 함 |
| 메모리 경합 | 대역폭 상한을 B-s8에서 보정. 메모리 규격은 메타데이터로 기록 |
| 지속 부하, 열, 전력 | 모델링하지 않음. 세션 내 드리프트(순서 대 값의 Spearman ρ, 전반·후반 평균), passive limit 표본, 열 정지로 영향을 측정 |
| 코어별 처리량, 전력, 스케줄링 효율 | 측정 근거가 없는 값은 확정하지 않음 |

## 7. 분석 지표와 Mac 결과 (별도 보고)

`evaluate.mjs`는 다음을 계산한다: 보류 중앙·최대·평균 APE, MAE, RMSE, 부호 오차(평균·중앙, 양수 = 모델이 느리게 예측), 반복성, 계열별·동시 실행 수준별 오차, 기준 모델 비교, 보정 비용, 세션 간 전이, 드리프트, 시작 편차.

**분석 이식 검증:** 일반화한 코드로 기존 Mac run 2를 다시 계산했다. M0, M1, M2, M4의 보류 중앙·최대 APE와 최악 시나리오가 `validation-run2.json`과 **비트 단위로 같다** (테스트로 고정).
결과 파일: [`results/mac-m2-reanalysis.json`](../../research/lab/xplat/results/mac-m2-reanalysis.json) (원본은 수정하지 않음).

Mac run 2 (protocol-2 확증 세션, **동일 장비 예측**)의 새 지표:

| 모델 | 중앙 / 최대 APE | MAE | RMSE | 평균 / 중앙 부호 오차 |
|---|---|---|---|---|
| Model A (M0) | 19.6% / 61.7% | 0.282 s | 0.394 s | −26.0% / −19.6% |
| Model B (M4) | 2.8% / 8.4% | 0.037 s | 0.052 s | +1.0% / 0.0% |
| 보조 M1 (논리=물리) | 16.7% / 50.6% | 0.165 s | 0.199 s | −17.2% / −16.7% |
| 보조 M2 (정적 배치) | 4.7% / 15.4% | 0.055 s | 0.074 s | +0.2% / −0.9% |

| 동시 실행 수준 (Mac) | n | Model A 중앙 / 최대 | Model B 중앙 / 최대 / 부호 |
|---|---|---|---|
| 1–4 스레드 (≤ P) | 6 | 6.2% / 22.4% | 2.3% / 8.4% / +0.1% |
| 5–8 스레드 (≤ 물리) | 9 | 17.7% / 50.6% | 2.3% / 7.4% / +0.4% |
| 8 초과 (초과 구독) | 7 | 45.2% / 61.7% | 4.8% / 8.2% / +2.6% |

Model B의 보정 비용은 Mac에서 6조건 30회, 49.1 s로 세션 측정 시간의 18.7%였다. 드리프트 ρ는 0.08로, 2초 이하 실행에서 지속 부하 영향이 보이지 않았다.
Mac에는 SMT가 없으므로 "SMT 범위" 구간이 없다. 이 구간은 Windows에서만 평가된다.

Windows 결과는 측정 후 `EVALUATION.md`로 생성한다. Mac 결과와 섞지 않으며, **동일 장비 예측(Mac)과 교차 장비 보정 후 예측(Windows)을 다른 열로 표시**한다.
구조는 [CROSS_PLATFORM_EVALUATION_TEMPLATE](CROSS_PLATFORM_EVALUATION_TEMPLATE.md)를 참고한다.

## 8. Feasibility Gate와의 관계

G1–G7과 기준은 바꾸지 않는다. 이번 프로토콜로 얻을 수 있는 G5 결과는 다음 중 하나다. **어떤 경우에도 G5 PASS는 나오지 않는다.**

| 결과 | G5 표기 |
|---|---|
| 모든 수락 기준 통과 | PARTIAL EVIDENCE: 2번째 아키텍처/OS로 구조가 전이됨 (장비별 6조건 보정 필요). 측정 없는 파라미터 예측(E2)과 제3 장비는 미검증 |
| Model B 실패 (측정은 유효) | 이 장비에서 FAIL. Model B 결과 보존. Model C는 xplat-2와 새 측정으로만 진행 |
| 반복성만 실패 | PARTIAL EVIDENCE (노이즈 한계) |
| 측정 무효 또는 위상이 등록과 다름 | NOT EVALUABLE |

이번 측정으로도 다음은 미검증으로 남는다: AMD Ryzen 데스크톱, Intel 데스크톱, 외장 GPU, 실제 게임, 지원하지 않는 실제 프로그램, 구매 판단 정확도(G7, DATA-01/02/03 Blocked).
노트북 두 대의 결과로 데스크톱 PC 시장 전체에 일반화할 수 있다고 판단하지 않는다.

## 9. 검증 내역과 한계

- 테스트 `node --test lab/v2/xplat/tests/` 21개 모두 통과. 기존 엔진 테스트 14개도 통과.
  - Mac에서 실제 키트 스모크 실행: 원본 트리와 패키지 양쪽에서 실행했다. 패키지 실행에서는 무결성이 `verified`로 표시됐다.
  - 변조 거부: 값 수정, 순서 변경, 체크섬 오류, 실행 누락, 사용자 경로, 다른 프로토콜, 미등록 파일, 키트 파일 수정.
  - importer: zip과 sidecar 확인, 덮어쓰기 거부.
  - 합성 2P+8E 장비: 6조건으로 파라미터를 회복하고 보류 오차 0. 위상 대체·모순 규칙, Model B 보정 실패 보고.
  - JSON Schema 적합성.
- **PowerShell 스크립트는 Windows에서 실행해 보지 않았다** (개발 환경에 PowerShell이 없음). 독립 정적 검토에서 다음 결함 4건이 나왔고 모두 수정했다:
  1. 텔레메트리 응답과 요청의 짝이 맞지 않음
  2. 자식 프로세스가 종료된 뒤 stdin에 쓰면 실행기가 충돌함
  3. Ctrl+C 이후 zip이 생성되지 않음
  4. 텔레메트리 누락이 기록되지 않음

  같은 검토에서 C# 구조체 오프셋, WMI 클래스 이름, PS 5.1 문법, 인수 전달은 문제없다는 의견이 나왔다.
  첫 Windows 스모크 실행이 이 부분의 실제 검증이다. 스모크 로그의 `topology`와 `telemetry: … available` 줄로 확인한다.
- ACPI 온도는 CPU 온도가 아니며, 많은 노트북에서 고정값이거나 늦게 갱신된다. 온도를 읽을 수 없으면 실행 시간 상한과 휴식만으로 부하를 제한한다.
- Samsung Settings 성능 모드는 읽을 수 없어 사용자 보고로만 기록한다.
- 사전 등록은 저장소 파일과 SHA로만 이루어졌다 (외부 타임스탬프 없음).

## 10. 사용자가 할 일 (완료: 2026-11-29 측정, 결과는 §11)

Galaxy Book3에서 PowerShell을 열고, 키트 폴더에서 다음을 실행한다 (자세한 절차는 키트 안 `WINDOWS_MEASUREMENT_GUIDE.md`).

```powershell
cd $env:USERPROFILE\SimblyKit\simbly-xplat-kit-1.0.0
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download   # 한 번만
.\run-measurement.cmd -Smoke                                                        # 약 1분, 자체 점검
.\run-measurement.cmd                                                               # 약 25–35분, 손대지 않음
```

반환할 파일: `results\simbly-xplat-result-win-*.zip`과 `.zip.sha256` (중단된 시도가 있으면 그것도 함께).
Samsung Settings 성능 모드 값과 화면에 나온 경고도 함께 알려 준다. Mac에서 이어지는 단계:

```sh
node lab/v2/xplat/analysis/import-result.mjs <zip>
node lab/v2/xplat/analysis/evaluate.mjs device lab/v2/xplat/results/devices/<label>
```

## 11. Galaxy Book3 측정 결과와 판정 (2026-11-30)

자동 생성 수치: [`EVALUATION.md`](../../research/lab/xplat/results/evaluations/win-20261129-144502Z/EVALUATION.md) · [`evaluation.json`](../../research/lab/xplat/results/evaluations/win-20261129-144502Z/evaluation.json).
탐색적 진단(판정 안 함): [`diagnostics.json`](../../research/lab/xplat/results/evaluations/win-20261129-144502Z/diagnostics.json).
게이트 재평가: [`feasibility-gate-reassessment-xplat-1.json`](../../research/lab/xplat/results/feasibility-gate-reassessment-xplat-1.json).

**결론 한 줄:** Model B 구조는 i7-1355U에서 장비별 6조건 보정 후 계산 경합(A·C 계열)은 기준 안으로 예측했다. 그러나 메모리 스트림 경합(B·D 계열)을 16–25% 빠르게 예측해 최대 APE 기준을 넘었다. 등록 판정은 **"Model B fails (measurement valid)" — G5 FAIL on this device for Model B. Preserved as is. Model C only via protocol xplat-2 with new measurements.**

### 11.1 수신·검증·가져오기

| 단계 | 결과 |
|---|---|
| 결과 zip SHA256 | `2ae2b2f6…3b37`. 전달받은 값과 **일치** (56,888 bytes) |
| 패키지 내용 | 허용 파일 8개뿐. 경로 탈출 없음 |
| 검증기 (Mac, 등록 프로토콜 기준) | **PASS.** SHA256SUMS, manifest, 프로토콜 SHA `a453c2b2…`, 시드 순서 재현, 280회 모든 작업 체크섬, 타일 수, 메타데이터 schema, 개인 경로 없음. 경고 1건: `session 2 deviation: telemetry-missing` |
| 키트 무결성 | 두 세션 모두 `verified` (KIT_MANIFEST `1f73cf22…`) |
| 가져오기 | `import-result.mjs`로 `results/devices/win-20261129-144502Z/`에 복사. 덮어쓰지 않음 |
| Smoke (증거 아님) | `simbly-xplat-result-smoke-20261129-144435Z.zip`을 등록 smoke 프로토콜로 검증해 PASS. 12회, conforming |
| 측정 장비 (수집값) | i7-1355U, **실측 위상 2P(논리 4)+8E(논리 8)**, 물리 10 / 논리 12. 16 GiB LPDDR4 4267 MT/s. Windows 11 Home 25H2 26200.9711. Node v26.13.1 / V8 14.6.202.34-node.40 (등록 버전과 동일). AC, Balanced. 온도 Unknown. Samsung Settings "최적화"(사용자 보고, 수집 불가) |

**파이프라인 결함 1건 발견·수정.** `import-result.mjs`는 device 폴더에 `import-record.json`을 쓴다. 그런데 kit 검증기는 이 파일을 "SHA256SUMS에 없는 파일"로 거부한다. 그래서 가져온 직후 `evaluate.mjs device`가 항상 실패했다. 기존 테스트는 가져오기와 평가를 따로만 시험해서 이 문제를 잡지 못했다.
수정은 분석 계층에서만 했다. 봉인된 kit 1.0.0의 `validate-result.mjs`는 바꾸지 않았다. `evaluate.mjs`의 `validateImported()`는 **그 한 가지 오류만**, 그리고 import-record가 현재 manifest SHA에 묶여 있을 때만 허용한다.
회귀 테스트도 추가했다. 가져오기 → 평가 성공, manifest SHA를 위조한 record 거부, 추가 파일 거부를 확인한다. 모델·보정·지표 코드는 바꾸지 않았다.

### 11.2 데이터 적격성 (사전 등록 기준)과 텔레메트리 누락

| 기준 (`acceptance.measurementValidity`) | 세션 1 (확증) | 세션 2 (반복 재현) |
|---|---|---|
| 28 × 5 = 140회 complete | ✓ | ✓ |
| 모든 체크섬 = 등록값, 풀 타일 수, 시간 초과 없음 | ✓ | ✓ |
| AC 전원 (측정) | ✓ 28/28 표본 AC (배터리 51%) | 27/28 표본 AC (54%). **order 0–4 이후 표본 1회 누락** |
| 배경 부하 (경고 10%, 중단 30%) | 3.2% ok | 0.9% ok |
| 열 정지 / 미복구 열 정지 | 0 / 0 (온도 Unknown) | 0 / 0 (온도 Unknown) |
| 편차 기록 | 없음 | `telemetry-missing` (afterOrder 4) |
| 등록 검증기 conforming 판정 | conforming | conforming. 비적합 사유는 battery-power, runtime-version, 미복구 thermal-pause뿐이며 해당 없음 |

**판단.**
- 확증 판정은 프로토콜대로 "첫 번째 complete·conforming 세션 1"만 쓴다. 세션 1에는 누락이 없으므로 **G5 판정 데이터는 누락의 영향을 받지 않는다.**
- 세션 2는 등록 규칙상 적격한 반복 재현 세션으로 유지한다. 다만 order 0–4의 5회는 **전원 미확인 구간**으로 표시한다.
  - 그 직전 기록(세션 1 종료 14:50:04Z)과 직후 기록(14:55:44Z)은 모두 AC였고, 배터리는 51%에서 54%로 올랐다. AC가 계속 연결되어 있었다는 것과 일치하지만, 그 구간을 직접 측정한 것은 아니다.
  - 온도는 두 세션 모두 처음부터 Unknown이었다(ACPI zone 0개). 열 감시는 원래부터 등록된 `ifUnavailable` 조항(실행 시간 상한·휴식으로 부하 제한)으로 운용됐으므로, 누락으로 **추가로 생긴 열 감시 공백은 없다.**
- 데이터를 제거하거나 경고를 지우지 않았다. 대신 민감도를 계산했다.

| 세션 2 | 실행 수 | Model B 중앙 / 최대 (최악) | Model A 중앙 | CV≤5% 비율 | 등록 기준 |
|---|---|---|---|---|---|
| 전체 (원래 분석) | 140 | 7.0% / 24.9% (B-s4) | 47.1% | 85.7% | 불합격 |
| order 0–4 제외 | 135 | 7.0% / 24.2% (B-s4) | 47.1% | 89.3% | 불합격 |
| order 0–9 제외 (다음 AC 표본까지) | 130 | 6.9% / 22.6% (D-c4-s4) | 47.0% | 89.3% | 불합격 |

누락 구간 5회의 값은 같은 조건 다른 반복 대비 0.88–1.07배였다. 느려진 쪽으로 치우치지 않았다. **텔레메트리 누락은 어떤 판정도 바꾸지 않으며, 이 때문에 재측정할 필요는 없다.**

### 11.3 Model A / Model B 보류 22개 실제 예측 오차

| 모델 | 세션 1 (확증) 중앙 / 최대 (최악) | 평균 APE | MAE | RMSE | 평균 / 중앙 부호 | 세션 2 (반복) 중앙 / 최대 |
|---|---|---|---|---|---|---|
| **Model A** 독립 작업 | 46.5% / 64.6% (D-c2-s6) | 45.5% | 0.465 s | 0.522 s | −45.5% / −46.5% | 47.1% / 64.2% |
| **Model B** 기존 구조 (판정) | **6.4% / 22.8% (B-s4)** | 9.5% | 0.103 s | 0.140 s | −5.4% / −4.5% | 7.0% / 24.9% |
| 보조 M1 논리=물리 | 46.5% / 64.6% | 44.4% | 0.453 s | 0.507 s | −44.4% | 47.1% / 64.2% |
| 보조 M2 정적 배치 | 6.3% / 55.4% (A-c3) | 11.9% | 0.094 s | 0.121 s | +6.9% | 6.3% / 56.6% |
| 보조 Mac 비율 전이 | 21.5% / 37.0% (D-c4-s4) | 20.9% | 0.215 s | 0.249 s | −20.9% | 21.0% / 38.1% |

| 수락 기준 (세션 1) | 기준 | 결과 |
|---|---|---|
| 측정 유효성 | 위 표 | **PASS** |
| 반복성 | CV≤5% 시나리오 ≥ 90% | **FAIL** 78.6% (세션 2 85.7%, Windows G3 근거도 FAIL) |
| Model B 교차 장비 | 중앙 ≤10% **그리고** 최대 ≤20% | **FAIL** 6.4% ✓ / 22.8% ✗ |
| 경합 모델 가치 | Model A ≥ 2 × Model B | **PASS** 7.3배 |

**강건성 (탐색적).** 세션 1에서 반복 1회씩을 빼고 다시 계산해도 Model B 최대 APE는 21.3–26.2%였다. 기준을 통과하는 경우가 없었다(세션 2는 22.5–25.0%).
세션 간 전이(판정 안 함)도 비슷했다. 세션 1로 보정해 세션 2를 예측하면 7.0% / 22.7%, 반대로 하면 6.4% / 25.9%다. 최대 기준 실패는 경계선에서 생긴 우연이 아니다.

### 11.4 작업별 오차와 잔여 편향 (Model B, 보류)

| 계열 | n | 세션 1 중앙 / 최대 / 평균 부호 | 세션 2 중앙 / 최대 / 평균 부호 | Mac run 2 (동일 장비) 중앙 / 최대 / 부호 |
|---|---|---|---|---|
| A 계산 확장 | 8 | 3.5% / 12.2% / +1.1% | 3.7% / 12.7% / +1.7% | 1.7% / 3.4% / −0.7% |
| B 메모리 스트림 | 4 | **20.2% / 22.8% / −20.3%** | **18.5% / 24.9% / −19.5%** | 3.3% / 3.4% / −2.2% |
| C 렌더형 풀 + 계산 배경 | 6 | 5.7% / 11.0% / +0.5% | 5.2% / 15.1% / +2.3% | 6.9% / 8.4% / +6.5% |
| D 계산 + 스트림 혼합 | 3 | **20.3% / 22.1% / −17.8%** | **22.8% / 23.1% / −18.6%** | 1.9% / 3.5% / −2.3% |
| E 렌더형 풀 + 스트림 배경 | 1 | 2.9% | 4.7% | 4.8% |

| 동시 실행 수준 (세션 1) | n | Model B 중앙 / 최대 / 부호 |
|---|---|---|
| 1–2 스레드 (≤ P) | 1 | 18.0% / 18.0% / −18.0% (B-s2) |
| 3–10 스레드 (≤ 물리, E 코어 진입) | 16 | 5.7% / 22.8% / −8.8% |
| 11–12 스레드 (SMT 범위) | 3 | 6.6% / 6.7% / +5.4% |
| 12 초과 (초과 구독) | 2 | 11.6% / 12.2% / +11.6% |

**실패 원인 (측정 근거).**

1. **메모리 대역폭이 점진적으로 포화된다. Model B는 이를 구조적으로 표현하지 못한다.**

   | 스트림 수 | 1 | 2 | 3 | 4 | 6 | 8 |
   |---|---|---|---|---|---|---|
   | i7-1355U 실측 총 처리량 (세션 1) | 15.6 | 24.4 | 28.5 | 32.0 | 33.8 | 35.8 GB/s |
   | 선형 대비 | 1.00 | 0.78 | 0.61 | 0.51 | 0.36 | 0.29 |
   | Model B 예측 처리량 | 15.6 | 29.7 | 36.5 | 41.5 | 41.5 | 41.5 GB/s |
   | Mac M2 실측 선형 대비 (run 2) | 1.00 | 0.94 | 0.92 | 0.78 | 0.49 | 0.37 |

   - Mac은 3개까지 거의 선형으로 늘다가 약 62 GB/s에서 꺾인다. "공정 분배 + 단일 대역폭 상한" 구조와 맞는 모양이다.
   - i7-1355U는 스트림 2개부터 처리량이 떨어진다. 2개는 둘 다 P 코어에 들어갈 수 있는 수인데도 그렇다. 꺾이는 지점 없이 점점 포화한다.
   - 단일 상한 구조로는 이 곡선을 나타낼 수 없다. 2–4개 구간에서 체계적으로 빠르게 예측하는 이유다.
2. **대역폭 상한 보정값이 과대 추정된다.** 등록 레시피는 상한을 B-s8의 작업별 속도 합(rateSum)으로 정한다.
   - Mac run 2에서는 B-s8 작업 종료 편차가 중앙 1.05배로 거의 동시에 끝났다. 그래서 rateSum(63.4 GB/s)과 makespan 기준 총 처리량(61.9 GB/s)이 비슷했다.
   - 이 장비에서는 B-s8 작업 종료 시각이 1.4–1.6배 벌어진다. 그래서 상한이 41.5 GB/s로 잡혔는데, makespan 기준 실측은 35.8 GB/s다.
   - 결과적으로 보정 조건인 B-s8조차 −13.6%로 맞지 않는다(세션 2 −15.2%). 이 값이 D 계열(계산+스트림) 오차로도 이어진다.
3. **SMT 범위·초과 구독은 반대 방향(+)으로 치우친다.** A-c12는 +6.6%, A-c16은 +12.2%, C-p8-b8은 +11.0%다.
   - 등록 규칙(물리 10코어만 코어로 봄, SMT 미모델링)에서는 12개 이상 스레드를 시분할로 계산한다. 실측은 그보다 빠르다.
   - 논리 프로세서 추가분이 처리량을 낸다는 것과 일치하지만, SMT 효과를 따로 분리해 측정하지는 않았다.
   - 기준 안의 오차지만 잔여 편향이다. Mac에는 SMT가 없어서 이 구조가 시험된 적이 없다.
4. **계산 경합 구조는 전이됐다.** A 계열 중앙 3.5%, C 계열 5.7%다.
   - E/P 속도비(0.438)와 P 다중 활성 비(0.955)를 장비 보정으로 얻으면 3–10 스레드 계산 확장을 잘 예측한다.
   - Mac의 C 계열 +6.5% 편향은 이 장비에서 +0.5%로, 같은 방향의 큰 편향이 재현되지 않았다.

**보조 모델이 시사하는 점 (판정 안 함).**
- M2 정적 배치의 A-c3 55.4% 오차는 "P부터 채우고 E에 고정" 가정이 3스레드 실측과 맞지 않음을 보여 준다.
- M1(논리=물리)은 Model A 수준(46.5%)이었다.
- Mac 비율 전이(21.5%)는 장비 단독 조건만으로 Mac 비율을 옮기는 방식이 통하지 않음을 보여 준다. E/P 0.645 → 0.438, 대역폭/단일 스트림 3.07 → 2.67이다. 측정 없이 파라미터를 예측하는 E2의 전망에도 불리한 근거다.
- 기준을 통과한 보조 모델은 없다. Model C 후보의 근거는 보조 모델 수치가 아니라 위 1–3의 구조 분석이다.

### 11.5 반복성과 측정 환경

| 항목 | 세션 1 | 세션 2 | Mac run 2 |
|---|---|---|---|
| CV ≤ 5% 시나리오 | **78.6%** (최대 CV 12.1%) | **85.7%** (최대 10.1%) | 96.4% |
| 초과 시나리오 | A-c2, B-s1, B-s8 (보정 조건), D-c4-s2, D-c4-s4, E-p8-bs4 | B-s2, C-p8-b8, D-c4-s2, D-c4-s4 | — |
| 드리프트 ρ / 전반→후반 평균 | −0.099 / 1.019 → 1.001 | −0.128 / 1.007 → 0.998 | 0.08 |
| 시작 편차 최대 | 23 ms (makespan의 2.1%) | 11 ms (1.0%) | 103 ms (6.4%) |
| 유효 성능 카운터 | 154–185% (중앙 172%) | 163–193% (중앙 171%) | — |
| passive limit / 열 정지 | 0 / 0. ACPI zone 0개라 판단 근거 없음 | 0 / 0. 근거 없음 | — |

세션 1의 반복성 미달은 반복 1회짜리 이상값 때문이다. 그 1회를 빼면 A-c2는 CV 12.1% → 0.8%, E-p8-bs4는 10.3% → 1.2%, D-c4-s2는 8.2% → 0.9%가 된다.
이상값 중 3개(order 38, 46, 47)는 약 25초 안에 몰려 있어 일시적 간섭과 일치한다. 원인은 기록으로 확인할 수 없다.
보정 조건 3개(A-c2, B-s1, B-s8)가 이상값을 포함했다. 하지만 Model B는 중앙값으로 보정하고, 이상값이 적은 세션 2로 보정해도 최대 24.9%였다. 따라서 Model B 실패는 반복성 문제로 설명되지 않는다.
후반이 전반보다 약간 빨랐고 유효 성능 카운터도 안정적이었다. 약 5분 세션에서 지속 부하로 인한 성능 저하 기록은 없다. 단, 온도를 읽지 못했으므로 열 제한이 없었다고 결론 내리지 않는다.

### 11.6 보정 비용

Model B: 6조건 × 5회 = 30회, 측정 52.1 s(세션 1). 세션 측정 시간 269 s의 19.4%다. Mac은 49.1 s, 18.7%였다. Model A와 보조 단일 조건 모델은 3조건 15회, 20.6 s다.

### 11.7 Mac 결과와 비교 (서로 다른 질문, 합치지 않음)

| 항목 | Mac M2 run 2: 동일 장비 검증 | i7-1355U 세션 1: 장비별 보정 후 예측 |
|---|---|---|
| Model B 중앙 / 최대 | 2.8% / 8.4% (**통과**) | 6.4% / 22.8% (**실패**) |
| Model B MAE / RMSE / 평균 부호 | 0.037 s / 0.052 s / +1.0% | 0.103 s / 0.140 s / −5.4% |
| Model A 중앙 / 최대 | 19.6% / 61.7% | 46.5% / 64.6% |
| A ÷ B (경합 모델 가치) | 6.9배 | 7.3배 |
| 반복성 | 96.4% | 78.6% |
| E / P 단독 속도비 | 0.645 | 0.438 |
| P 전체 활성 / 단독 | 0.922 | 0.955 |
| 대역폭 상한 (보정값) / 단일 스트림 | 63.4 / 20.6 GB/s (3.07배) | 41.5 / 15.6 GB/s (2.67배) |
| SMT | 없음 | P 코어 2-way (11–12 스레드 구간 존재) |

**교차 하드웨어 적용 가능성 (이 두 장비 범위에서만).**
- 계산 경합 부분(공정 분배, P/E 속도표)은 장비별 6조건 보정으로 두 번째 아키텍처·OS에 전이됐다.
- 메모리 경합 부분은 전이되지 않았다.
- 장비 하드웨어 비율(E/P, 대역폭/단일)은 장비마다 크게 달라 측정 없이 옮길 수 없었다.
- 노트북 두 대의 결과다. 데스크톱 PC 시장, AMD Ryzen 데스크톱, Intel 데스크톱, 외장 GPU, 실제 게임·프로그램으로 일반화하지 않는다.

### 11.8 재측정 필요 여부

| 목적 | 판단 |
|---|---|
| 텔레메트리 누락 보완 | **불필요.** 확증 세션에는 누락이 없고, 민감도 분석에서 판정이 바뀌지 않는다 (§11.2) |
| 같은 프로토콜로 Model B 재판정 | **불필요하고 허용되지도 않는다.** 측정은 유효했다. 실패는 체계적이고 두 세션에서 재현됐으며 반복 1회 제외에도 유지된다. 통과 세션을 찾으려고 다시 측정하는 것은 "첫 conforming 세션 1" 규칙 위반이다 |
| G3 반복성 (Windows) | **새 프로토콜과 새 측정이 필요.** E4: 사전 등록된 이상값·환경 통제 규칙, 두 세션 연속 ≥90%. 이번 결과를 사후에 고쳐 통과로 바꾸지 않는다 |
| Model C (메모리 경합 구조 개선) | **진행한다면 새 프로토콜 xplat-2 등록 후 새 측정이 필요.** 아래 조건을 모두 갖춰야 한다 |

Model C를 진행할 때의 조건:
- Model B의 이번 결과는 그대로 보존한다.
- 구조 후보(가설일 뿐, 검증되지 않음): 스트림 수에 따른 점진 포화 곡선, makespan 기준 대역폭 보정, P 코어 SMT 처리량.
- 보정에 쓰는 스트림 조건과 **겹치지 않는 새 보류 조건**을 측정 전에 정의한다. 기존 B-s2–B-s6을 보정에 쓰면 이번 보류 세트를 소모하기 때문이다.
- Mac 원본에서도 재검증해 Model B의 Mac 성능을 해치지 않는지 확인한다.
- 가능하면 제3 장비에서도 검증한다.

이번 작업에서는 Model C를 정의하거나 등록하지 않았다. 등록 여부와 범위는 사용자 결정 사항이다.

### 11.9 Feasibility Gate 재평가

원본 [`feasibility-gate.json`](../../research/lab/results/feasibility-gate.json)의 정의·기준·내용은 수정하지 않았다. SHA `c0a180e1`은 그대로다. 재평가는 [`feasibility-gate-reassessment-xplat-1.json`](../../research/lab/xplat/results/feasibility-gate-reassessment-xplat-1.json)에 기록했다.

| 게이트 | 이전 | 재평가 | 근거 |
|---|---|---|---|
| G1 엔진 정확성·결정성 | PASS | **PASS** (변화 없음) | 엔진 테스트 14/14 재실행, `engine.mjs` SHA 불변 |
| G2 단일 기기 모델 타당성 | PASS (조건부) | **PASS (조건부, Apple M2 한정)** | 같은 구조를 i7-1355U에서 자체 보정해도 최대 기준을 넘었다. 모델 구조의 일반 속성이 아니라 M2 한 대의 결과로 범위를 좁힌다 |
| G3 측정 반복성 | CONDITIONAL | **CONDITIONAL** (Windows 근거 FAIL 추가) | i7-1355U 78.6% / 85.7%. E4 조건(두 세션 연속 ≥90%)은 두 장비 모두 미충족 |
| G4 경합 모델 가치 | PASS | **PASS** (두 번째 장비에서 재현) | 7.3배 (세션 2 6.7배) |
| G5 하드웨어 일반화 | FAIL (평가 불가) | **FAIL (평가됨)** | Model B 최대 22.8% > 20%. 등록 문구: G5 FAIL on this device for Model B |
| G6 실제 프로그램 | FAIL (미실행) | **FAIL (미실행)** | 변화 없음 |
| G7 구매 판단 데이터 | FAIL | **FAIL** | DATA-01/02/03 Blocked 유지 |
| **전체** | NOT PASSED | **NOT PASSED · 제품 개발 차단 유지** | — |

[DEVELOPMENT_ROADMAP](DEVELOPMENT_ROADMAP.md) §2에서 "G5 실패"는 구매 지원 방향 중단 검토로 이어진다.
- 다만 그 재평가 게이트의 전제(E1: 동질 코어 x86 포함 2대 이상, E3: 실제 프로그램)는 아직 다 채워지지 않았다.
- 현재 근거로는 **구매 지원 방향을 뒷받침할 수 없다.** 방향 전환과 Model C(xplat-2) 진행 여부는 사용자 결정 사항이다.
- 0.2.0-rc.3 공개 출시 차단 항목(DATA-01/02/03, CI-01, STAGE-01, SEC-01/02, LEGAL-01, OPS-01/02, QA-01, REL-03)과 데이터 사용권 문제는 그대로 유지한다.
- 새 UI·3D·제품 기능은 개발하지 않았다.

### 11.10 검증 내역과 보존

- `node --test lab/v2/xplat/tests/`: 21개 중 19개 통과. 가져오기 → 평가 회귀 검사를 추가했다.
  - 실패 2개는 키트 스모크 실행 테스트다. 개발 Mac이 배터리 28%(방전 중)여서 런너의 30% 안전 정지가 정상 작동해 중단됐다. 코드 회귀가 아니다.
  - AC 연결 후 재실행해야 이 2개의 통과를 확인할 수 있다. 통과로 집계하지 않았다.
- `node --test lab/v2/tests/engine.test.mjs`: 14/14 통과.
- 작업 전후 SHA 불변: 다음 파일은 수정하지 않았다.
  - protocol-v1/v2, Mac 측정·검증 원본, `feasibility-gate.json`, `cross-hardware-blender.json`, 엔진·하네스, kit 1.0.0 zip(`dcd8c73b`), rc.3 아카이브(`636b9829`)
  - xplat 프로토콜·REGISTRATION, `mac-m2-reanalysis.json`
- 변경·추가한 파일:
  - 수정: `analysis/evaluate.mjs`(`validateImported`), `tests/kit.test.mjs`(회귀)
  - 추가: `analysis/diagnose.mjs`(탐색적 진단), `results/devices/win-20261129-144502Z/`(가져오기 결과), `results/evaluations/win-20261129-144502Z/`(평가·진단), 게이트 재평가 JSON
