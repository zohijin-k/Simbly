export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  key?: string,
  signal?: AbortSignal,
  method?: string,
): Promise<T> {
  const timeout = AbortSignal.timeout(12000);
  let response: Response;
  const verb = method || (body === undefined ? "GET" : "POST");
  let csrfToken = "";
  if (!["GET", "HEAD", "OPTIONS"].includes(verb)) {
    try {
      const session = await fetch("/api/v1/auth/session", {
        signal: timeout,
        cache: "no-store",
      });
      if (session.ok) csrfToken = (await session.json()).csrfToken || "";
    } catch {
      /* The main request supplies the actionable network error. */
    }
  }
  try {
    response = await fetch("/api/v1" + path, {
      method: verb,
      headers: {
        "Content-Type": "application/json",
        ...(csrfToken ? { "X-CSRF-TOKEN": csrfToken } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    if (timeout.aborted)
      throw new ApiError(
        "요청 시간이 초과되었습니다. 입력을 유지했습니다. 다시 시도하세요. [TIMEOUT]",
        "TIMEOUT",
        0,
      );
    throw new ApiError(
      "서버에 연결할 수 없습니다. 입력을 유지했습니다. 연결 후 다시 시도하세요. [NETWORK]",
      "NETWORK",
      0,
    );
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(
      "서버 응답을 읽을 수 없습니다. 다시 시도하세요. [INVALID_RESPONSE]",
      "INVALID_RESPONSE",
      response.status,
    );
  }
  if (!response.ok)
    throw new ApiError(
      `${result.message || "요청 실패"} [${result.code || response.status}]${result.requestId ? ` · ${result.requestId}` : ""}`,
      result.code || "REQUEST_FAILED",
      response.status,
    );
  return result;
}
