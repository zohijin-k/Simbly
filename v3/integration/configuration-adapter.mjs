// Preparation only: no network, database, authentication or application-route side effects.
import { validateConfigurationRecord } from "../engine/configuration/records.mjs";
export const CONTRACT_VERSION = "simbly-configuration-import-draft-1";
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, canonical(value[k])]),
        )
      : value;
export const canonicalRecord = (record) =>
  JSON.stringify(canonical(validateConfigurationRecord(record)));
export async function configurationDigest(record) {
  const bytes = new TextEncoder().encode(canonicalRecord(record));
  return Array.from(
    new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function toImportDraft(record) {
  validateConfigurationRecord(record);
  return {
    schema: CONTRACT_VERSION,
    source: "browser-local",
    clientRecordId: record.id,
    clientParentId: record.parentId ?? null,
    contentHash: await configurationDigest(record),
    payload: structuredClone(record),
    purchaseRecommendation: null,
  };
}
export async function planImport(records, knownHashes = []) {
  const known = new Set(knownHashes),
    accepted = [],
    duplicates = [],
    quarantine = [];
  for (const record of records)
    try {
      const draft = await toImportDraft(record);
      if (known.has(draft.contentHash)) duplicates.push(record.id);
      else {
        known.add(draft.contentHash);
        accepted.push(draft);
      }
    } catch (e) {
      quarantine.push({ original: structuredClone(record), reason: e.message });
    }
  return { mode: "dry-run", accepted, duplicates, quarantine, writes: 0 };
}
// A current PC BuildRevision requires a BOM snapshot. A Mac configuration is not that snapshot.
export function toExistingBuildRevision() {
  throw Error(
    "Dedicated configuration contract and server ownership validation are required; PC revision conversion is disabled.",
  );
}
