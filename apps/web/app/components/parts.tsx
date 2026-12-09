"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import {
  CATEGORIES,
  labels,
  fieldNames,
  describe,
  money,
  signedMoney,
  summary,
  signature,
  date,
  type CatalogItem,
  type ComponentCategory,
  type Selection,
  type Evaluation,
  type DataSource,
} from "../model";
import { Icon, Status, Empty, ErrorBox, Skeleton } from "./ui";
type Props = {
  category: ComponentCategory;
  onCategory: (c: ComponentCategory) => void;
  catalog: CatalogItem[];
  components: Selection[];
  locked: ComponentCategory[];
  onSelect: (item: CatalogItem) => void;
  explore?: boolean;
};
type Preview = {
  status: string;
  results: Evaluation["compatibility"]["results"];
};
const previewCache = new Map<string, Preview>();
export function PartsBrowser({
  category,
  onCategory,
  catalog,
  components,
  locked,
  onSelect,
  explore = false,
}: Props) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [maker, setMaker] = useState("");
  const [spec, setSpec] = useState("");
  const [value, setValue] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [sort, setSort] = useState("name");
  const [compat, setCompat] = useState("all");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const [previewError, setPreviewError] = useState("");
  const [detail, setDetail] = useState<CatalogItem | null>(null);
  const [compare, setCompare] = useState<CatalogItem[]>([]);
  const [comparing, setComparing] = useState(false);
  const current = components.find((x) => x.slotKey === category);
  const currentPrice = catalog.find(
    (x) => x.id === current?.componentVersionId,
  )?.price;
  const categoryCatalog = useMemo(
    () => catalog.filter((x) => x.sku.category === category),
    [catalog, category],
  );
  const fields = useMemo(
    () =>
      Array.from(new Set(categoryCatalog.flatMap((x) => Object.keys(x.specs)))),
    [categoryCatalog],
  );
  const values = useMemo(
    () =>
      Array.from(
        new Set(
          categoryCatalog.flatMap((x) => {
            const v = x.specs[spec];
            return v?.state === "Known"
              ? Array.isArray(v.value)
                ? v.value
                : [String(v.value)]
              : [];
          }),
        ),
      ),
    [categoryCatalog, spec],
  );
  const inputSignature = signature(components);
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError("");
    setPreviews({});
    setPreviewError("");
    const params = new URLSearchParams({
      category,
      version: catalog[0]?.dataVersion ?? "fixture-1.0.0",
      q: query,
      manufacturer: maker,
      specField: spec,
      specValue: value,
      minPrice: min,
      maxPrice: max,
      sort,
      page: String(compat === "all" ? page : 1),
      pageSize: compat === "all" ? "5" : "50",
    });
    api<{ items: CatalogItem[]; total: number }>(
      `/catalog/search?${params}`,
      undefined,
      undefined,
      c.signal,
    )
      .then((r) => {
        if (!c.signal.aborted) {
          setItems(r.items);
          setTotal(r.total);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [
    category,
    catalog,
    query,
    maker,
    spec,
    value,
    min,
    max,
    sort,
    page,
    compat,
    retry,
  ]);
  useEffect(() => {
    if (loading) return;
    const c = new AbortController();
    setPreviews({});
    setPreviewError("");
    void (async () => {
      for (const item of items) {
        if (c.signal.aborted) return;
        const key = inputSignature + "|" + item.id;
        let preview = previewCache.get(key);
        if (!preview) {
          try {
            const result = await api<Evaluation>(
              "/evaluations",
              {
                schemaVersion: "1.0.0",
                components: [
                  ...components.filter((x) => x.slotKey !== category),
                  {
                    slotKey: category,
                    componentVersionId: item.id,
                    quantity: current?.quantity || 1,
                  },
                ],
              },
              undefined,
              c.signal,
            );
            const results = result.compatibility.results.filter(
              (r) =>
                r.ruleId !== "COMP-REQUIRED" &&
                r.relatedInstallationIds.includes(`slot-${category}`),
            );
            const status =
              ["Incompatible", "Warning", "Unknown", "Compatible"].find((s) =>
                results.some((r) => r.status === s),
              ) || "Unknown";
            preview = { status, results };
            if (previewCache.size > 200) previewCache.clear();
            previewCache.set(key, preview);
          } catch (e) {
            if (!c.signal.aborted) setPreviewError((e as Error).message);
            continue;
          }
        }
        if (!c.signal.aborted)
          setPreviews((p) => ({ ...p, [item.id]: preview! }));
      }
    })();
    return () => c.abort();
    // The canonical signature tracks all component inputs without depending on object identity.
  }, [items, inputSignature, category, loading, retry]);
  function changeCategory(c: ComponentCategory) {
    onCategory(c);
    setSearch("");
    setQuery("");
    setMaker("");
    setSpec("");
    setValue("");
    setMin("");
    setMax("");
    setPage(1);
    setDetail(null);
    setCompare([]);
    setComparing(false);
  }
  const previewPending = items.some((x) => !previews[x.id]);
  const filtered =
    compat === "all"
      ? items
      : items.filter((x) => {
          const s = previews[x.id]?.status;
          return compat === "Compatible"
            ? s === "Compatible"
            : compat === "Incompatible"
              ? s === "Incompatible" || s === "Warning"
              : s === "Unknown";
        });
  const count = compat === "all" ? total : filtered.length;
  const visible =
    compat === "all" ? filtered : filtered.slice((page - 1) * 5, page * 5);
  function reset() {
    setSearch("");
    setQuery("");
    setMaker("");
    setSpec("");
    setValue("");
    setMin("");
    setMax("");
    setSort("name");
    setCompat("all");
    setPage(1);
  }
  return (
    <div className="parts-browser">
      {explore && (
        <div className="page-heading">
          <div>
            <div className="eyebrow">HARDWARE LIBRARY</div>
            <h1>Explore Parts</h1>
            <p>사양과 근거를 확인하고, 현재 구성에 더하세요.</p>
          </div>
          <span className="tag">
            {catalog[0]?.isFixture
              ? "Fixture catalog"
              : "Real catalog · 미검증"}{" "}
            · {catalog.length} SKU
          </span>
        </div>
      )}
      <div className="category-tabs" aria-label="부품 카테고리">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            aria-pressed={category === c}
            className={category === c ? "active" : ""}
            onClick={() => changeCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="catalog-layout">
        <aside className="catalog-filters">
          <div className="section-heading">
            <h3>Filters</h3>
            <button className="text-button" onClick={reset}>
              초기화
            </button>
          </div>
          <label>
            제조사
            <select
              aria-label="제조사"
              value={maker}
              onChange={(e) => {
                setMaker(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 제조사</option>
              {Array.from(
                new Set(categoryCatalog.map((x) => x.sku.manufacturer)),
              ).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            사양 항목
            <select
              aria-label="사양 항목"
              value={spec}
              onChange={(e) => {
                setSpec(e.target.value);
                setValue("");
                setPage(1);
              }}
            >
              <option value="">전체 사양</option>
              {fields.map((f) => (
                <option key={f} value={f}>
                  {fieldNames[f] || f}
                </option>
              ))}
            </select>
          </label>
          {spec && (
            <label>
              {fieldNames[spec] || spec}
              <select
                aria-label={fieldNames[spec] || spec}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">전체 값</option>
                {values.map((v) => (
                  <option key={v} value={v}>
                    {describe(spec, {
                      state: "Known",
                      value: v,
                      evidenceRefs: [],
                    })}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset>
            <legend>
              {catalog[0]?.isFixture
                ? "가상 가격"
                : "카탈로그 기준 가격 · 미확보"}{" "}
              · KRW
            </legend>
            <label>
              최소
              <input
                inputMode="numeric"
                aria-label="최소 가격"
                placeholder="미설정"
                value={min}
                onChange={(e) => {
                  if (/^\d{0,30}$/.test(e.target.value)) {
                    setMin(e.target.value);
                    setPage(1);
                  }
                }}
              />
            </label>
            <label>
              최대
              <input
                inputMode="numeric"
                aria-label="최대 가격"
                placeholder="미설정"
                value={max}
                onChange={(e) => {
                  if (/^\d{0,30}$/.test(e.target.value)) {
                    setMax(e.target.value);
                    setPage(1);
                  }
                }}
              />
            </label>
          </fieldset>
          <label>
            현재 구성과의 호환성 · 초기 규칙
            <select
              aria-label="현재 구성과의 호환성"
              value={compat}
              onChange={(e) => {
                setCompat(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">전체 상태</option>
              <option value="Compatible">호환 확인됨 · 초기 검사</option>
              <option value="Incompatible">호환 오류 · 주의</option>
              <option value="Unknown">확인 불가</option>
            </select>
          </label>
          <p className="hint">
            누락된 규격은 미확인으로 남습니다. 검사 범위 안에서만 판단합니다.
          </p>
        </aside>
        <section className="catalog-results" aria-label="검색 결과">
          <form
            className="search-toolbar"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(search);
              setPage(1);
              setRetry((x) => x + 1);
            }}
          >
            <div className="search-field">
              <Icon name="search" />
              <input
                aria-label="이름 검색"
                placeholder={`${labels[category]} 검색…`}
                value={search}
                maxLength={100}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button>검색</button>
            <select
              aria-label="정렬"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value="name">이름순</option>
              <option value="price-asc">가격 낮은순</option>
              <option value="price-desc">가격 높은순</option>
            </select>
          </form>
          <div className="results-meta">
            <span>
              {labels[category]} · {count}개 결과
            </span>
            <span>
              {catalog[0]?.isFixture
                ? "가상 사양 · 실제 구매 정보 아님"
                : "실제 부품 · 누락 및 미검증 사양 있음"}
            </span>
          </div>
          {locked.includes(category) && (
            <div className="inline-warning">
              이 슬롯은 잠겨 있습니다. Studio에서 잠금을 해제한 뒤 선택하세요.
            </div>
          )}
          {error ? (
            <ErrorBox retry={() => setRetry((x) => x + 1)}>{error}</ErrorBox>
          ) : loading ? (
            <Skeleton />
          ) : (
            <div className="product-list">
              {visible.map((item) => {
                const preview = previews[item.id];
                const selected = current?.componentVersionId === item.id;
                return (
                  <article
                    className={`product-row ${selected ? "selected" : ""}`}
                    key={item.id}
                  >
                    <div className="part-symbol">
                      <Icon name="chip" size={28} />
                      <span>{category}</span>
                    </div>
                    <div className="product-info">
                      <div className="eyebrow">{item.sku.manufacturer}</div>
                      <button
                        className="product-name"
                        onClick={() => setDetail(item)}
                      >
                        {item.sku.displayName}
                      </button>
                      <p>{summary(item)}</p>
                      <div className="product-status">
                        {preview ? (
                          <Status status={preview.status} />
                        ) : (
                          <span className="muted">
                            {previewError
                              ? "검사 실패 · 재시도 필요"
                              : "호환성 검사 중…"}
                          </span>
                        )}
                        {selected && <span className="tag">현재 부품</span>}
                      </div>
                      {preview && preview.status !== "Compatible" && (
                        <details>
                          <summary>검사 근거</summary>
                          {preview.results
                            .filter((r) => r.status !== "Compatible")
                            .map((r) => (
                              <p key={r.ruleId}>
                                <b>{r.ruleId}</b> · {r.status} ·{" "}
                                {r.missingFields.length
                                  ? `누락: ${r.missingFields.join(", ")}`
                                  : JSON.stringify(r.explanationArgs)}
                              </p>
                            ))}
                        </details>
                      )}
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={compare.some((x) => x.id === item.id)}
                          disabled={
                            compare.length >= 3 &&
                            !compare.some((x) => x.id === item.id)
                          }
                          onChange={() =>
                            setCompare((c) =>
                              c.some((x) => x.id === item.id)
                                ? c.filter((x) => x.id !== item.id)
                                : [...c, item],
                            )
                          }
                        />{" "}
                        비교에 추가
                      </label>
                    </div>
                    <div className="product-price">
                      <strong>
                        {item.price
                          ? money(item.price.amountMinor)
                          : "가격 미확인"}
                      </strong>
                      <small>
                        {item.price
                          ? currentPrice
                            ? signedMoney(
                                (
                                  BigInt(item.price.amountMinor) -
                                  BigInt(currentPrice.amountMinor)
                                ).toString(),
                              )
                            : "추가 비용"
                          : "차액 미확인"}
                      </small>
                      <button
                        className="primary"
                        aria-label={`${item.sku.displayName} 선택`}
                        disabled={locked.includes(category)}
                        onClick={() => onSelect(item)}
                      >
                        {selected ? "현재 부품 선택" : "선택"}
                      </button>
                    </div>
                  </article>
                );
              })}
              {!visible.length && (
                <Empty
                  title="검색 결과가 없습니다."
                  action={<button onClick={reset}>필터 초기화</button>}
                >
                  검색어나 필터 조건을 변경하세요.
                </Empty>
              )}
            </div>
          )}
          {previewError && (
            <ErrorBox retry={() => setRetry((x) => x + 1)}>
              {previewError}
            </ErrorBox>
          )}
          <div className="pagination">
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => p - 1)}
            >
              이전 페이지
            </button>
            <span>
              {page} / {Math.max(1, Math.ceil(count / 5))}
              {compat !== "all" && previewPending ? " · 검사 중" : ""}
            </span>
            <button
              disabled={page * 5 >= count || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              다음 페이지
            </button>
          </div>
          {compare.length > 0 && (
            <div className="compare-tray">
              <span>같은 카테고리 비교 · {compare.length}/3</span>
              <button
                disabled={compare.length < 2}
                onClick={() => setComparing(!comparing)}
              >
                {comparing ? "비교 접기" : "부품 비교 보기"}
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setCompare([]);
                  setComparing(false);
                }}
              >
                선택 해제
              </button>
            </div>
          )}
          {comparing && <PartComparison items={compare} />}
          {detail && (
            <PartDetail
              item={detail}
              onClose={() => setDetail(null)}
              onSelect={() => onSelect(detail)}
              disabled={locked.includes(category)}
            />
          )}
        </section>
      </div>
    </div>
  );
}
export function PartDetail({
  item,
  onClose,
  onSelect,
  disabled = false,
}: {
  item: CatalogItem;
  onClose: () => void;
  onSelect?: () => void;
  disabled?: boolean;
}) {
  const [sources, setSources] = useState<DataSource[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<DataSource[]>("/catalog/sources", undefined, undefined, c.signal)
      .then(setSources)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  const source = sources.find((x) => x.id === item.sourceRef);
  return (
    <section className="part-detail" aria-label="부품 상세">
      <div className="section-heading">
        <div>
          <div className="eyebrow">
            PRODUCT SPECIFICATIONS ·{" "}
            {item.isFixture
              ? "FIXTURE"
              : String(item.quality?.dataKind ?? "REAL UNVERIFIED")}
          </div>
          <h2>{item.sku.displayName}</h2>
        </div>
        <button onClick={onClose}>상세 접기</button>
      </div>
      <p>
        {item.sku.manufacturer} · MPN {item.sku.mpn} · {item.id}
      </p>
      <table>
        <caption>원본 규격 · 단위 정규화 표시</caption>
        <thead>
          <tr>
            <th scope="col">사양</th>
            <th scope="col">값</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(item.specs).map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{fieldNames[k] || k}</th>
              <td>{describe(k, v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!item.isFixture && (
        <div className="callout">
          <b>실제 부품 · 사양 미검증</b>
          <p>
            마지막 원본 확인:{" "}
            {String(item.quality?.lastVerified ?? "사용자 입력")}
          </p>
          <p>
            누락 사양:{" "}
            {String(
              item.quality?.missingFields ?? "확장 호환성 필드 별도 확인",
            )}
          </p>
          <p>출처: {String(item.quality?.sourceUrl ?? item.sourceRef)}</p>
          <details>
            <summary>필드별 출처 · 관찰값 · 정규화 값</summary>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {JSON.stringify(item.provenance, null, 2)}
            </pre>
          </details>
        </div>
      )}
      <div className="source-note">
        <strong>출처: {source?.title || item.sourceRef}</strong>
        <p>
          {source?.attribution ||
            "자체 제작 Fixture 데이터. 실제 제품이 아닙니다."}
        </p>
        <p>
          {item.isFixture
            ? "사양 확인: 실제 제품 검증 해당 없음 · Fixture 작성"
            : "출처 레코드 작성"}{" "}
          {source ? date(source.createdAt) : "불러오는 중"}
        </p>
        <p>
          가격:{" "}
          {item.price
            ? `${money(item.price.amountMinor)} · ${item.isFixture ? "가상 관찰" : "가격 확인"} 시각 ${date(item.price.observedAt)} · 배송 제외`
            : "미제공"}
        </p>
        <small>
          카탈로그 {item.dataVersion} · 출처 {item.sourceRef}
        </small>
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      {onSelect && (
        <button className="primary" disabled={disabled} onClick={onSelect}>
          현재 견적에 추가
        </button>
      )}
    </section>
  );
}
function PartComparison({ items }: { items: CatalogItem[] }) {
  const fields = Array.from(
    new Set(items.flatMap((i) => Object.keys(i.specs))),
  );
  return (
    <div className="table-wrap">
      <table>
        <caption>
          부품 비교 · 동일 카테고리 ·{" "}
          {items[0]?.isFixture ? "Fixture" : "실제 사양 미검증"}
        </caption>
        <thead>
          <tr>
            <th scope="col">사양</th>
            {items.map((i) => (
              <th scope="col" key={i.id}>
                {i.sku.displayName}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">
              {items[0]?.isFixture ? "가상 가격" : "기준 가격 · 미확보"}
            </th>
            {items.map((i) => (
              <td key={i.id}>
                {i.price ? money(i.price.amountMinor) : "미확인"}
              </td>
            ))}
          </tr>
          {fields.map((f) => (
            <tr key={f}>
              <th scope="row">{fieldNames[f] || f}</th>
              {items.map((i) => (
                <td key={i.id}>{describe(f, i.specs[f])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
