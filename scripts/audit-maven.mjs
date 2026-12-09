import { readFileSync, writeFileSync } from "node:fs";
const bom = JSON.parse(readFileSync("docs/testing/phase7/maven-sbom.json"));
const packages = bom.components
  .filter((c) => c.purl?.startsWith("pkg:maven/"))
  .map((c) => ({
    package: { ecosystem: "Maven", name: c.group + ":" + c.name },
    version: c.version,
  }));
const response = await fetch("https://api.osv.dev/v1/querybatch", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ queries: packages }),
  signal: AbortSignal.timeout(45000),
});
if (!response.ok) throw Error("OSV audit unavailable");
const body = await response.json();
const out = {
  checkedAt: new Date().toISOString(),
  source: "OSV querybatch; matching is not exploitability analysis",
  packages,
  ...body,
};
writeFileSync(
  "docs/testing/phase7/maven-vulnerability-audit.json",
  JSON.stringify(out, null, 2) + "\n",
);
const matched = body.results.filter((r) => r.vulns?.length).length;
const { readdirSync } = await import("node:fs");
const code = readdirSync("apps/api/src/main/java/dev/simbly")
  .filter((f) => f.endsWith(".java"))
  .map((f) => readFileSync("apps/api/src/main/java/dev/simbly/" + f, "utf8"))
  .join("\n");
if (
  /XsltView|SseEmitter|FragmentsRendering|@Controller\b|@EnableWebMvc/.test(
    code,
  )
)
  throw Error("View/SSE code invalidates conditional VEX");
const assessments = JSON.parse(
  readFileSync("deploy/dependency-vex.json"),
).assessments;
const unreviewed = [];
body.results.forEach((r, i) => {
  for (const v of r.vulns ?? [])
    if (
      !assessments.some(
        (a) =>
          a.package === packages[i].package.name &&
          a.version === packages[i].version &&
          a.advisory === v.id &&
          a.status === "not_affected" &&
          Date.parse(a.expiresAt) > Date.now(),
      )
    )
      unreviewed.push({ package: packages[i], advisory: v.id });
});
out.assessment = {
  matchedPackages: matched,
  conditionalNotAffected:
    matched > 0
      ? body.results.reduce((n, r) => n + (r.vulns?.length ?? 0), 0) -
        unreviewed.length
      : 0,
  unreviewed,
};
writeFileSync(
  "docs/testing/phase7/maven-vulnerability-audit.json",
  JSON.stringify(out, null, 2) + "\n",
);
console.log(JSON.stringify(out.assessment));
if (unreviewed.length) process.exitCode = 1;
