# Case Study 4 · Geometry Engine

A convincing 3D picture can imply mounting certainty that the available data does not support. Simbly separates physical
analysis from display. The pure TypeScript geometry module accepts exact component versions, a geometry dataset and
explicit parameters. Three.js renders schematic positions independently; changing camera/exploded/visibility does not
change the physical report input hash.

Coordinates use a right-handed rear-bottom-left origin, +X front/+Y up/+Z side panel. Integer µm and quarter-turn XYZ
rotations avoid implicit unit/rotation conventions. Clearance is supported limit minus dimension minus explicit safety
margin; equality and a one-micrometre overrun differ. Board/PSU form checks and coupled GPU/cooler/radiator constraints
use actual available facts. Missing configuration or unverified assumptions stay Unknown/provisional.

Eight transformed corners yield an AABB. X-axis sweep filters pairs, then three-axis positive overlap finds approximate
interference. Touching faces are not penetration. Explicit supported SlotInsertion contact regions can exempt intended
intersection; a MountSurface label alone cannot exempt overlapping volume. Exterior case envelopes are not solid cavities.
These models are not arbitrary-angle OBB, detailed CAD, cable/airflow or physical assembly proofs.

Real hardware lacks verified mounting transforms: physical placement coverage remains 0/8 in the real full-build test.
The engine's transformations/contact logic are validated with authored fixtures. Prior geometry survey reports 24 Verified,
51 Unverified and 90 Unknown priority fields, across 9 partly verified products; this is not 24 verified whole components.

A saved-revision endpoint returns catalog/geometry/engine/rules/parameters/evidence and canonical input SHA. The accessible
spec table and 2D fallback survive WebGL failure; rendering resources are disposed on mode changes. Browser tests exercise
resource cleanup and saved-snapshot invariance. [Geometry specification](../../algorithms/GEOMETRY_ENGINE.md) and
`packages/engine-reference/src/geometry.ts` define the actual algorithm; renderer code supplies no mounting truth.
