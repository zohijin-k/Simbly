# CSS 재작성 고정 정답

원본은 `49fa6b3d7b206ffff523e7ff61ea848265d6a5fc`다. `manifest.json`에는 실제 Chromium에서 수집한 978개 상태(기존 780, 추가 198)의 PNG·계산 스타일 해시와 단일 캡처 환경만 기록한다. PNG 및 압축 계산 스타일 원본은 Git에 추적하지 않고 `.runtime/css-baseline/` 또는 별도 백업으로 보관한다.

## 고정 환경과 재생성

- 스크롤바 예약 폭은 모든 상태에서 15px, `deviceScaleFactor`와 `visualViewport.scale`은 각각 1이다. OS·커널·아키텍처·Chromium·Playwright 버전 및 애니메이션 정책을 `captureEnvironment`에 저장한다. 사용자 macOS 전역 설정은 바꾸지 않는다.
- 실제 브라우저의 유한 애니메이션은 종료 시점, 무한 애니메이션은 0 시점에서 PNG와 계산 스타일을 수집한다. 모션 허용/줄이기 미디어 설정 자체와 제품 CSS는 바꾸지 않는다. 실제 화면 상태와 스크롤바·배율을 매번 확인한다.
- 원본 전체 무결성 검사: `node tools/css-baseline.mjs .runtime/css-baseline`
- 고정 원본 전체 독립 재생성: `node tools/css-baseline-regenerate.mjs --all --jobs 3 --output .runtime/새-비교폴더`
- 구간 재생성: `node tools/css-baseline-regenerate.mjs --viewport 390-dark --kind rare`
- 새 15px 단일 기준을 처음 확립할 때만 `--all --unify-15`를 사용한다. 일반 재생성은 확정된 기준의 환경을 그대로 요구한다.

도구는 고정 원본 커밋의 detached worktree에서 독립 캡처한다. 각 PNG, 압축 스타일 및 원래 계산값 해시를 독립적으로 대조한다. 해시 불일치를 숨기거나 원본을 자동 덮어쓰지 않는다. 재생성 구간이 실패했다면 `--resume --output ...`으로 완료된 동일 구간을 보존하면서 실패 구간만 재시도할 수 있다. 전체 새 재생성에는 새로운 출력 폴더를 사용한다.

## 후보 비교

`node tools/css-audit.mjs .runtime/candidate-audit.json --candidate-dir .runtime/candidate --viewport 390-dark --rare-only --server-port 60643 --gutter 15 --capture-environment tests/css-baseline/manifest.json`처럼 후보를 별도 캡처한다.

`node tools/css-baseline-compare.mjs .runtime/css-baseline .runtime/candidate .runtime/compare.json <동일원본재생폴더>`로 비교한다. 환경 목록이 다르거나 실제 브라우저 예약 폭·배율이 기준과 다르면 픽셀이나 스타일 객체 비교를 시작하지 않고 실패한다. 보이는 요소는 고정 캡처의 `visibility.json`과 기준 목록에 저장한 해당 파일의 SHA-256을 검증해 판정한다. 그 밖의 계산 스타일 차이는 보고한다. 픽셀 차이는 0이 원칙이고, 같은 원본 재실행의 실제 근거가 확인된 최대 채널값 2 이하만 예외다. 추가 동일 원본 재생 폴더도 비교 명령 뒤에 지정할 수 있다.

특정 상태만 재검증하는 `--capture-only`는 전체 상태 조작 순서를 유지하고 해당 상태의 객체만 저장한다. 고정 기준을 덮어쓰지 않는다. 이전 혼합 스크롤바 기준은 폐기했으며, 새 15px 기준만 회귀 판정에 사용한다.
