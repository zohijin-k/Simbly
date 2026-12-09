# ADR-0008 — Versioned Geometry and Display-only Assembly

Date: 2026-11-26 KST. Status: Accepted for local engineering preview.

Phase 4 has immutable catalog, benchmark and Build Revision history, while real mounting coordinates and complete mechanical specifications are unavailable. Changing old product dimensions or snapshots would lose the evidence boundary and reproduction history.

Use a separately versioned geometry overlay tied to exact catalog component versions. Reuse the Source Registry and integrity helpers, retain manufacturer evidence with checksums, preflight immutable artifacts, recompute the field survey and publish using an atomic pointer with verified rollback. Individual field verification does not promote an entire product or the existing catalog to RealVerified.

Implement physical rules in a renderer-independent pure TypeScript module. Model integer µm and orthogonal installation transforms, conservative AABB intersection and explicit contact regions. Separate exact evidenced numeric rules, provisional unverified/user assumptions, approximate collision warnings and Unknown. Existing optimizer and CPU workload logic remain unchanged.

Three.js is loaded only for Assembly. Use sourced exterior envelopes and symbolic glyphs; all automatic rendering positions, visibility, camera and exploded transforms remain display-only. Missing manufacturer mount points are never filled by schematic positions. WebGL failure opens the accessible 2D specification table; demand rendering, geometry/material/control disposal and context release bound resource lifetime.

Analyze a saved snapshot through a read-only endpoint and put revision/catalog/geometry/engine/rules/parameters/evidence and canonical input SHA-256 on the resulting report. Do not mutate a historical Revision to add current geometry. An exported report is reproducible with its pinned data and engine; a future mechanical correction requires a new geometry version.

Direct Three.js integrates the existing React UI without a second renderer framework. Arbitrary-angle OBB, detailed meshes/CAD, verified full installation coordinates, cables/connectors/tolerances, CFD, GPU performance, authentication and deployment remain outside completed coverage.
