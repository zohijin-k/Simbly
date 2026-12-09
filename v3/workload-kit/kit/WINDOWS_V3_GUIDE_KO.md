# Simbly v3 작업 측정 가이드 (Windows · simbly-v3-workload-kit-0.2.0)

대상: 사용자 소유 Samsung Galaxy Book3 (Intel Core i7-1355U · 2P+8E · 10코어/12스레드 · Windows 11).
프로토콜: WK-1 (Mac에서 측정 전에 등록됨, `protocol\WK-1.protocol.json`, 등록 기록 `protocol\WK-1.REGISTRATION.json`). 이 파일 이름은 압축 해제 시 글자가 깨지지 않도록 영문으로 두었습니다.

## 이 키트가 하는 일 (쉬운 설명)

Mac(기준 기기 R1)에서 이미 기록한 것과 **똑같은 작업**을 이 노트북에서 실행하고 시간을 기록합니다.

| 작업 | 내용 | 기본 실행 |
|---|---|---|
| ① TypeScript 빌드 | Simbly 자체 코드 4천 줄을 실제 TypeScript 컴파일러(5.9.3, 키트에 포함)로 빌드. 전체 빌드 / 파일 하나 고친 뒤 다시 빌드 | 예 |
| ② 자체 제작 렌더 작업 | Mac과 바이트 단위로 같은 코드로 이미지 한 장을 32조각으로 나눠 계산 (8개·4개 동시 계산) | 예 |
| ③ Blender 렌더 (선택) | 공식 Blender가 이 노트북에 **이미 있고** 소유자가 승인한 경우에만. 키트는 Blender를 내려받지 않습니다. 없으면 “설치 안 됨”으로 기록하고 건너뜁니다 (실패 아님) | 아니요 |
| ④ 동시 작업 | ①②③을 “다른 계산 4개가 함께 도는 상태”에서도 한 번씩 더 측정 | 예 |

결과는 zip 파일 하나로 만들어집니다. 그 파일을 Mac으로 보내 주시면 됩니다. **이 키트를 실행하기 전까지 Windows 측정값은 하나도 없습니다.**

**하지 않는 것:** 관리자 권한 요구, 프로그램 설치, PATH·레지스트리·시스템 설정 변경, 보안 기능 해제, 개인 파일 읽기.
수집하지 않는 것: 일련번호, 컴퓨터 이름, 사용자 이름, 파일 경로, 실행 중인 프로그램 이름, 네트워크 정보.

## 필요한 시간

| 단계 | 시간 |
|---|---|
| 준비·압축 해제·Node 준비 | 약 10분 (한 번만) |
| 자체 점검(스모크) | 1–2분 |
| 본 측정 (①②④) | 약 10–15분, 손대지 않음 |
| Blender 포함 시 (선택) | 추가 30–60분 |

## 1. 준비

1. **AC 어댑터를 연결**합니다. 배터리로는 측정이 시작되지 않습니다.
2. 브라우저, 메신저, 게임 런처 등 **다른 프로그램을 모두 닫습니다**. 다른 프로그램이 CPU를 쓰면 키트가 기다리다가 멈춥니다.
3. Windows 업데이트가 진행 중이면 끝난 뒤에 합니다. OneDrive는 “동기화 일시 중지(2시간)”를 권장합니다.
4. 전원 모드와 **Samsung Settings 성능 모드(최적화 모드)**는 **바꾸지 말고** 현재 값을 메모해 두세요. 결과를 보낼 때 함께 알려 주세요. 키트는 이 설정을 바꾸지 않습니다.
5. 덮개를 열고 평평하고 통풍되는 곳에 둡니다.

## 2. 키트 풀기

1. `simbly-v3-workload-kit-0.2.0.zip`을 **OneDrive 밖** 폴더(예: `C:\SimblyKit`)에 압축 해제합니다. 바탕 화면은 피하세요.
2. 시작 메뉴에서 **Windows PowerShell**을 엽니다(관리자 아님).
3. 폴더로 이동합니다.

   ```powershell
   cd C:\SimblyKit\simbly-v3-workload-kit-0.2.0
   ```

4. (권장) 받은 zip의 해시를 함께 받은 `.sha256` 파일 값과 비교합니다.

   ```powershell
   Get-FileHash -Algorithm SHA256 $env:USERPROFILE\Downloads\simbly-v3-workload-kit-0.2.0.zip
   ```

## 3. Node.js 런타임 준비 (한 번만, 설치 아님)

Mac과 같은 Node.js v26.13.1이 필요합니다. 공식 **포터블 zip**을 키트 폴더 안에 풀어 씁니다(관리자 권한·시스템 설치 없음, 키트 폴더를 지우면 사라짐).

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download
```

공식 SHA256(`e2edda75…74f1f7`)과 다르면 사용하지 않습니다. `Runtime ready: v26.13.1`이 나오면 됩니다.

## 4. 환경 점검 (읽기만 함)

```powershell
.\check-environment.cmd
```

Node, 키트 무결성, 포함된 TypeScript, Blender 유무(선택), 디스크 여유, 전원, 배경 CPU 사용량을 보여 주고 **설치가 필요한 것**을 알려 줍니다.
필요한 설치는 3단계의 포터블 Node뿐입니다. Blender는 선택이며 소유자 승인이 있을 때만 씁니다.

## 5. 자체 점검 (1–2분, 증거 아님)

```powershell
.\run-workloads.cmd -Smoke
```

마지막에 `result validator: PASS`가 나오면 됩니다. 이 결과(`results\smoke-*`)는 측정값으로 쓰지 않습니다. 문제가 있으면 이 zip도 보내 주세요.

## 6. 본 측정 (약 10–15분)

```powershell
.\run-workloads.cmd
```

순서: 하드웨어 정보 수집 → ① TypeScript 빌드 20회 → 1분 휴식 → ② 렌더 작업 20회 → (③은 건너뜀) → 결과 검증 → zip 생성.
끝나면 `Result package: results\simbly-v3-wk-result-win-….zip`과 SHA256이 표시됩니다.

### Blender도 측정하려면 (선택 · 소유자 승인 필요)

WK-1은 **Blender 4.5.17 LTS**만 허용합니다(Mac과 같은 버전). 다른 버전은 `version-mismatch`로 기록하고 건너뜁니다.

1. blender.org 공식 **포터블 zip** `blender-4.5.17-windows-x64.zip`(추정: 약 0.4 GB, 압축 해제 후 약 1.3 GB — 공식 페이지의 실제 크기를 확인하세요)을 직접 받습니다. 받은 뒤 공식 `blender-4.5.17.sha256` 파일의 값과 비교합니다.

   ```powershell
   Get-FileHash -Algorithm SHA256 $env:USERPROFILE\Downloads\blender-4.5.17-windows-x64.zip
   ```

   키트 폴더의 `blender-portable` 폴더에 풉니다(예: `blender-portable\blender-4.5.17-windows-x64\blender.exe`). 설치 프로그램(.msi)이 아닌 zip을 쓰면 관리자 권한·시스템 변경이 없습니다.
2. `.\run-workloads.cmd -Blender` 로 실행합니다. 또는 `-Blender -BlenderPath "C:\경로\blender.exe"`.
3. Blender 파일이 없으면 이 단계만 “not-installed”로 기록되고 나머지는 정상 진행됩니다.

## 7. 안전하게 멈추기

- **Ctrl+C**를 누르거나, 다른 PowerShell 창에서 키트 폴더에 `New-Item STOP`으로 빈 `STOP` 파일을 만듭니다.
  `일괄 작업을 끝내시겠습니까 (Y/N)?`가 나오면 `Y`. 그때까지의 결과는 `aborted`로 보존되고 zip이 만들어집니다.
- 키트가 스스로 멈추는 경우: 배터리로 전환, 배터리 30% 미만, 배경 CPU가 1분 넘게 높음, 온도 95 °C 이상이 2분간 안 내려감, 실행 1회 시간 초과, 작업별 시간 상한 초과, 여유 메모리 2 GiB 미만.
- 다시 실행하면 **새 폴더**가 생깁니다. 이전 시도도 지우지 말고 함께 보내 주세요. 다시 시작하려면 `STOP` 파일을 지웁니다.

## 8. 보내 줄 파일

`results` 폴더의 다음 파일을 Mac으로 옮깁니다(USB, 클라우드 등).

| 파일 | 필수 |
|---|---|
| `simbly-v3-wk-result-win-*.zip` + 같은 이름의 `.sha256` | 필수 |
| 중단된 시도의 zip (`win-*`) | 있으면 모두 |
| `simbly-v3-wk-result-smoke-*.zip` | 문제가 있었을 때 |

함께 알려 줄 것: Samsung Settings 성능 모드, 측정 중 노트북을 썼는지, 화면의 경고 문구.

## 9. 문제 해결

| 증상 | 조치 |
|---|---|
| `스크립트를 실행할 수 없으므로…` | `.ps1` 대신 `.\run-workloads.cmd`를 씁니다 |
| SmartScreen / “PC 보호” | 서명되지 않은 스크립트입니다. 내용을 확인한 경우에만 “추가 정보 → 실행”. 보안 기능은 끄지 않습니다 |
| `Node.js was not found` | 3단계 실행 |
| `Running on battery` | AC 연결 후 다시 실행 |
| `The power source could not be read` | AC 연결을 직접 확인한 뒤 `.\run-workloads.cmd -ConfirmAcPower` |
| `system CPU … before …` / `background CPU load stayed above…` | 다른 프로그램을 닫고 다시 실행 |
| `Kit files differ from KIT_MANIFEST.json` | zip을 새로 압축 해제 (파일 수정 금지) |

## 10. 결과의 의미

- 결과는 이 노트북 한 대, 이 작업들에 대한 것입니다. 다른 프로그램·게임·GPU 성능을 뜻하지 않습니다.
- Mac의 “효율 코어 제한(ecore-clamp)” 조건은 Windows에 같은 기능이 없어 비교하지 않습니다.
- 측정 방법이 Mac과 같은지(입력 파일 해시, 프로그램 버전, 설정)는 Mac에서 따로 확인해 작업별로 “비교 가능 / 주의하며 비교 가능 / 비교 불가”로 판정합니다.
