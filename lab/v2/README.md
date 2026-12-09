# Simbly 2.0 Feasibility Lab

실현 가능성 검증용 실험실 코드다. **제품 코드가 아니며** rc 소스 fingerprint 범위(`apps packages scripts tests …`) 밖에 둔다.
Feasibility Gate가 통과되기 전에는 `apps/`·`packages/`로 옮기지 않는다. 판정: [`results/feasibility-gate.json`](results/feasibility-gate.json),
보고: [docs/v2/FEASIBILITY_REPORT.md](../../docs/v2/FEASIBILITY_REPORT.md).

| 경로 | 내용 |
|---|---|
| `sim/engine.mjs` | 결정론적 fluid DES 엔진 (브라우저·Node 공용, 의존성 없음) |
| `sim/profiles.mjs` | **생성 파일.** 실측 보정 M2 프로필 + 가상 프로필 A–D |
| `measure/kernels.mjs`, `worker.mjs`, `harness-lib.mjs`, `harness.mjs` | 측정 하네스 (worker_threads, 공유 메모리 go 신호) |
| `measure/protocol-v1.json`, `protocol-v2.json` | 사전 등록 프로토콜 (훈련/보류 분할, 합격 기준) |
| `measure/pilot.mjs` | 단위 크기 결정용 파일럿. 결과는 증거로 쓰지 않음 |
| `analysis/validate.mjs` | 훈련 시나리오로 보정 → 보류 시나리오 예측 → 합격 기준 판정 |
| `analysis/cross-hardware.mjs` | 기존 Blender CPU 프로파일 leave-one-out 전이 분석 |
| `analysis/export-profiles.mjs` | validation 결과 → `sim/profiles.mjs` |
| `results/` | 측정 원본, 검증 결과, 교차 하드웨어 결과, 게이트 판정, 화면 캡처 |
| `tests/engine.test.mjs` | 엔진 단위 테스트 |
| `tests/wireframe-smoke.mjs` | 실제 Chromium으로 와이어프레임 흐름 검증 |
| `xplat/` | 교차 플랫폼(Windows/Intel) 검증: 측정 키트, 사전 등록 프로토콜, 가져오기·평가. [xplat/README](xplat/README.md) |

```sh
node --test lab/v2/tests/                     # 엔진 단위 테스트
node lab/v2/tests/wireframe-smoke.mjs         # 브라우저 스모크 (Playwright chromium 필요)
node lab/v2/measure/harness.mjs run lab/v2/measure/protocol-v2.json /tmp/m.json   # 약 5분, CPU 전체 사용
node lab/v2/analysis/validate.mjs lab/v2/measure/protocol-v2.json /tmp/v.json /tmp/m.json
```

측정 중에는 다른 무거운 작업을 하지 않는다. 결과는 측정한 기기에만 해당한다.
