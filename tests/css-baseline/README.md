# CSS 재작성 고정 정답

원본: `49fa6b3d7b206ffff523e7ff61ea848265d6a5fc`. `manifest.json`은 원본 Chromium에서 수집한 978개 상태(기존 780, 추가 198)의 SHA-256 이미지·계산 스타일 목록과 캡처 조건이다. Git에는 PNG와 압축 계산 스타일 원본을 넣지 않는다. 로컬 원본은 `.runtime/css-baseline/objects/`, CI에서는 별도 산출물에 보관한다. 모든 상태의 해시 목록은 `test:service`에서 고정한다.

- 로컬 원본 전체 검증: `node tools/css-baseline.mjs .runtime/css-baseline`
- 고정 커밋 재생성(단일 구간): `node tools/css-baseline-regenerate.mjs --viewport 390-dark --kind rare`
- 전체 재생성: `node tools/css-baseline-regenerate.mjs --all`
- 새 디렉터리로 출력하기: `--output .runtime/새-폴더` (기존 기준 덮어쓰기 금지)

재생성 도구는 원본 커밋의 detached worktree를 만들고 캡처 도구만 복사한다. 제품 소스는 변경하지 않는다. 결과의 해시 일치·불일치를 별도로 보고하며, 환경 차이가 있으면 자동 합격시키지 않는다. `scrollbarGutter`는 macOS 브라우저의 0/15px 예약 폭이다. 다른 환경/폰트/스크롤바 배치는 래스터 허용 오차가 아니다. 원본 해시를 변경하지 않는다.

기존 감사 원시 결과 및 첫 화면 CSS 응답 자료는 로컬 원본 폴더에 보존한다. 첫 화면 CSS 기준 10개·273,259바이트와 감사 집계는 해시 목록의 메타데이터에도 기록돼 있다.

재생성할 때 원본의 상태별 스크롤바 모드를 브라우저 실행 옵션으로 요청하고 실제 예약 폭을 검사한다. 서로 다른 모드로 수집된 구간은 모드별로 재생한 뒤 대응하는 상태만 합친다. 연구 모듈 오류에 표시되는 포트도 원본 스크린샷에서 확인한 값을 사용한다. 사용자 macOS 전역 설정은 바꾸지 않는다.

후보 캡처는 동일 크기·테마에서 `node tools/css-audit.mjs .runtime/candidate-audit.json --candidate-dir .runtime/candidate --viewport 390-dark --rare-only --server-port 60643 --gutter 15`처럼 별도로 실행한다. `node tools/css-baseline-compare.mjs .runtime/css-baseline .runtime/candidate .runtime/compare.json [동일원본재생폴더]`로 픽셀·시각 스타일·그 외 보고 항목을 구분한다. 다른 스크롤바 폭이나 확인되지 않은 래스터 차이는 불합격이다.

고정 원본의 과거 계산값 목록은 그대로 유지한다. 보이는 요소의 판정을 일치시키기 위해, 원본을 재생할 때 `checkVisibility()` 결과를 별도 로컬 `visibility.json`에 저장한다. 원본 상태·요소 목록이 일치할 때만 이 판정 자료를 사용한다. 후보와의 픽셀 비교 및 원래 계산값 비교는 그대로 수행하며, 가시성 근거가 없으면 합격시키지 않는다. 추가 동일 원본 재실행 폴더를 비교 명령 뒤에 지정하면 래스터 차이의 실제 근거를 추가 확인할 수 있다.

특정 상태만 다시 검증할 때 `--capture-only rare-gpu-choice-keyboard`를 사용하면 전체 상태 순서와 동작을 유지하면서 해당 상태의 객체만 저장한다. 모션 허용 화면에서 실제 브라우저의 보간 시점이 달라지는 경우, 먼저 고정 원본에서 `--capture-only rare-motion-dialog --motion-reference .runtime/css-baseline`으로 원래 저장된 계산값의 위상을 보정하여 `motion-phase.json`을 로컬에 생성한다. 후보는 `--motion-phase <원본의 위상 파일>`로 원본과 동일한 애니메이션 정의 및 재생 시간만 적용한다. 후보의 보간값을 기준에 맞춰 검색하지 않는다. 픽셀 및 시각 스타일의 기존 통과 조건은 그대로 유지한다.
