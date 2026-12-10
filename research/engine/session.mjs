// Replay & Reset: an experiment session is fully described by its inputs, so it can be
// serialized, reset to its initial state, and replayed to the same logical result.
import { fingerprint, EXPERIENCE_ENGINE_VERSION } from "../../engine/core.mjs";
import { synchronizedRun } from "./comparison.mjs";
import { replayLane, createInputLog } from "../../engine/frame-engine.mjs";

export function renderSession({ packIds, condition, sessions = {} }) {
  return { kind: "render", engine: EXPERIENCE_ENGINE_VERSION, packIds: [...packIds], condition: { ...condition }, sessions: { ...sessions } };
}

export function runRenderSession(session, packsById, registry) {
  const packs = session.packIds.map((id) => {
    const p = packsById.get(id);
    if (!p) throw Error("unknown pack " + id);
    return p;
  });
  return synchronizedRun({ packs, condition: session.condition, registry, sessions: session.sessions ?? {} });
}

export function frameSession({ conditions, seed = 1, log = createInputLog(), durationMs }) {
  return { kind: "frame", engine: EXPERIENCE_ENGINE_VERSION, conditions: conditions.map((c) => ({ ...c })), seed, log: { events: log.events.map((e) => ({ ...e })) }, durationMs };
}

export function replayFrameSession(session) {
  const lanes = session.conditions.map((c) => replayLane({ condition: c, seed: session.seed, log: session.log, until: session.durationMs }));
  return { lanes, fingerprint: fingerprint(lanes.map((l) => l.fingerprint)) };
}

/** Reset keeps the selection but discards everything the run produced. */
export function resetSession(session) {
  if (session.kind === "frame") return { ...session, log: { events: [] } };
  return { ...session };
}

export const serialize = (session) => JSON.stringify(session);
export const deserialize = (text) => JSON.parse(text);
