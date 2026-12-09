# Simbly Design System — Phase 2

원칙: 작업 흐름·사양·검사 근거를 먼저 보여준다. 사진·그래프가 없어도 부품 설계 도구로 사용 가능해야 한다. 제품 화면은 `apps/web/app/style.css`, 공통 primitive는 `components/ui.tsx`, 도메인 표시는 `model.ts`를 기준으로 한다.

## 토큰

| 영역 | Light / Dark 및 기준 |
| --- | --- |
| Surface | bg `#fbfbfa / #151b18`, surface `#fff / #1b231e`, soft `#f4f5f3 / #202a23` |
| Text | text `#202a25 / #edf2ed`, muted `#626e65 / #aab7ac` |
| Action | accent `#c04a25 / #e5815b`, accent-hover·accent-soft 별도. 강조는 주요 저장/선택 행동에 제한 |
| Border | border `#dce0dc / #354238`, strong `#b7beb8 / #66796a`, 기본 1px |
| Status | green Compatible, red Incompatible, amber Warning, blue-gray Unknown, 중립 NotApplicable/Incomplete. 기호·텍스트 병기 |
| Typography | 시스템 sans, 본문 16px, 주요 입력·부품명·가격·규칙 14px, 보조 사양 13px, 출처·버전 metadata 12px. 명령·식별자 monospace, 금액 tabular |
| Spacing | 4/8/12/16/24/32px. Desktop 3열: 174px / flexible / 310px. 큰 화면 196px / flexible / 340px |
| Radius | 기본 4px, dialog 6px. 완전 원형은 아바타와 상태 glyph에만 사용 |
| Elevation | 일반 표·행은 평면 border, dialog만 낮은 shadow와 backdrop |
| Focus | `2px solid --focus`, 3px offset. 관련 부품 행으로 이동 시 내부 outline |
| Motion | 배경·border 120ms, skeleton pulse. reduced-motion은 animation/transition 중지 |
| Visualization | 가짜 성능 그래프 없음. 실제 부품 수의 8분할 막대, 예산 사용 meter만 제공. 오류는 색과 설명을 함께 사용 |

라이트 우선이다. 다크는 같은 semantic token을 사용하며 별도 레이아웃을 만들지 않는다. 실제 색 대비 검사는 Phase 2 테스트 기록을 기준으로 읽고 전체 WCAG 인증을 주장하지 않는다.

## 공통 UI와 상호작용

- Button: primary/secondary/text/icon/danger. hover·active·disabled·focus. icon-only에는 접근성 이름과 필요한 title.
- Input/Select/Search: label 또는 aria-label, 정수 예산·범위 입력, 검색 250ms debounce. Select는 inset chevron. 네이티브 select의 dropdown/키보드 동작을 사용한다.
- Checkbox/Radio: 실제 비교 선택·테마 설정에 사용. label과 상태를 제공한다.
- Dialog/Drawer: `Modal`의 native dialog `showModal`, 제목 연결, Escape·focus trap·닫기·원래 trigger focus 복귀·배경 scroll 잠금. 좁은 화면의 Inspector도 같은 모달 패널을 사용한다.
- Tooltip: 보조 동작에 native title, 핵심 의미는 가시 텍스트/aria-label로 전달. Tooltip만으로 상태를 설명하지 않는다.
- Data table: caption과 scope, 금액 단위 표시, 비교는 넓은 표 내부에만 horizontal scroll.
- Tabs: category/전역 mode는 명시적인 navigation button과 aria-pressed/aria-current. 전체 페이지를 리로드하지 않고 Draft 유지.
- Status Indicator: ✓/×/!/?/—/○와 Compatible/Incompatible/Warning/Unknown/NotApplicable/Incomplete 텍스트. 각 규칙 설명은 details/summary.
- Skeleton/Empty/Error: 영역별 로딩 progressbar, 원인과 재시도, 실제 빈 검색·견적·이력 안내.
- Notification: 화면 하단 단일 polite live region. 오류만 alert. Skeleton이 완료 알림과 중복 live announcement를 만들지 않는다.
- Command Menu: ⌘/Ctrl K, 검색·Tab·Enter·Escape, 실제 화면 이동·새 구성·내보내기·설정 작업.

## 반응형

1180px 아래에서는 Inspector를 상시 좁히지 않고 별도 dialog로 연다. 900px 아래 Workspace navigation은 disclosure로 전환한다. 650px 아래 부품 행은 category/price와 product/actions의 2열로 재배치한다. filters는 2열, main은 단일 열이며 핵심 부품 선택/저장/Inspector는 유지한다. 손가락으로 사용하는 선택/교체·필터·확인 행동은 40px 이상으로 제공한다.

## 범위 표시

항상 Fixture 배지, 개발 환경, 계정/공유 미지원, 미검사 규칙, 실제 가격/성능 미제공을 표시한다. 권한 없는 제조사 사진이나 생성한 하드웨어 이미지는 사용하지 않는다. 카테고리 glyph는 단순 UI 기호이며 제품 외형을 재현하지 않는다.
