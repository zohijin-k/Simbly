# 제3자 자산 고지

이 저장소에 들어 있거나 이 저장소가 쓰는 제3자 자산과 그 이용 조건을, 확인된 사실만 정리한 문서입니다. 확인일은 2026-12-14입니다.

- 이 문서는 라이선스를 부여하지 않습니다. 이 저장소 자체의 코드·문서·데이터에는 **별도의 라이선스를 적용하지 않습니다**(`LICENSE` 파일 없음). 저장소는 공개되어 있어 열람할 수 있습니다.
- 아래 제3자 자산은 각자의 라이선스와 이용 조건을 따르며, 이 문서는 그 조건을 바꾸지 않습니다.

## 1. 저장소에 포함된 제3자 파일

| 경로 | 무엇 | 권리자 | 이용 조건 | 근거 |
| :--- | :--- | :--- | :--- | :--- |
| [`research/web/qa/vendor/axe.min.js`](research/web/qa/vendor/axe.min.js) | axe-core 4.14.1. 연구 화면의 접근성 검사에 씀 | Deque Systems, Inc. | Mozilla Public License 2.0. 파일 머리의 저작권 주석을 지워서는 안 됩니다. 파일 안에 묶인 하위 라이브러리의 고지는 같은 폴더의 `LICENSE-3RD-PARTY.txt`에 있습니다 | 파일 머리 주석, [`LICENSE`](research/web/qa/vendor/LICENSE)(MPL 2.0 전문), [`LICENSE-3RD-PARTY.txt`](research/web/qa/vendor/LICENSE-3RD-PARTY.txt) |
| [`web/assets/work-scenes/mountain-lake.jpg`](web/assets/work-scenes/mountain-lake.jpg) | CPU 체험의 풍경 사진. Mark Burnett, [Scenic View Of Mountains](https://www.pexels.com/photo/scenic-view-of-mountains-1095817/) | 사진가(Pexels에 게시) | [Pexels License](https://www.pexels.com/license/). Creative Commons 라이선스가 아닙니다. 아래 "Pexels License 요약" 참고 | [`credits.json`](web/assets/work-scenes/credits.json)(확인일 2026-12-07), README의 "사진 출처" |
| [`docs/screenshots/cpu.gif`](docs/screenshots/cpu.gif), [`docs/screenshots/mobile-cpu.jpg`](docs/screenshots/mobile-cpu.jpg) | 이 앱의 실행 화면. 화면 안에 위 풍경 사진이 들어 있음 | 사진 부분은 위 사진가 | 사진 부분은 Pexels License를 따릅니다 | 화면 내용 확인(2026-12-14). `cpu-cores.jpg`에는 사진이 없고, 나머지 스크린샷 8개는 하나씩 확인하지 않았습니다 |

### Pexels License 요약

2026-12-14에 [pexels.com/license](https://www.pexels.com/license/) 원문을 열람해 확인한 내용입니다. 페이지에 개정일 표시는 없습니다. 조건은 Pexels가 바꿀 수 있으므로 원문이 우선합니다.

- 허용: 무료로 사용할 수 있습니다. 출처 표시는 필수가 아닙니다. 사진을 수정할 수 있습니다.
- 금지: 수정하지 않은 사본을 포스터·인쇄물·실물 상품으로 판매하는 것, 다른 스톡 사진·배경화면 플랫폼에 재배포하거나 판매하는 것, 식별 가능한 사람을 나쁘게 또는 불쾌하게 묘사하는 것, 사진 속 사람이나 브랜드가 제품을 보증하는 것처럼 암시하는 것, 상표·디자인 마크·상호·서비스 마크의 일부로 쓰는 것.
- 이 저장소에서는 앱 안의 이미지 보정 예시로만 쓰며, 사진가나 Pexels가 이 앱을 보증한다는 뜻이 아닙니다(`credits.json`의 `usage`).

## 2. 설치해서 쓰지만 저장소에 넣지 않는 의존성

실행 의존성은 없습니다(브라우저 ES 모듈과 Node 내장 모듈만 씁니다). 아래 개발 의존성은 `npm ci`로 설치하며 저장소에 포함하지 않습니다.

| 패키지 | 버전 | 권리자 | 라이선스 | 근거 |
| :--- | :--- | :--- | :--- | :--- |
| `@playwright/test`, `playwright`, `playwright-core` | 1.65.2 | Microsoft | Apache-2.0 | `package-lock.json`, 각 패키지의 `package.json` |
| `typescript` | 5.9.3 | Microsoft | Apache-2.0 | 같음 |

연구 측정에 쓰는 외부 도구(Blender 등)는 `research/.external-tools/`에 받아 쓰고 git이 추적하지 않습니다(`.gitignore`). 저장소에 포함하거나 배포하지 않습니다.

연구 측정 키트를 만드는 [`research/workload-kit/build-kit.mjs`](research/workload-kit/build-kit.mjs)는 `typescript`(Apache-2.0), `@types/node`(MIT), `undici-types`(MIT)를 고치지 않고 복사해 키트에 묶고, 각 라이선스 파일과 `THIRD_PARTY_NOTICES.txt`를 키트 안에 함께 넣습니다. 만든 키트(`research/workload-kit/dist/`)는 저장소에 들어 있지 않습니다.

## 3. 제3자 사실 정보와 상표

[`data/service/macbook-catalog.json`](data/service/macbook-catalog.json), [`macbook-options.json`](data/service/macbook-options.json), [`app-requirements.json`](data/service/app-requirements.json)은 제조사·개발사가 공개한 페이지의 사양 수치를 출처 주소(`source.url`)·확인일(`checkedAt`)과 함께 옮긴 것입니다. 원문 문장은 옮기지 않았습니다. 제품명과 상표는 각 권리자의 것이며, 사양을 설명하는 목적으로만 씁니다.

## 4. 제3자 자산이 아닌 것 (참고)

| 항목 | 사실 |
| :--- | :--- |
| 글꼴 | 글꼴 파일을 포함하지 않습니다. CSS는 사용자 기기에 설치된 시스템 글꼴 이름만 지정합니다([`web/css/base.css`](web/css/base.css)). |
| 인라인 SVG 아이콘(`web/favicon.svg`, `web/index.html`, `web/views/gpu-layout.js`, `web/views/task-nav.js`) | 저장소 작성자가 AI 도구로 생성했다고 확인했습니다(2026-12-14). 외부 아이콘 세트에서 가져온 것이 아닙니다. |
| `research/workloads/blender-scene/scene.py`, `research/workloads/dev-tsc/fixture/` | 각 `manifest.json`에 이 저장소에서 자체 작성한 코드로 기재되어 있습니다. |
| 이 저장소의 코드 | 작성자가 AI 코딩 도구를 활용해 기획·구현했습니다(README). |
