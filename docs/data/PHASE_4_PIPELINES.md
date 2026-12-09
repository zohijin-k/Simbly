# 재현 가능한 데이터 운영

Node/Java 실행 환경은 README와 동일하다. 새 서버/LLM/외부 ML 서비스는 없다. imports는 로컬 CLI, 사용자 가격/쿨러 등록은 기존 loopback 개발 API에서만 실행한다. 인증 없는 공개 관리 기능은 배포하지 않는다.

```sh
npm run data:dry-run
npm run data:import
npm run data:verify
python3 scripts/extract-blender.py
npm run data:benchmark
node scripts/benchmark-data.mjs --dry-run
npm run data:evaluate
node scripts/catalog-admin.mjs inspect
node scripts/catalog-admin.mjs history
node scripts/source-review.mjs list
```

`extract-blender.py`는 보존한 ZIP을 한 줄씩 읽는다. 압축 해제된 약 1.9GB 전체 파일을 생성하지 않는다. `selected.jsonl`은 선택한 제출의 원래 bytes를 그대로 보존한다. 압축 원본·선택 원본·조건·전체 스캔 수·모델별 관측명·exact alias를 manifest로 보존한다. 네트워크 없이 다시 실행 가능하다. 벤치마크 import는 승인 source, checksum, 장치 매칭, 단위, 양수 값, 버전/장면 checksum/OS/backend/script/threads/time limit를 확인하고 ID로 중복 제거한다. 충돌 ID는 실패한다. 데이터/모델 업데이트가 필요하면 `node scripts/benchmark-data.mjs blender-새버전`처럼 새 버전명으로 실행한다. 기존 파일 내용이 달라지면 덮어쓰지 않는다.

Hardware import는 원본을 수정하지 않는다. raw SHA-256, source version, 수집 시각, normalized SHA-256과 품질 보고를 immutable manifest에 둔다. source model key는 제조사+정확한 모델+카테고리다. manufacturer MPN을 확보하지 못하면 `source-id:`임을 표시한다. GPU chipset과 board SKU를 자동 병합하지 않는다. 동일 모델의 상충 관측은 양쪽 원문을 conflicts에 보존하고 두 값을 모두 격리한다. 정확히 같은 관측은 중복으로 제외한다. 알 수 없는 사양은 명시적 Unknown이며 TDP를 실제 부하 또는 전력 한계로 치환하지 않는다.

Dry run은 공개 current pointer를 바꾸지 않는다. 새 버전의 원본·정규화 파일·manifest·history를 완성한 후 동일 파일시스템에서 atomic rename으로 pointer를 게시한다. 파일 작성 실패 시 기존 pointer가 유지되고 미완성 파일은 다음 import에서 검사 후 복구한다. 운영자는 CLI import/correction/rollback을 한 번에 하나만 실행한다. 다중 writer 조정·백업 서버·분산 transaction은 미지원이다. DB seed는 checksum/schema/source 승인을 재검증한 뒤 Spring transaction에서 FK·불변 trigger·동일 payload 검사로 삽입한다. 반복 seed는 기존 버전을 수정하지 않는다.

```sh
node scripts/hardware-data.mjs rollback real-pc-기존버전
node scripts/catalog-admin.mjs correct /absolute/path/review.json
node scripts/source-review.mjs review /absolute/path/source-review.json
```

Correction JSON은 componentVersionId, field, SpecValue 형태의 spec, reviewer, reason, sourceReference(HTTPS), observedAt을 요구한다. 단위는 계약 단위(µm, mW, byte, KRW 정수)를 사용한다. 새 review 버전과 이전 관측/리뷰 근거를 보존하며 기존 버전은 유지한다. 우선 검토 순서는 정확한 SKU·Revision의 공식 사양/매뉴얼 → 추적 가능한 공개 데이터 → 사용자 주장이다. 우선순위가 자동 승자를 뜻하지 않는다. 충돌을 해결하지 못하면 Unknown을 유지한다. Correction 뒤 새 component version에 benchmark를 자동 relink하지 않으며 재import 전에는 Unsupported가 될 수 있다. source review JSON은 sourceId, reviewer, evidenceUrl, reason, status를 요구한다. 권한 철회는 신규 import/startup 검증을 차단한다. 이미 저장된 Revision의 원본은 재작성하지 않는다.

가격: Amount/Currency/Source/ObservedAt/PriceType/Availability를 저장한다. 직접 입력은 UserEntered, KRW, availability Unknown, 세금 unspecified, 배송 제외이며 확인한 실제 배송비는 아직 입력 UI가 없다. 참조·소매점 견적·MSRP·live·historical 형식은 계약에서 구분하지만 공급 adapter는 없다. 입력 삭제는 Unknown, 이미 보유는 추가 구매 0원이다. 시스템 평가 가격에는 보유 부품의 입력 평가액도 포함한다. 보유 부품 평가액이 없으면 전체 평가액은 불완전해도 추가 구매 비용은 완전할 수 있다.

Studio는 브라우저 초안에 사용자 quote book을 보관한다. 가격을 입력한 원본 부품을 교체해도 Optimize의 가격 후보로 남길 수 있다. 각 저장 Revision에는 실제 선택한 가격 원문·보유 여부만 immutable snapshot으로 보존한다. 별도 사용자의 가격을 카탈로그 기본 가격으로 재사용하지 않는다. Quote book은 로컬 작업 자료이며 다른 기기 동기화는 없다.

최적화는 현재 데이터 버전·현재 입력한 가격 후보(최대 200)·잠금·요구조건·지원 CPU 성능 프로파일·Unknown 정책으로 범위를 한정한다. 목적은 전체 입력 평가액, 추가 구매 비용, 지원 Blender CPU 중앙값(정수 milli samples/min), 지원 데이터가 있는 전력 범위, 기존 reuse/preference와 Pareto다. UI는 실측이 있는 현재 CPU에만 성능 목적을 활성화한다. 전력 범위는 원본에 없으므로 활성화하지 않는다. 보유 부품도 현재 optimizer에서는 전체 평가액을 요구하며, 평가액 미확보 시 순위를 제공하지 않는다. 예산은 전체 평가 가격에 적용한다. 기존 비용 B&B만 비용 단일 목적에서 사용하고 추가 비용·성능·다목적에는 비용 bound를 사용하지 않는다. 카탈로그 최적 결과는 시장 전체의 최고 PC를 의미하지 않는다.

## 검증·복구 경계 보완

Hardware/benchmark import, 재검증, 교정과 rollback은 verification·redistribution·commercial 세 상태를 모두 확인한다. 반복 hardware import도 기존 normalized/raw checksum을 확인하며, rollback 후 기존 버전을 다시 import하면 해당 버전을 활성화한다. 최초 import history는 유지하고 재활성화는 별도 append-only activation event로 남긴다. dry run은 출력 디렉터리도 생성하지 않는다. 성공한 CLI import는 registry의 Last Imported At을 갱신한다.

Blender 선택 원문 재추출은 staging에서 수행하고 기존 selected.jsonl/selection manifest와 bytes를 대조한다. 달라지면 기존 원문을 덮어쓰지 않고 실패한다. 변경된 선택을 도입하려면 새 versioned raw directory와 importer 경로를 사용한다. 현재 고정 archive·alias 원본의 checksum도 먼저 확인한다.

현재 benchmark v3는 measurements/profiles 외에 immutable manifest를 발행한다. 모든 기존 파일을 먼저 preflight한 후 atomic current pointer로 게시하므로 다른 내용의 동일 버전은 실패한다. schema/단위/매칭/집계 및 raw에서 profile까지의 재현 검증은 `npm run data:verify`다. 새 benchmark는 `node scripts/benchmark-data.mjs blender-새버전`으로 발행한다. 과거 v1/v2는 보존하며 current 검증은 새 manifest가 있는 버전을 요구한다. 옛 버전을 다시 활성화하려면 해당 방법과 manifest 검증을 별도로 복원해야 한다.
