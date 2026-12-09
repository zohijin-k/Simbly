# Dependency security review · 2026-11-26

Initial OSV query matched 7 Maven coordinates (raw baseline and full advisory details retained).
Patched existing dependency families: Jackson BOM 2.21.9, Tomcat 10.1.62, Log4j API/BOM 2.25.5,
PostgreSQL JDBC 42.7.15, Commons Lang 3.22.0. No new framework major or paid enterprise artifact.
A subsequent audit leaves **Spring WebMVC 6.2.19 with two advisories**, not zero package matches.

- [CVE-2026-47890](https://spring.io/security/cve-2026-47890/): SSE with view fragments required.
  Simbly has JSON RestControllers and no SSE/fragment rendering endpoints.
- [CVE-2026-47884](https://spring.io/security/cve-2026-47884/): XsltView plus implicit wildcard view
  mapping required. Simbly has no XsltView, wildcard view controller or server-side views.

Assessment: **not affected in the current application paths**, conditional on those features remaining
absent; this does not fix the library or apply to a different application. Exact package/version and
advisory-specific assessments are in `deploy/dependency-vex.json`. CI validates the absence of these
features and fails for every unreviewed match. The application-context acceptance test checks view
beans and first-party controller annotations. Adding SSE/views invalidates this assessment.
Public 6.2.20 fixes are enterprise-only per the official advisories; do not silently purchase support.
Revisit a supported Boot/Framework major as a separately validated upgrade before broad public release.

OSV/npm audits are time-specific external package metadata checks; neither proves the absence of
all vulnerabilities. npm and Maven SBOMs include exact transitive dependencies and licenses.
