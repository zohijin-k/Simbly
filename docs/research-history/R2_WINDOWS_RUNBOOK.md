# Galaxy Book3(R2) 측정 실행 안내 — Windows Workload Kit 0.2.0

2026-11-30 KST · 실제 측정은 사용자가 Galaxy Book3에서 직접 실행한다. Mac에서는 키트와 Blender 배포본의 준비·검증만 했다. **Windows 측정값은 아직 없다.**

## 1. 파일과 해시 (Mac에서 확인 완료)

| 파일 | Mac 위치 | 크기 | SHA256 |
|---|---|---|---|
| 키트 | `v3/workload-kit/dist/simbly-v3-workload-kit-0.2.0.zip` | 5,175,727 bytes | `2fbb5686e5568c5f86833ad06bd275fd970d6d7f072b80a7cc3e4b482a6755ee` |
| 키트 해시 파일 | `v3/workload-kit/dist/simbly-v3-workload-kit-0.2.0.zip.sha256` | — | 위 값 |
| Blender 4.5.17 Windows 포터블 | `.runtime/downloads/blender-4.5.17/blender-4.5.17-windows-x64.zip` | 398,351,060 bytes | `282b9bfc14065d6341c0d70d83992f80bde09d99e0099bff260c94bbec93803d` |
| Blender 공식 체크섬 | `.runtime/downloads/blender-4.5.17/blender-4.5.17.sha256` | — | download.blender.org 원본 |

- **Blender:** 공식 체크섬과 일치함을 Mac에서 확인했다.
  - `blender.exe`의 SHA256 `069aa91b6ecd38a3ff3c817ffb342f75dace53c757634c659e05b0349469c2d1`이 BLD-1 등록에 고정되어 있다.
  - 이 zip을 USB 등으로 그대로 옮기면 Windows에서 다시 받을 필요가 없다.
- **경로 기준:** Mac 위치는 저장소 루트(`~/Desktop/Simbly`) 기준이다.

키트에 들어 있는 등록 프로토콜:
- `protocol\WK-1.protocol.json`: SHA256 `2f4c3ebcf2ebde2272a5ebd3d60fe0329e6f50beb6d343eb11d8a289bce940c3`, 2026-11-30 12:05:37 KST 등록.
- `protocol\WK-1.REGISTRATION.json`.

## 2. 위치와 준비

1. **압축 해제 위치:** `C:\SimblyKit\` (OneDrive·바탕 화면 밖)
   - 결과 경로: `C:\SimblyKit\simbly-v3-workload-kit-0.2.0\`
   - 압축 해제 전에 해시를 확인한다(PowerShell, 관리자 아님):
     ```powershell
     Get-FileHash -Algorithm SHA256 C:\SimblyKit\simbly-v3-workload-kit-0.2.0.zip
     # 2FBB5686E5568C5F86833AD06BD275FD970D6D7F072B80A7CC3E4B482A6755EE 이어야 함
     cd C:\SimblyKit\simbly-v3-workload-kit-0.2.0
     ```
2. **Node.js(설치 아님, 키트 폴더 안 포터블):**
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download
   ```
   - nodejs.org의 `node-v26.13.1-win-x64.zip`을 `runtime\`에 받는다.
   - 공식 SHA256 `e2edda75…74f1f7`과 비교하고, 일치할 때만 압축을 푼다.
   - 인터넷을 쓰지 않으려면 같은 zip을 직접 `runtime\`에 넣고 `-Download` 없이 실행한다.
   - `Runtime ready: v26.13.1`이 나오면 된다.
3. **Blender 포터블 배치:**
   - `blender-4.5.17-windows-x64.zip`을 키트 폴더의 `blender-portable\`에 푼다.
   - 결과는 `C:\SimblyKit\simbly-v3-workload-kit-0.2.0\blender-portable\blender-4.5.17-windows-x64\blender.exe`이다(키트가 자동으로 찾음).
   - 해시 확인:
     ```powershell
     Get-FileHash -Algorithm SHA256 .\blender-portable\blender-4.5.17-windows-x64\blender.exe
     # 069AA91B6ECD38A3FF3C817FFB342F75DACE53C757634C659E05B0349469C2D1
     ```
   - 다른 버전은 키트가 `version-mismatch`로 건너뛴다.
   - .msi 설치판은 쓰지 않는다(관리자 권한·시스템 변경).
4. **환경 점검(읽기만 함):** `.\check-environment.cmd`

## 3. 실행 명령

| 단계 | 명령 | 시간 | 증거 여부 |
|---|---|---|---|
| Smoke(키트 + Blender 설정 확인) | `.\run-workloads.cmd -Smoke -Blender` | 약 2–4분(Blender 640×360 1회 포함) | **아님**(자체 점검) |
| 본 측정 WK-1 + Blender | `.\run-workloads.cmd -Blender` | 아래 표 | 등록된 측정 |

- **한 번에 실행 권장:** TS 빌드, 타일 렌더, Blender를 같은 세션에서 측정한다. WK-1은 등록 후 처음 나온 적합(conforming) 결과만 판정하므로, 따로 나눠 돌리면 판정 대상이 어긋날 수 있다.
- **Smoke 확인:** 마지막에 `result validator: PASS`가 나오고, Blender 단계가 `complete`이면 본 측정으로 넘어간다.
- **본 측정 시간(추정):**

  | 단계 | 시간 |
  |---|---|
  | TS 빌드 + 타일 렌더 | 약 10–15분 |
  | 작업 사이 휴식 | 1분 |
  | Blender(4 프리셋 × 동시 작업 0/4 × 5회 = 40회 + 워밍업 1회) | 약 25–80분 |

  - Blender 시간은 R1 호환성 점검의 1회 시간(20–69초, 부하 있는 상태)을 근거로 한 추정이다.
  - 등록된 상한은 Blender 작업 전체 90분(5,400초)이다. 넘으면 그 작업만 `aborted`로 기록된다. 이것도 결과로 보존한다.
- **측정 중 조건:**
  - AC 전원을 연결한다.
  - 다른 프로그램을 종료하고 노트북을 쓰지 않는다.
  - Samsung Settings 성능 모드는 바꾸지 말고 현재 값을 메모해 둔다.
- **멈추기:** Ctrl+C, 또는 키트 폴더에 `STOP` 파일을 만든다. 부분 결과는 `aborted`로 남는다.

## 4. 디스크 공간

| 항목 | 크기 |
|---|---|
| 키트 zip + 압축 해제 | 5.2 MB + 28 MB |
| Node.js 포터블(zip + 압축 해제) | 공식 목록 크기 기준. Mac에서 측정하지 않음 |
| Blender zip | 398 MB |
| Blender 압축 해제 | 923 MB(6,281개 파일, Mac에서 zip 목록으로 확인) |
| 결과 | 수 MB(Blender PNG 4장 포함) |
| 측정 중 임시 폴더 | Blender 실행마다 수 MB, 실행 후 삭제 |

**권장 여유 공간: 2 GB 이상**(Blender zip을 압축 해제 후 지우면 약 1.5 GB).

## 5. Mac으로 돌려줄 파일

`results\` 폴더에서 다음을 보낸다.

| 파일 | 필수 |
|---|---|
| `simbly-v3-wk-result-win-*.zip` + 같은 이름의 `.sha256` | **필수**(본 측정) |
| 중단·재시도한 모든 `win-*` 결과 zip + `.sha256` | 있으면 모두(지우지 않음) |
| `simbly-v3-wk-result-smoke-*.zip` + `.sha256` | 문제가 있었을 때 |

함께 알려 줄 것:
- Samsung Settings 성능 모드.
- 측정 중 노트북을 썼는지.
- 화면에 나온 경고 문구.

## 6. Mac에서 받은 뒤 (운영자)

```sh
node v3/workload-kit/tools/import-result.mjs <zip>            # 검증만 (기본)
node v3/workload-kit/tools/import-result.mjs <zip> --import   # 원본 → v3/data/raw/r2/, 검증된 사본 → v3/data/measurements/r2-wk1/
node v3/workload-kit/tools/evaluate-comparability.mjs v3/data/measurements/r2-wk1/<label>
```

R2 Blender 값은 다음을 모두 만족할 때만 증거로 받는다.
- CPU에서 실행했다.
- 버전이 4.5.17이다.
- 결과가 BLD-1 등록(2026-11-30 12:31:10 KST)보다 나중에 만들어졌다.
- `blender.exe` SHA가 등록된 값과 같다.

R1과 같은 작업으로 비교하려면, 프리셋마다 이미지 비교 기준(PSNR ≥ 40 dB이고 평균 절대 차이 ≤ 1.0)도 통과해야 한다(BLD-1 B5 / WK-1 W6).

두 노트북의 결과는 그 두 대에 대한 것이며 PC 시장 전체로 일반화하지 않는다.
