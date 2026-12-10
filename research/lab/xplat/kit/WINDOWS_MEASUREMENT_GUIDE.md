# Simbly Windows 측정 가이드 (simbly-xplat-kit-1.0.0)

대상 장비: Samsung Galaxy Book3 (Intel Core i7-1355U, Windows). 전체 소요 약 **30–40분**이며, 그중 사람이 손을 대는 시간은 약 10분이다.

이 키트는 Mac에서 쓴 측정 코드와 **바이트 단위로 같은** 작업 실행기(`node\kernels.mjs`, `node\worker.mjs`, `node\harness-lib.mjs`)를
같은 Node.js 버전(v26.13.1)으로 실행한다. 28개 조건 × 5회를 2세션 측정하고 결과 zip 하나를 만든다.

**하지 않는 것:** 관리자 권한 요구, 프로그램 설치, PATH·레지스트리·시스템 설정 변경, 보안 기능(Defender, SmartScreen, VBS 등) 해제, BIOS 변경.
실행 정책은 `-ExecutionPolicy Bypass`로 **그 PowerShell 프로세스 하나에만** 적용된다. 시스템 정책은 바뀌지 않는다.

---

## 1. 준비 (5분)

1. **AC 어댑터를 연결**한다. 배터리 상태에서는 측정이 시작되지 않는다(프로토콜 요구 사항).
2. 브라우저, 메신저, 게임 런처, IDE 등 **다른 프로그램을 모두 종료**한다. 시작 전 배경 CPU 사용률이 30%를 넘으면 측정이 기다리다가 중단된다.
3. Windows 업데이트가 설치 중이면 끝난 뒤에 측정한다. OneDrive를 쓰면 작업 표시줄 OneDrive 아이콘 → **동기화 일시 중지(2시간)** 를 권장한다.
4. **전원 모드와 Samsung Settings의 성능 모드를 바꾸지 않는다.** 현재 값만 확인해 둔다. Windows 전원 모드는 키트가 자동 기록하고, Samsung Settings 값은 키트가 읽을 수 없으니 결과를 돌려줄 때 알려 준다.
5. 측정 중에는 노트북을 쓰지 않는다. 키트는 실행되는 동안 절전·화면 꺼짐을 막는다. 덮개는 열어 두고 통풍이 되는 평평한 곳에 둔다.

## 2. 키트 풀기와 확인 (3분)

1. `simbly-xplat-kit-1.0.0.zip`을 **`C:\Users\<사용자>\SimblyKit`** 같은 OneDrive 밖 폴더에 압축 해제한다. 바탕 화면이 OneDrive로 동기화되는 경우가 많으니 바탕 화면은 피한다.
2. 시작 메뉴에서 **Windows PowerShell**을 연다(관리자 아님).
3. 키트 폴더로 이동한다.

   ```powershell
   cd $env:USERPROFILE\SimblyKit\simbly-xplat-kit-1.0.0
   ```

4. (권장) zip 무결성 확인: 받은 zip 파일의 해시를 함께 받은 `simbly-xplat-kit-1.0.0.zip.sha256`의 값과 비교한다(다운로드 폴더에 있다면 아래 그대로).

   ```powershell
   Get-FileHash -Algorithm SHA256 $env:USERPROFILE\Downloads\simbly-xplat-kit-1.0.0.zip
   ```

   키트는 실행할 때마다 `KIT_MANIFEST.json`과 파일 SHA256을 대조한다. 다르면 측정을 시작하지 않는다.

## 3. Node.js 런타임 준비 (3분, 한 번만)

**왜 필요한가:** Mac 측정은 Node.js `worker_threads`로 실행됐다. 같은 코드와 같은 JIT(V8)를 써야 작업의 의미가 같다고 말할 수 있다.
PowerShell이나 C#으로 다시 작성하면 컴파일러와 런타임이 바뀌어 비교 가능성이 깨진다. 그래서 공식 **포터블 zip**을 키트 폴더 안에 풀어 쓴다.
설치 프로그램이 아니며 관리자 권한이 필요 없다. PATH나 레지스트리를 건드리지 않고, 키트 폴더를 지우면 함께 사라진다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download
```

- `https://nodejs.org/dist/v26.13.1/node-v26.13.1-win-x64.zip`을 내려받는다.
- 공식 SHA256 `e2edda75bfb089654705cf65a13b58933bfd5f57148e8ebda916f58a2474f1f7`과 비교하고, 다르면 사용하지 않는다(`.rejected`로 이름 변경).
- 직접 내려받고 싶다면 위 주소의 zip을 `runtime` 폴더에 넣고 `-Download` 없이 실행한다.

`Runtime ready: v26.13.1`이 나오면 된다.

## 4. 자체 점검 (1분, 증거 아님)

```powershell
.\run-measurement.cmd -Smoke
```

메타데이터 수집, 텔레메트리, 실행기, 체크섬, 검증기를 짧은 작업으로 확인한다. 마지막에 다음 두 줄이 나오면 된다.

```
result validator: PASS
Finished: all sessions complete, validator PASS.
```

`topology 2P (4 logical) + 8E (8 logical)`처럼 코어 구성이 표시되는지도 확인한다. `Unknown`이어도 측정은 가능하지만 결과를 돌려줄 때 알려 준다.
이 결과(`results\smoke-*`)는 증거로 쓰지 않는다. 문제가 생겼다면 이 zip도 함께 보내 준다.

## 5. 본 측정 (약 25–35분, 손대지 않음)

```powershell
.\run-measurement.cmd
```

진행 순서:

1. 하드웨어 메타데이터 수집 (10–30초)
2. **세션 1**: 배경 부하 확인 10초 → 워밍업 3회 → 140회 측정 (예상 6–12분)
3. **의무 휴식 5분** (발열·전력 회복)
4. **세션 2**: 같은 과정, 순서만 다름 (예상 6–12분)
5. 결과 검증 → zip 생성

화면에 `140/140`까지 진행 상황이 표시된다. 끝나면 다음이 나온다.

```
Result package:
  results\simbly-xplat-result-win-YYYYMMDD-HHMMSSZ.zip
  SHA256 ...
Finished: all sessions complete, validator PASS.
```

### 안전하게 중단하기

- 키트 폴더에 `STOP`이라는 빈 파일을 만들거나(다른 PowerShell 창에서 `New-Item STOP`), **Ctrl+C**를 누른다.
  Ctrl+C 뒤에 `일괄 작업을 끝내시겠습니까 (Y/N)?`가 나오면 `Y`를 누른다. 결과 zip은 그 전에 만들어진다.
- 그때까지의 결과는 `aborted` 상태로 보존된다. 다시 측정하면 **새 폴더**가 생긴다. 이전 시도도 지우지 말고 함께 보낸다.
- 키트가 스스로 멈추는 경우: 실행 1회 60초 초과, 세션 30분 초과, 체크섬 불일치, 여유 메모리 2 GiB 미만,
  배터리 전환, ACPI 온도 95 °C 이상이 120초 동안 85 °C 아래로 내려가지 않을 때.
  온도 센서를 읽을 수 없으면 Unknown으로 기록하고, 위의 시간 제한과 휴식으로만 부하를 제한한다.

## 6. 돌려줄 파일

`results` 폴더의 다음 파일을 Mac으로 옮긴다(USB, 클라우드 등 편한 방법).

| 파일 | 필수 |
|---|---|
| `simbly-xplat-result-win-*.zip` | 필수 |
| `simbly-xplat-result-win-*.zip.sha256` | 필수 |
| 중단된 시도의 zip이나 폴더 (`win-*`) | 있으면 모두 |
| `simbly-xplat-result-smoke-*.zip` | 문제가 있었을 때 |

함께 알려 줄 것: Samsung Settings 성능 모드 값, 측정 중 노트북을 사용했는지 여부, 화면에 표시된 경고.

Mac에서는 다음 명령으로 가져온다.

```sh
node lab/v2/xplat/analysis/import-result.mjs ~/Downloads/simbly-xplat-result-win-....zip
node lab/v2/xplat/analysis/evaluate.mjs device lab/v2/xplat/results/devices/win-...
```

## 7. 문제 해결

| 증상 | 조치 |
|---|---|
| `이 시스템에서 스크립트를 실행할 수 없으므로…` | `.ps1`을 직접 실행하지 말고 `.\run-measurement.cmd`를 쓰거나 `powershell -NoProfile -ExecutionPolicy Bypass -File …` 형식을 쓴다 |
| SmartScreen / "Windows의 PC 보호" | 키트는 서명되지 않은 스크립트다. 내용을 확인한 경우에만 "추가 정보 → 실행"을 누른다. 보안 기능을 끄지 않는다 |
| `Node.js was not found` | 3단계 실행 |
| 특정 세션만 다시 측정하라는 요청을 받았을 때 | `.\run-measurement.cmd -Sessions "2"` (값은 반드시 따옴표로 감싼다) |
| 탐색기에서 더블클릭하면 창이 바로 닫힘 | PowerShell 창에서 실행한다(2단계) |
| `Running on battery` | AC 어댑터 연결 후 다시 실행 |
| `The power source could not be read` | AC 연결을 직접 확인한 뒤 `.\run-measurement.cmd -ConfirmAcPower` (사용자 확인으로 기록됨) |
| `background CPU load stayed above…` | 다른 프로그램 종료, 작업 관리자에서 CPU를 쓰는 프로세스 확인 후 다시 실행 |
| `Kit files differ from KIT_MANIFEST.json` | zip을 새로 압축 해제한다. 파일을 수정하지 않는다 |
| zip 생성 실패 | `results\win-…` 폴더를 통째로 보낸다 |

## 8. 수집하는 정보와 수집하지 않는 정보

**수집:** CPU 모델·아키텍처·코어/논리 프로세서 수·P/E 코어 구성(EfficiencyClass)·SMT, 메모리 용량·모듈 규격(속도·종류·제조사·부품 번호),
OS 이름·버전·빌드, Node/V8 버전, 전원 연결·배터리 잔량, 전원 계획·전원 모드, 측정 전 배경 CPU 사용률(합계만),
ACPI 온도·CPU 주파수 카운터(읽을 수 있는 경우), 기기 제조사·모델명, GPU 이름(작업에는 사용하지 않음), VBS 상태, 측정 시간 원본.

**수집하지 않음:** 일련번호, 컴퓨터 이름, 사용자·계정 이름, 도메인, Windows 제품 ID, 파일 경로, 실행 중인 프로그램 이름, 네트워크 정보.
결과 검증기는 사용자 경로(`C:\Users\…`)가 포함된 결과를 실패로 처리한다.

## 9. 측정 의미

- 작업은 자체 작성한 정수 연산·메모리 스트리밍 커널이다. 어떤 실제 프로그램(게임, Blender 등)의 성능도 아니다.
- 결과는 이 노트북 한 대에 대한 것이다. 데스크톱 CPU, 외장 GPU, 실제 게임은 이 측정으로 검증되지 않는다.
