// Separate, recoverable browser-local stores. Neither writes into the legacy records key.
export function localBox(name, valid, initial) {
  const prefix =
    new URLSearchParams(location.search).get("qaStore") === "isolated"
      ? "simbly.qa."
      : "simbly.";
  const key = prefix + name;
  let value = structuredClone(initial),
    writable = true,
    message = "",
    raw = null;
  try {
    raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (!valid(parsed)) throw Error("invalid");
      value = parsed;
    }
  } catch {
    if (raw !== null) {
      try {
        localStorage.setItem(`${key}.recovery.${Date.now()}`, raw);
      } catch {
        writable = false;
      }
      message = writable
        ? "읽기 어려운 기록을 복구용 사본에 보존했습니다."
        : "원본 기록을 보호하기 위해 저장을 멈췄습니다. 이 화면의 변경은 보관되지 않습니다.";
    } else {
      writable = false;
      message =
        "브라우저 저장 공간을 사용할 수 없어 현재 화면에서만 유지합니다.";
    }
  }
  return {
    get value() {
      return value;
    },
    get writable() {
      return writable;
    },
    get message() {
      return message;
    },
    write(next) {
      if (!valid(next)) throw Error("저장할 기록의 형식을 확인하세요.");
      value = structuredClone(next);
      if (!writable) return false;
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        writable = false;
        message =
          "저장하지 못했습니다. 화면을 닫기 전에 기록을 내려받아 주세요.";
        return false;
      }
    },
    raw: () => raw,
  };
}
export function downloadReview(filename, content, type = "application/json") {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([content], { type }));
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
