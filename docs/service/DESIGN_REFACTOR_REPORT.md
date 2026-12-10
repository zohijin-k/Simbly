# Simbly Demo 1 UI UX 개편과 검수 결과

2026-11-30 KST

Demo 1의 첫 화면을 그래픽 체험 하나로 시작하는 소비자용 흐름으로 재구성했다. 네 종류를 동시에 노출하던 화면 대신 직접 조작하는 대표 체험과 전환 탭을 두고, MacBook 가이드를 주요 구매 흐름으로 확장했다. Studio는 시뮬레이션을 중심에 배치하고 Compare는 결과와 선택을 먼저 보여준다. Service Phase 2 신규 기능 개발은 보류한다.

## 구현과 실행

[로컬 서비스](http://127.0.0.1:4317/v3/web/) · [변경 전후 비교 갤러리](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/design/index.html) · [디자인 시스템](DESIGN_SYSTEM_DEMO_1.md)

저장소 루트에서 `node v3/server.mjs`로 실행한다. 갤러리는 로컬 HTML 파일로 열어 화면·테마·해상도·Starter 첫 화면과 전체 페이지를 선택할 수 있다. 새 패키지 설치나 외부 이미지·폰트 의존성은 추가하지 않았다.

| 화면 | 실제 구현한 구성 |
| --- | --- |
| Starter | 간결한 헤더, 한국어 헤드라인, 그래픽 대표 체험, 네 가지 전환 탭, 독립된 MacBook 섹션, 간결한 푸터 |
| Explore | 경험 중심 용어를 먼저 읽고, 사양 용어·의미·한계·작동 예시를 순서대로 확인 |
| CPU Studio | 비교 조건과 실행 제어를 묶고, 이미지 완성 과정을 큰 조건별 영역에 배치 |
| GPU Studio | 프리셋과 조작 장면을 먼저 제시하고, 보기 방식·상세 조건·진단을 이후에 제공 |
| Memory Studio | 용량별 수용 상태를 큰 막대로 표시하고 프로그램·작업 데이터 편집을 분리 |
| Storage Studio | 담는 공간과 옮기는 속도를 구분하고, 복사 상태·거부·결과의 위계를 정리 |
| Compare | 엔진 결과표와 충분한 조건 선택을 먼저 배치, 필요할 때 같은 조건으로 재체험 |
| MacBook Guide | 칩·메모리·저장 공간의 넉넉한 옵션 선택 영역, 관련 체험 연결, 공식 사양 펼침 |
| My Specs | Demo 1 개인 선택 기준을 먼저 표시하고 기존 연구 성능 목표와 문서 기능 유지 |

로고는 홈으로 연결된다. 전역 메뉴는 Explore와 My Specs, 데스크톱 시작 버튼으로 정리했다. Studio·Compare는 체험 안에서 이어지고 연구 화면은 각 화면의 링크와 푸터의 연구 자료 영역으로 접근한다. 모든 기존 해시 URL은 유지했다.

## 전후 화면

| 화면 | 변경 전 | 변경 후 |
| --- | --- | --- |
| Starter 첫 화면 1440 | 라이트: `before/starter-light-1440-viewport.png` | 라이트: `after/starter-light-1440-viewport.png` |
| Starter 전체 1440 | 라이트: `before/starter-light-1440.png` | 라이트: `after/starter-light-1440.png` |
| Starter 전체 390 | 모바일: `before/starter-light-390.png` | 모바일: `after/starter-light-390.png` |
| GPU Studio 1440 | 다크: `before/gpu-dark-1440.png` | 다크: `after/gpu-dark-1440.png` |
| Compare 390 | 모바일: `before/compare-light-390.png` | 모바일: `after/compare-light-390.png` |
| MacBook Guide 1440 | 라이트: `before/mac-light-1440.png` | 라이트: `after/mac-light-1440.png` |

전체 화면별 자료는 갤러리에 있다. **보관 안내(2026-12-10):** 위 PNG 파일은 main과 보관 브랜치 모두에 없어 파일명만 남겼다. 갤러리 HTML·소스·검수 기록은 [보관 브랜치의 비교 모음](https://github.com/zohijin-k/Simbly/tree/archive/pc-platform/v3/results/design)에서 확인할 수 있다. `sheets/`에는 해상도·테마별 첫 화면 개요도 함께 제공한다. 원본 PNG는 전체 페이지 캡처이며, 개요 이미지는 첫 화면의 배치와 밀도를 비교하기 위한 자료다.

## 발견한 문제와 수정

| 문제 | 반영한 수정 |
| --- | --- |
| 네 시뮬레이션의 동일한 중요도 | 한 종류만 마운트. 기본 GPU, 나머지는 사용자 경험 중심의 탭으로 전환 |
| 수치·용어·작은 글자 중심의 첫 화면 | 한국어 가치 설명, 큰 체험 화면, 드래그 안내, 한눈에 보이는 주요 행동 |
| 주황·파랑·초록·노랑 강조 혼재 | 단일 브랜드 청색, 중립 배경, 필요한 오류·초과·근거에만 의미 있는 색 |
| 작은 MacBook 배너 | 별도 제목·설명·주요 버튼·자체 노트북 일러스트를 갖춘 섹션 |
| Studio 설명과 제어가 체험을 아래로 밀음 | 실행 제어 묶음, 짧은 설명, 연구 링크 후순위 배치, 모바일 체험 메뉴 간소화 |
| Compare에서 긴 재생 영역 뒤에 결과표 노출 | 결과표·충분 선택을 먼저 배치하고 재체험은 펼침 영역으로 보존 |
| 모바일 표에서 열 제목 소실 | 열 제목을 유지하고 표 영역 내부 스크롤, 시각적·접근성 안내 추가 |
| GPU 진단 문구가 장면 아래에 계속 노출 | 상세 표시 간격·입력 진단을 펼침 영역으로 이동. 화면 한계와 부하 경고는 유지 |
| 제목 단계 경고 2건 | 서비스 CPU 레인 제목을 h2로 구성. 연구 화면의 기본 h3 동작 유지 |
| 장면 조작과 탭의 방향키 충돌 가능성 | 장면에 포커스가 있을 때만 이동 입력. 탭·라디오는 방향키 선택 지원 |
| 자동 움직임 제어와 모션 줄이기 | 멈춤·재생 버튼, 모션 줄이기에서 그려진 정지 장면, 키보드·터치로 시작 |
| 정지 장면에서 테마 전환 시 기존 팔레트 잔류 | 마지막 장면 상태를 보관하고 정지 중 테마·크기 변경에도 다시 그리기 |
| 모바일에서 탭 전환 후 새 체험이 위에 가려짐 | 포인터·터치 선택 후 새 체험 영역으로 이동하고 포커스 전달. 키보드 방향키 탐색은 탭에 유지 |
| 태블릿 Compare 체험 메뉴 폭이 0으로 축소됨 | 메뉴에 한 행 전체 너비를 확보하고, 연구 링크는 다음 행에 배치 |
| 모바일 GPU 프리셋이 좁은 열로 밀림 | 조작 그룹이 한 행 전체를 쓰도록 최소 너비 확보 |
| 모바일 GPU 표의 조건 이름이 단어마다 줄바꿈됨 | 조건 열 최소 너비와 GPU 표 너비를 확보해 표 내부 스크롤로 제공 |
| 용량 이름에 기존 연구용 초록 상태색이 상속됨 | 정상 용량 행은 중립 글자색으로 명시 |
| My Specs 안에 같은 화면으로 가는 버튼 반복 | 해당 화면에서 자기 자신으로 가는 버튼만 생략하고 내보내기·삭제 유지 |
| 긴 공식 사양과 버전 정보의 반복 | 공식 출처·상세 사양·연구 자료를 펼침 영역에 보존 |

디자인 시스템은 [별도 명세](DESIGN_SYSTEM_DEMO_1.md)에 색상·글자 크기·여백·버튼·탭·시뮬레이션·오류·라이트와 다크·반응형 규칙을 정리했다. 구현 토큰의 단일 원본은 `v3/web/styles.css`다.

## 기능 보존과 회귀

| 검사 | 결과와 기록 |
| --- | --- |
| 전체 엔진·스키마·근거·보존 단위 검사 | 169개 통과, [로그](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/design/unit-tests.log) |
| Demo 1 전체 기능 E2E | 15개 통과, [결과](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/service-e2e-results.json) |
| 기존 연구 화면 E2E | 25개 통과, [결과](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/e2e-results.json) |
| 홈·키보드·터치·모션·테마·비교 갤러리 | 11개 통과, [결과](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/design/interactions.json) |
| Evidence Registry 재생성 일치 | `node v3/tools/build-evidence.mjs --check` 통과 |
| 보존 대상 해시 | 엔진·데이터·검증·기존 DES 파일 76개, 변경 전과 동일 |

Demo 1 E2E는 여전히 CPU 완료 시간, GPU 조건 독립성·동기 입력, Memory 수요·수용 판정, Storage 단위·가득 참·복사 거부·용량과 속도의 독립성, Compare 수치와 Node 엔진 재계산의 일치를 검사한다. 새 홈의 단일 체험·탭 전환과 재체험 펼침에 맞춰 이동 방식만 갱신했다. 접근성 통과 기준은 기존 critical·serious 위반 차단에서 모든 axe 위반 차단으로 강화했다.

기존 연구 회귀의 브라우저 worker·로컬 tsc 실행 검사는 기존 기능을 확인하는 테스트로 실행했다. 그 출력을 새 성능 근거나 제품 예측에 사용하지 않았으며 등록 실측·측정 큐·판정·모델 연구는 실행하거나 변경하지 않았다. 사양팩, 공식 제품 옵션 데이터, 측정 원본, 지원 범위와 구매 추천 차단 조건은 그대로다.

작업 폴더에는 Git 메타데이터가 없어, 변경 전 웹 소스는 [before-source](https://github.com/zohijin-k/Simbly/tree/archive/pc-platform/v3/results/design/before-source)에 보관하고 보존 대상은 [해시 목록](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/design/before-manifest.json)으로 확인했다. 이전 E2E JSON도 `v3/results/design/before-service-e2e-results.json`과 `before-e2e-results.json`에 별도 보관했다.

## 반응형과 접근성 검수

실제 Chromium 159.0.8154.6에서 다음 크기의 전체 페이지와 Starter의 첫 화면을 캡처했다. Headless Chromium의 실제 렌더링을 사용했다.

| 해상도 | 라이트 | 다크 |
| --- | --- | --- |
| 1920×1080 | 전체 화면 캡처와 배치 점검 | 전체 화면 캡처와 배치 점검 |
| 1440×900 | 전체 화면 캡처·axe | 전체 화면 캡처·axe |
| 1280×800 | 전체 화면 캡처와 배치 점검 | 전체 화면 캡처와 배치 점검 |
| 768×1024 | 태블릿 전체 화면 캡처와 배치 점검 | 태블릿 전체 화면 캡처와 배치 점검 |
| 390×844 | 모바일 전체 화면 캡처·axe·터치 검사 | 모바일 전체 화면 캡처·axe |

최종 결과: 120개 화면 검사에서 페이지 가로 넘침·버튼 글자 잘림·메뉴 또는 조작부 축소 0건, 모든 화면에 h1 하나, axe 48회 검사에서 위반 0건이다. 기존 heading-order 2건도 해소됐다.

변경 전 9개 화면의 전체 페이지 캡처는 90개다. 최종 변경 후에는 기본 9개 화면에 Compare GPU·Memory·Storage를 추가한 12개 화면을 각 크기와 테마에서 검사한다. Starter 첫 화면 캡처는 변경 전후 각각 10개다. 가로 넘침, 버튼 글자 잘림, h1 개수, 시뮬레이션 영역의 위치·크기를 [최종 검사 JSON](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/design/after/review.json)에 기록한다.

본 검수는 화면의 배치·가독성·조작·자동 접근성 검사다. 실제 입문자의 과제 완료율·이해도 향상을 입증한 사용자 실험은 아니다. 실제 스크린리더 사용성, 다른 브라우저, 120Hz 물리 디스플레이는 이번 검수 범위에 포함하지 않았다.

## 재검사 명령

```sh
node --test v3/tests/
node v3/tests/e2e/service.e2e.mjs
node v3/tests/e2e/starter.e2e.mjs
node v3/tests/e2e/design-interactions.mjs
node v3/tests/e2e/design-review.mjs after
node v3/tools/build-design-gallery.mjs
node v3/tools/build-evidence.mjs --check
```

브라우저 테스트는 표시 간격에 영향을 주지 않도록 차례대로 실행한다. `design-review.mjs before`는 기존 기준선이 있으면 덮어쓰기를 거부한다. 추가 실측과 신규 기능은 [서비스 로드맵](SERVICE_ROADMAP.md)에 보류 상태로 남겼다.
