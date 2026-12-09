# Phase 6B · Performance Coverage & Engine Hardening

2026-11-26 KST. CPU empirical scope retained; GPU rendering / game FPS **Unsupported**.

Read-only rescan of official CC0 archive: 438,671 submissions; 645,687 non-CPU scene rows;
11,279 Windows / Blender4.3 / monster rows; exact catalog board-name matches0. CUDA/OptiX/HIP/METAL/
ONEAPI/OPENCL are distinct conditions, not a pooled GPU score. Chip-level identifiers cannot establish
AIB SKU/memory/PCB/cooling/OC behavior. See `testing/phase6/gpu-investigation.json`. No GPU profiles,
FPS coefficients or fake whole-PC prediction added. CPU23 profiles/18 parts/2,627 measurements retained.

Core solver remained independent. New differential checks compare exhaustive versus optimized candidates
and objective vectors for workloadPerformance, cost+performance and additionalCost+performance over
three controlled seeds, explicitly requiring nonempty Optimal results. Performance objectives do not
use cost-only bound pruning. Existing independent oracle, Pareto, price-missing, locks, budget boundaries,
Unknown, deadlines and cancellation tests remain. Original 315-run benchmark data preserved, not rerun
or merged into Phase6 timings.

Hardening found two real problems: API JSON constraints inadvertently limited internal canonical geometry
strings (separated bounded internal parser), and concurrent identical user-price inserts raced a preflight
SELECT (atomic insert-on-conflict plus equality validation). Mixed real-API load revalidated the latter.
Owner-scoped cancellation and PostgreSQL-backed owner quotas protect cross-session requests.

Saved revision/catalog/user price/benchmark/performance model contexts remain immutable. Geometry is a
versioned new evaluation of a saved revision, preserving source/units/margins/input hash; rendering-only
positions remain approximate. Signed OIDC browser scenario confirms original revision equality after
fork/save/compare/login/migrate/share/copy/revoke. User prices stay user assertions; missing prices stay
missing; owned additional costs and historical What-if retain existing regression coverage.
