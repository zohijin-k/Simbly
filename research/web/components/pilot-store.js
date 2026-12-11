import { localBox } from "./review-store.js";
import {
  validPilot,
  logPilotEvent,
  analysis,
  scoreAnswers,
  conceptsFor,
  PILOT_EVENTS,
} from "../../engine/usability/pilot.mjs";
const stores = new WeakMap();
export function pilotStore(ctx) {
  if (!stores.has(ctx))
    stores.set(
      ctx,
      localBox(
        "usability-pilot.1",
        (x) =>
          x &&
          Array.isArray(x.sessions) &&
          x.sessions.length <= 1000 &&
          x.sessions.every(validPilot) &&
          (x.active === null || validPilot(x.active)),
        { active: null, sessions: [] },
      ),
    );
  return stores.get(ctx);
}
export function cleanPilot(s) {
  const concepts = conceptsFor(s.protocol);
  const phaseData = (x) =>
    x
      ? {
          form: x.form,
          answers: Object.fromEntries(
            Object.entries(x.answers).filter(([key]) =>
              concepts.includes(key),
            ),
          ),
          elapsedMs: x.elapsedMs,
          score: scoreAnswers(x.form, x.answers, s.protocol),
        }
      : null;
  return {
    protocol: s.protocol,
    phaseElapsedMs: s.phaseElapsedMs,
    drafts: { before: { ...s.drafts.before }, after: { ...s.drafts.after } },
    id: s.id,
    mode: s.mode,
    seed: s.seed,
    startedAt: s.startedAt,
    consentAt: s.consentAt,
    requirementsVersion: String(s.requirementsVersion ?? "").slice(0, 100),
    catalogCheckedAt: String(s.catalogCheckedAt ?? "").slice(0, 40),
    formOrder: [...s.formOrder],
    phase: s.phase,
    before: phaseData(s.before),
    after: phaseData(s.after),
    exploration: {
      activeMs: s.exploration.activeMs,
      events: s.exploration.events
        .filter(
          (e) =>
            PILOT_EVENTS.includes(e.event) &&
            Number.isFinite(e.activeMs) &&
            e.activeMs >= 0,
        )
        .map((e) => ({ event: e.event, activeMs: e.activeMs })),
      openedAt: null,
    },
    decision: s.decision
      ? { choice: s.decision.choice, reason: s.decision.reason }
      : null,
    feedback: s.feedback
      ? {
          ease: s.feedback.ease,
          confidence: s.feedback.confidence,
          friction: s.feedback.friction,
        }
      : null,
    completedAt: s.completedAt,
  };
}
export function mergePilotRecords(existing, incoming) {
  if (
    !Array.isArray(incoming) ||
    incoming.length > 1000 ||
    incoming.some((s) => !validPilot(s))
  )
    throw Error(
      "점검 기록 형식이나 버전을 확인하세요. 원본은 변경하지 않았습니다.",
    );
  const next = [...existing];
  let duplicate = 0;
  for (const raw of incoming) {
    const s = cleanPilot(raw);
    const old = next.find((x) => x.id === s.id);
    if (old) {
      if (JSON.stringify(cleanPilot(old)) !== JSON.stringify(s))
        throw Error("같은 세션 ID의 내용이 달라 가져오기를 멈췄습니다.");
      duplicate++;
    } else next.push(s);
  }
  if (next.length > 1000)
    throw Error("한 브라우저에서 보관할 수 있는 점검 기록 수를 초과했습니다.");
  return { sessions: next, duplicate };
}
/** Consent-gated, bounded UI categories only. No selected values, page text or app names are logged. */
export function installPilotBar(ctx) {
  const store = pilotStore(ctx),
    bar = document.createElement("aside");
  bar.className = "c-pilot-bar pilot-active-bar";
  bar.setAttribute("aria-label", "사용성 점검 진행 상태");
  document.body.append(bar);
  let last = performance.now(),
    activeKey = null,
    visible = document.visibilityState === "visible";
  function tick(event = null) {
    const now = performance.now();
    let s = store.value.active;
    if (!s || !["before", "explore", "after"].includes(s.phase)) {
      activeKey = null;
      last = now;
      return;
    }
    const key = `${s.id}/${s.phase}`;
    if (key !== activeKey) {
      activeKey = key;
      last = now;
    }
    const delta = visible ? Math.min(now - last, 30000) : 0;
    last = now;
    if (s.phase === "explore") {
      const elapsed = Math.min(
        7200000,
        s.exploration.activeMs + Math.max(0, delta),
      );
      s = logPilotEvent(s, event ?? "__tick", elapsed);
      s.exploration.activeMs = Math.max(
        s.exploration.activeMs,
        Math.round(elapsed),
      );
    } else {
      s = {
        ...s,
        phaseElapsedMs: Math.min(
          7200000,
          s.phaseElapsedMs + Math.max(0, delta),
        ),
      };
    }
    store.write({ ...store.value, active: s });
  }
  function draw() {
    const s = store.value.active;
    bar.hidden = !s || s.phase !== "explore";
    bar.replaceChildren();
    document.body.classList.toggle("l-has-pilot-bar", !bar.hidden);
    if (bar.hidden) return;
    const text = document.createElement("span");
    text.textContent = `${s.mode === "rehearsal" ? "리허설" : "사용성 점검"} 진행 중 · 체험을 마치면 질문으로 돌아오세요`;
    const a = document.createElement("a");
    a.href = "#/usability";
    a.textContent = "점검으로 돌아가기";
    bar.append(text, a);
  }
  function route() {
    tick(
      location.hash.match(/studio\/(memory|cpu|gpu|storage)/)?.[1] ??
        { "#/": "memory", "#/my-specs": "records" }[location.hash] ??
        (location.hash.startsWith("#/my-specs/") ? "records" : null),
    );
    draw();
  }
  function click(e) {
    const target = e.target.closest?.("input,button,a");
    if (!target) return;
    const event = target.matches(".c-work-profile-app input")
      ? "app-choice"
      : target.matches(".mac-choice input")
        ? "capacity-choice"
        : target.matches(".purchase-review-button")
          ? "evidence-open"
          : target.matches('[role="tab"][id^="home-tab-"]')
            ? {
                "home-tab-memory": "memory",
                "home-tab-cpu": "cpu",
                "home-tab-gpu": "gpu",
                "home-tab-storage": "storage",
              }[target.id]
            : null;
    if (event) tick(event);
  }
  // Home experience tabs can also be switched with arrow keys, which fires no click.
  function key(e) {
    const tab = document.activeElement;
    if (
      e.key.startsWith("Arrow") ||
      e.key === "Home" ||
      e.key === "End"
    )
      if (tab?.matches?.('[role="tab"][id^="home-tab-"]')) click({ target: tab });
  }
  const timer = setInterval(() => {
    tick();
    draw();
  }, 10000);
  const visibility = () => {
    tick();
    visible = document.visibilityState === "visible";
    last = performance.now();
  };
  window.addEventListener("hashchange", route);
  window.addEventListener("simbly:pilot", route);
  document.addEventListener("click", click);
  document.addEventListener("keyup", key);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", tick);
  window.addEventListener("simbly:pilot-flush", tick);
  route();
  return () => {
    clearInterval(timer);
    window.removeEventListener("hashchange", route);
    window.removeEventListener("simbly:pilot", route);
    document.removeEventListener("click", click);
    document.removeEventListener("keyup", key);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", tick);
    window.removeEventListener("simbly:pilot-flush", tick);
    bar.remove();
  };
}
