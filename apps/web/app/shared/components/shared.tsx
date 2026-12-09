"use client";
import { useEffect, useState } from "react";
import { api } from "../../api";
import { ErrorBox } from "../../components/ui";
type Shared = {
  name: string;
  revisionId: string;
  catalogVersion: string;
  readOnly: boolean;
  components: {
    slotKey: string;
    quantity: number;
    componentSnapshot: { sku: { displayName: string } };
  }[];
};
export function SharedBuild({ token }: { token: string }) {
  const [data, setData] = useState<Shared>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api<Shared>(`/shared/${encodeURIComponent(token)}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [token]);
  return (
    <main className="guide">
      <a href="/">SIMBLY</a>
      <h1>공유된 구성</h1>
      {error && <ErrorBox>{error}</ErrorBox>}
      {data && (
        <>
          <h2>{data.name}</h2>
          <p>
            읽기 전용 · Revision {data.revisionId} · {data.catalogVersion}
          </p>
          <p>
            공유 당시의 특정 Revision입니다. 계정 정보, 개인 가격, 다른 Branch는
            포함하지 않습니다. 사양의 Unknown은 호환성이 확인되지 않았다는
            뜻입니다.
          </p>
          <table>
            <caption>공유 부품 목록</caption>
            <thead>
              <tr>
                <th>분류</th>
                <th>부품</th>
                <th>수량</th>
              </tr>
            </thead>
            <tbody>
              {data.components.map((p) => (
                <tr key={p.slotKey}>
                  <td>{p.slotKey}</td>
                  <td>{p.componentSnapshot.sku.displayName}</td>
                  <td>{p.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void api<{ build: { id: string } }>(
                `/shared/${token}/duplicate`,
                {},
                `share-${token}`,
              )
                .then(() => {
                  window.location.href = "/#builds";
                })
                .catch((e) => {
                  setError(e.message);
                  setBusy(false);
                });
            }}
          >
            내 견적으로 복제
          </button>
        </>
      )}
    </main>
  );
}
