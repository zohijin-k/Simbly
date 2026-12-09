# Phase 4 데이터 출처·권한 검토

검토일 2026-11-26 KST. 운영 배포 승인을 의미하지 않는다. 구조화된 상태와 검토 이력은 `datasets/source-registry.json`이다. Approved/Restricted/Pending Review/Prohibited/Unknown을 구분한다. 조건 미확인 소스의 자동 수집·카탈로그 편입은 금지한다.

| 출처 | 실제 접근 및 이용 조건 | 이번 사용 |
| --- | --- | --- |
| [TechFuelHQ / iBlessi PC Builder Parts](https://github.com/iBlessi/pc-builder-parts) | JSON 2.1.1, commit 원문과 CC BY 4.0 LICENSE 다운로드 완료. 저작자 표시·라이선스 링크·변경 내역 유지. 원본에 가격 없음 | 개별 source URL이 있는 97개 사실 사양만 정규화. 29개 출처 불명 레코드 및 범용 AIB 제외. Editorial tier/FPS/노트/리뷰 문장/이미지를 제품 성능으로 사용하지 않음 |
| [Blender Open Data about](https://opendata.blender.org/about/) · [snapshot](https://opendata.blender.org/snapshots/) | 공식 ZIP 다운로드 완료. 내부 README와 LICENSE.txt에 CC0 명시 | 2026-11-25 dump 전체 압축 원본 보존. 정확한 CPU·Blender 4.3.0·monster·CPU·Windows에 한정한 제출 원문 추출 및 집계 |
| [TechPowerUp licensing](https://www.techpowerup.com/database-licensing/) | 직접 열람 403, 공식 검색 인덱스에서 연구/학술 사용과 일반 commercial/internal tooling 라이선스 문의를 구분. REST와 MCP 존재가 무제한 서비스 권한은 아님 | Restricted. 직접 DB/API 데이터 0건. 학술 예외를 이 제품에 적용하지 않음 |
| [OpenBenchmarking](https://openbenchmarking.org/) | 직접 접근 403. 공개 조회와 데이터 재배포·상용 이용 조건을 확정하지 못함 | Pending Review. 0건. 접근 차단 우회 없음 |
| 제조사 공식 자료 | 공개 사양 사실, 사진, 매뉴얼 원문, 데이터베이스 재사용권을 별개로 취급 | 직접 크롤링/이미지/매뉴얼/DB 복제 없음. 명시적 제품별 허가가 확보될 때 검토 |
| 한국 가격 공급 | [NAVER 서비스 이관 공지](https://developers.naver.com/notice/article/32530), [쇼핑 API 종료 공지](https://developers.naver.com/notice/article/32564), [약관](https://developers.naver.com/products/intro/terms/terms.md) 확인. 과거 문서의 endpoint가 존재해도 현재 신규 서비스 접근·저장·재배포 허가를 뜻하지 않음 | credentials·계약 미확보. 실시간 가격 0건. 사용자 직접 입력이 정식 경로 |

제조사 검토 근거: [AMD](https://www.amd.com/en/legal/copyright.html), [Intel](https://www.intel.com/content/www/us/en/legal/terms-of-use.html), [NVIDIA](https://www.nvidia.com/en-us/about-nvidia/legal-info.html), [ASUS](https://www.asus.com/sg/ASUS_Website_Information/Legal_information/), [MSI](https://my-store.msi.com/policies/terms-of-service). Gigabyte/ASRock 및 나머지 제조사는 제품·지역별 서비스 허가를 아직 확정하지 않았으며 Pending Review다. 공개 제품 페이지나 소매점 사양 URL만으로 사이트 전체의 콘텐츠/DB 이용권을 승인하지 않는다.

PC Builder 자체는 제조사·리테일러·TechPowerUp·Tom's Hardware를 출처로 설명한다. 오래된 29개에는 필드별 원출처가 없어 편입하지 않았다. 채택한 97개에는 제조사 또는 리테일러의 개별 사양 URL이 있다. 이번 Approved는 저작자가 CC BY로 공개한 사실 데이터의 귀속·변경 표시를 유지하는 파생 데이터에 한정한다. 원출처의 독립 데이터베이스·이미지·리뷰·상표 권리를 이전받았다는 의미가 아니다. 97개 제품의 사양 페이지를 모두 재열람하거나 제조사와 별도 계약을 맺었다고 주장하지 않는다. 전부 Real Unverified이며, 물리 제품 검증은 별도 작업이다.

필수 귀속: **TechFuelHQ PC Builder Parts Dataset (CC BY 4.0). https://techfuelhq.com/tools/pc-builder/**. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 변경: 행 선별, 이름/폼팩터/단위 정규화, Unknown 보존, provenance 추가. 원본 및 라이선스는 `datasets/raw/pc-builder/`에 있다.

Blender: Blender Foundation 및 benchmark 제출자에게 귀속을 표시한다. `datasets/raw/blender/LICENSE.txt`, `README.txt`는 실제 다운로드 아카이브 내부 원문이다. 웹 검색 도구에서 about가 402였으나 일반 HTTPS 다운로드는 성공했다. 공개 HTTPS만 사용했으며 인증·접근 제한 우회는 하지 않았다.

수동 등록 쿨러와 직접 가격은 User-provided Data다. 입력자의 주장으로 저장하고 독립 검증으로 승격하지 않는다. 테스트에서 입력하는 금액은 자동화 시나리오용 사용자 입력 예제이며 시장 가격 관측이 아니다. Synthetic Benchmark Data는 기존 Phase 3의 알고리즘 시간 측정과 자체 작성 부품에만 해당한다.

## 재검토 증거

[재검토 원본 기록](../testing/phase4/audit-source-review.json)에 이번 접근 결과를 분리했다. GitHub의 126개/97개 source URL/가격 제거/CC BY 조건과 네이버 두 종료·이관 공지를 공식 원문에서 재확인했다. Blender 웹 조회는 여전히 402였고, 이미 보존된 ZIP의 내부 CC0 LICENSE/README가 보존 사본과 동일한지 검사했다. 이번에는 새 ZIP이나 제조사 제품 데이터를 다운로드하지 않았다.

제조사 직접 데이터는 계속 Pending Review다. [MSI 공식 서비스 약관](https://www.msi.com/page/website-terms-of-use)은 개인·비상업적 범위와 복제 등에 대한 서면 동의를 구분한다. [Gigabyte 공식 약관](https://profile.gigabyte.com/TermsOfUse.aspx)도 자료 복제·배포의 서면 허가 조건을 설명한다. [ASRock 약관 검색 결과](https://www.asrock.com/general/TermsPrivacy.cz.asp)는 확인했지만 지역별 적용과 서비스용 dataset 권한은 미확정이다. 세 출처 모두 실제 자동 수집/편입은 0건이다. 사양 사실의 제한적 사용 판단을 이미지·매뉴얼 원문·구조화 DB의 재배포권으로 확대하지 않는다.
