"use client";
import { useEffect, useState } from "react";
import { api } from "../api";
import { Modal, ErrorBox } from "./ui";
type Session = {
  authenticated: boolean;
  securityEnforced: boolean;
  loginAvailable: boolean;
};
type Share = {
  id: string;
  revision_id: string;
  expires_at: string;
  revoked_at: string | null;
};
export function AccountPanel({
  onClose,
  buildId,
  revisionId,
  onChanged,
}: {
  onClose: () => void;
  buildId?: string;
  revisionId?: string;
  onChanged: () => void;
}) {
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [shares, setShares] = useState<Share[]>([]);
  const refresh = async () => {
    const next = await api<Session>("/auth/session");
    setSession(next);
    if (next.authenticated && buildId)
      setShares(
        (await api<{ items: Share[] }>(`/builds/${buildId}/shares`)).items,
      );
  };
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
  }, []);
  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="계정과 공유" onClose={onClose}>
      {error && <ErrorBox>{error}</ErrorBox>}
      {notice && <p role="status">{notice}</p>}
      {!session ? (
        <p>세션을 확인하고 있습니다.</p>
      ) : !session.securityEnforced ? (
        <p>
          개발용 로컬 환경입니다. 인증 없이 저장된 테스트 견적을 사용합니다.
          계정과 공유 검증은 보안 테스트 환경에서 진행합니다.
        </p>
      ) : session.authenticated ? (
        <>
          <p>
            로그인한 계정의 견적만 조회할 수 있습니다. 세션은 30분 동안 활동이
            없으면 만료됩니다.
          </p>
          <button
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const result = await api<{ migrated: number }>(
                  "/auth/migrate",
                  {},
                );
                setNotice(
                  `이 브라우저의 비회원 견적 ${result.migrated}개를 계정에 가져왔습니다.`,
                );
                onChanged();
                await refresh();
              })
            }
          >
            비회원 견적을 계정으로 가져오기
          </button>
          <p>
            <button
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await api("/auth/logout", {});
                  setShares([]);
                  setLink("");
                  await refresh();
                  setNotice(
                    "로그아웃했습니다. 이 기기의 초안은 브라우저에 남습니다.",
                  );
                  onChanged();
                })
              }
            >
              로그아웃
            </button>
          </p>
          {buildId && revisionId && (
            <section>
              <h3>선택한 Revision 공유</h3>
              <p>
                부품과 수량만 공유합니다. 개인 가격·보유 여부·다른 Branch와 저장
                이력은 공개하지 않습니다. 링크는 30일 뒤 만료됩니다.
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const result = await api<{ path: string }>(
                      `/builds/${buildId}/shares`,
                      { revisionId },
                    );
                    setLink(location.origin + result.path);
                    await refresh();
                  })
                }
              >
                읽기 전용 공유 링크 만들기
              </button>
              {link && (
                <p>
                  <label>
                    공유 링크{" "}
                    <input
                      aria-label="공유 링크"
                      readOnly
                      value={link}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <a href={link} target="_blank" rel="noreferrer">
                    공유 화면 열기
                  </a>
                </p>
              )}
              {shares.map((s) => (
                <p key={s.id}>
                  Revision {s.revision_id.slice(0, 8)} ·{" "}
                  {s.revoked_at ? "폐기됨" : "공유 중"}{" "}
                  {!s.revoked_at && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          await api(
                            `/builds/${buildId}/shares/${s.id}`,
                            undefined,
                            undefined,
                            undefined,
                            "DELETE",
                          );
                          setLink("");
                          await refresh();
                        })
                      }
                    >
                      공유 링크 폐기
                    </button>
                  )}
                </p>
              ))}
            </section>
          )}
          <details>
            <summary>계정 연결 해제와 삭제 정책</summary>
            <p>
              연결 해제 시 공유를 폐기하고 견적 접근을 차단합니다. 저장된
              Snapshot의 완전 삭제는 운영자 처리 절차를 거칩니다. 개인정보
              안내를 먼저 확인하세요.
            </p>
            <a href="/legal/privacy">개인정보 처리 안내</a>
            <p>
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm("계정 견적 접근과 모든 공유를 해제할까요?")
                  )
                    void act(async () => {
                      await api(
                        "/auth/account",
                        undefined,
                        undefined,
                        undefined,
                        "DELETE",
                      );
                      setShares([]);
                      setLink("");
                      await refresh();
                      onChanged();
                      setNotice("계정 연결과 공유를 해제했습니다.");
                    });
                }}
              >
                계정 연결 해제
              </button>
            </p>
          </details>
        </>
      ) : (
        <>
          <p>
            비회원으로 부품 검색, 구성, 분석과 제한된 탐색을 사용할 수 있습니다.
            임시 저장은 현재 브라우저 세션에 연결됩니다.
          </p>
          {session.loginAvailable ? (
            <a className="primary" href="/api/v1/auth/authorize/simbly">
              계정으로 로그인
            </a>
          ) : (
            <p>
              이 환경에는 로그인 제공자가 연결되지 않았습니다. 계정 저장은
              제공자 설정 후 사용할 수 있습니다.
            </p>
          )}
          <p>
            로그인 후 이 브라우저의 비회원 견적을 직접 선택해 계정으로 가져올 수
            있습니다. 공용 기기에서는 초안을 지우고 종료하세요.
          </p>
        </>
      )}
      <p>
        <a href="/legal/privacy">개인정보</a> ·{" "}
        <a href="/legal/terms">이용약관</a> ·{" "}
        <a href="/legal/data">출처와 지원 범위</a>
      </p>
    </Modal>
  );
}
