// Client for the local "run on this device" endpoint (v3/server.mjs). Reads an NDJSON event stream.
// Only works when the prototype is served by the local server; otherwise reports unavailability.
export async function liveDevAvailable() {
  try {
    const r = await fetch("/v3/api/status", { cache: "no-store" });
    return r.ok && (await r.json()).liveDev === true;
  } catch {
    return false;
  }
}

export async function runLiveDev({ scenario, background, onEvent }) {
  const res = await fetch(`/v3/api/dev/run?scenario=${encodeURIComponent(scenario)}&background=${encodeURIComponent(background)}`, { cache: "no-store" });
  if (res.status === 409) throw Error("다른 실행이 진행 중입니다.");
  if (!res.ok) throw Error(res.status === 404 ? "이 환경에서는 실제 실행을 지원하지 않습니다 (로컬 서버 필요)." : `요청 실패 (${res.status})`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "",
    result = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const e = JSON.parse(line);
      if (e.type === "error") throw Error(e.message);
      if (e.type === "result") result = e.record;
      else onEvent?.(e);
    }
  }
  if (!result) throw Error("결과를 받지 못했습니다.");
  return result;
}
