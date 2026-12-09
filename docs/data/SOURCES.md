# SOURCES — Phase 0 출처와 조사 기록

확인일: **2026-11-25 KST**. 공식 문서·공식 제품 페이지를 우선했다. 아래 링크는 데이터 이용권을 제공하지 않는다. 내부 검색 결과 ID는 사용하지 않는다. 검색 스니펫에만 있는 내용은 별도 표시한다.

| ID | 공식 출처 | 확인 범위 / 사용 문서 |
| --- | --- | --- |
| SRC-01 | [BuildCores](https://www.buildcores.com/) | 공개 기능 소개, 경쟁 분석 / PRODUCT_BRIEF |
| SRC-02 | [Newegg PC Builder](https://www.newegg.com/tools/custom-pc-builder) | 구성 카테고리·호환성 주의 안내 / PRODUCT_BRIEF |
| SRC-03 | [PCPartPicker](https://pcpartpicker.com/), [Guide](https://pcpartpicker.com/guide/) | 직접 open 403. 현재 세부 기능 확인 못함 |
| SRC-04 | [AMD Ryzen 5 7600](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html) | 공식 사양 정보의 존재 확인, dataset 추출 안 함 |
| SRC-05 | [AMD Copyright/Terms](https://www.amd.com/en/legal/copyright.html) | Terms for Use of this Site and Its Contents 확인. 일반 terms-and-conditions URL은 본문 약관이 추출되지 않아 이 문서 사용 |
| SRC-06 | [Intel Terms of Use](https://www.intel.com/content/www/us/en/legal/terms-of-use.html) | §4.1.14–17, §5, §6.4, §8 확인 / 데이터 채택 기준 |
| SRC-07 | [MSI 사양](https://www.msi.com/Motherboard/MAG-B650-TOMAHAWK-WIFI/Specification), [지원](https://www.msi.com/Motherboard/MAG-B650-TOMAHAWK-WIFI/support) | socket/DDR/slot topology, 조건부 slot 제한 확인. BIOS 모든 행을 수집하지 않음 |
| SRC-08 | [Fractal Pop Air](https://www.fractal-design.com/products/cases/pop-series/pop-air/pop-air-rgb-orange-core-tg-clear-tint/) | 제품 variation 및 치수 자료 후보. 자료 재배포권 확인 못함 |
| SRC-09 | [네이버 쇼핑 API 레퍼런스](https://developers.naver.com/docs/serviceapi/search/shopping/shopping.md) | JSON/가격 응답 필드 확인. 현재 사용 가능 여부 증거로 쓰지 않음 |
| SRC-10 | [쇼핑 API 종료 공지](https://developers.naver.com/notice/article/32564), [이관 공지](https://developers.naver.com/notice/article/32530) | 공식 검색 결과 본문에서 2026-07-31 종료·이관 제외 확인. 실 API 호출은 수행 안 함 |
| SRC-11 | [NAVER API 약관](https://developers.naver.com/products/terms/) | 결과 권리 귀속/제한적 사용권. 기존 terms/service.html, terms/terms.md 접근 실패 |
| SRC-12 | [OpenBenchmarking 기능](https://openbenchmarking.org/features), [PTS 기능](https://www.phoronix-test-suite.com/?k=features) | 도구 기능과 공개 결과 비교 확인. 개별 dataset 권리 확인 안 됨. legal URL은 403/접근 실패 |
| SRC-13 | [TechPowerUp 약관 시도](https://www.techpowerup.com/terms-of-service/) | 도구 접근 실패, 라이선스 판단 근거 없음 |
| SRC-14 | [Next.js 설치](https://nextjs.org/docs/app/getting-started/installation) | 표시 버전 v16.4.6, Node 최소 20.9, 브라우저 요구 확인 |
| SRC-15 | [Node release policy](https://nodejs.org/en/about/previous-releases) | Node 24와 26 LTS, 20 EOL 표기 확인. 최소 호환 버전과 운영 버전 구분 |
| SRC-16 | [Tailwind/Next.js](https://tailwindcss.com/docs/installation/framework-guides/nextjs) | v4.3 문서와 Next용 PostCSS 경로 확인 |
| SRC-17 | [TanStack Query 설치](https://tanstack.com/query/latest/docs/framework/react/installation) | v5 문서, React 요구 조건은 Phase 1 실제 peer dependency로 재확인 |
| SRC-18 | [Spring Boot system requirements](https://docs.spring.io/spring-boot/system-requirements.html) | 표시 4.2.0, Java 17–27, Framework 7.1+, Maven/Gradle 범위 |
| SRC-19 | [PostgreSQL versioning](https://www.postgresql.org/support/versioning/) | 18/17 지원, major 지원 정책. 최신 minor는 설치 직전 재확인 |
| SRC-20 | [Rust release notes](https://doc.rust-lang.org/stable/releases.html) | 문서 상단 1.100.0 (2026-11-12) 직접 확인; 검색 캐시의 1.98.1과 구별 |
| SRC-21 | [wasm-bindgen guide](https://rustwasm.github.io/docs/wasm-bindgen/), [crate](https://docs.rs/wasm-bindgen/latest/wasm_bindgen/) | JS/wasm 경계·테스트, crate 문서 0.2.130. 실제 toolchain 조합 실행 미검증 |
| SRC-22 | [React Three Fiber introduction](https://r3f.docs.pmnd.rs/getting-started/introduction) | React 19 ↔ Fiber 9 매칭, Fiber 10 alpha 안내 확인 |

동적 `latest` 문서는 변경될 수 있다. Phase 1에서 exact package version·peer dependency·lockfile·컨테이너 digest·보안 상태를 확정하고 확인 시각을 갱신한다. 이 조사만으로 전체 스택의 통합 성공을 보장하지 않는다.
