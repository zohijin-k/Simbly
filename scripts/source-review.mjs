import { readFileSync, writeFileSync, renameSync } from "node:fs";
const path = "datasets/source-registry.json",
  registry = JSON.parse(readFileSync(path));
const [command, file] = process.argv.slice(2);
if (command === "list") console.log(JSON.stringify(registry, null, 2));
else if (command === "review") {
  const r = JSON.parse(readFileSync(file)),
    source = registry.sources.find((s) => s.id === r.sourceId),
    states = [
      "Approved",
      "Restricted",
      "Pending Review",
      "Prohibited",
      "Unknown",
    ];
  if (
    !source ||
    !r.reviewer ||
    !r.evidenceUrl?.startsWith("https://") ||
    !r.reason ||
    !states.includes(r.status)
  )
    throw Error(
      "Review requires sourceId, reviewer, HTTPS evidenceUrl, reason, supported status",
    );
  const review = { ...r, reviewedAt: new Date().toISOString() };
  source.reviews = [...(source.reviews ?? []), review];
  source.verificationStatus = r.status;
  source.redistributionStatus = r.status;
  source.commercialUsageStatus = r.status;
  source.lastReviewedAt = review.reviewedAt;
  writeFileSync(path + ".tmp", JSON.stringify(registry, null, 2) + "\n");
  renameSync(path + ".tmp", path);
} else
  throw Error("Usage: source-review.mjs list | review explicit-review.json");
