# Verified Reference Builds

**Fully Verified real builds: 0. Physically purchased/assembled builds: 0. Public buying support: Blocked.**
Date 2026-11-26 KST. One productivity-oriented reference candidate is the review target;
entry/balanced/gaming builds are deferred until it has a complete cleared bill of materials.
`Verified` field observations are not whole-product or installed-system verification.

The machine-readable candidate review is `docs/testing/phase7/reference-build.json`.
It lists exact retained component-version IDs, recorded model/MPN, observed evidence and actual constraint/geometry results.
No cooler is invented or labeled manufacturer-verified. Direct prices are absent; no live price is implied.

| Required check | Evidence available | Unresolved acceptance |
|---|---|---|
| CPU socket and memory support | Retained AMD field observations | Link all chosen MPNs and prove board compatibility |
| BIOS support | Source catalog fields incomplete | CPU support ID + actual installed BIOS support record |
| Memory generation/capacity | Partial Corsair observation and catalog | Exact kit/board/CPU limits, slots and operating profile |
| Board form factor | Partial ASUS overlay | Selected case support and mounting relationships |
| GPU dimensions/case clearance | Selected ASUS/NZXT official field overlay where present | Exact variant/revision, configured radiator and tolerances |
| Cooler socket/height | No real catalog cooler | Cleared exact cooler, sockets, height/RAM/radiator evidence |
| PSU capacity/connectors | Catalog rating; not full verified topology | Required/native connector counts, modern connector support, cables, actual load method |
| Storage interface | Catalog observations only | Actual board bus/protocol, slots and lane-sharing mapping |
| Price | None | User-entered timestamped amount or properly licensed observed price |
| CPU performance | Matching Blender CPU profile only if present | Conditions/sample gate; no whole-PC prediction |
| Spatial analysis | Separate geometry overlay, no verified installation coordinates | Dimension-level scope only; collision certification unsupported |

Rules applied: actual `constraintRegistry` plus geometry rules. Any known error remains an error; Unknowns do not pass.
Data versions remain hardware `real-pc-2.1.1-n2-f07f8282ff17`, benchmark `blender-2026-11-25-cpu-v3`,
geometry `geometry-1-2041d4be22f00269`; no old snapshot is rewritten.
Review all raw SHA/locators with legal clearance, run the production publisher dry-run, evaluate a complete configuration,
and record reviewer/date/context. A successful software constraint check alone never proves a real physical assembly.

## Actual reviewed candidate bill of materials

| Category | Retained model | Official review observations | Price |
|---|---|---:|---|
|CPU|AMD Ryzen 9 9950X3D|5|Not supplied|
|Motherboard|ASUS TUF Gaming B850-PLUS WiFi|7|Not supplied|
|GPU|ASUS Prime GeForce RTX 5070 12GB GDDR7 OC Edition (SFF-Ready)|0|Not supplied|
|Memory|Corsair Vengeance DDR5 32GB (2x16GB) 6000MT/s CL36 (CMK32GX5M2E6000Z36)|3|Not supplied|
|Storage|Samsung 990 PRO 1TB|0|Not supplied|
|PSU|NZXT C1000 Gold ATX 3.1|0|Not supplied|
|Case|NZXT H5 Flow (2024 Edition, CC-H52FB-01)|0|Not supplied|
|Cooler|Missing: no actual catalog cooler|0|Not supplied|

These are source catalog names, not a purchase recommendation or MPN verification. All quantities are 1.

### Actual rule outcomes

| Rule | Status | Missing fields |
|---|---|---|
|COMP-01|Compatible||
|COMP-04|Compatible||
|COMP-05|Unknown|CPU.memoryMaxBytes|
|COMP-07|Compatible||
|COMP-08|Compatible||
|COMP-09|Unknown|Cooler.heightUm|
|COMP-10|Unknown|Cooler.supportedSockets|
|COMP-PSU|Unknown|GPU.recommendedPsuMw|
|V1-BIOS|Unknown|CPU.supportId, Motherboard.supportedCpuIds, Motherboard.biosSupportedCpuIds|
|V1-BUDGET|NotApplicable||
|V1-CONNECTORS|Unknown|Motherboard.eps8Required, GPU.pcie8Required, PSU.eps8Available, PSU.pcie8Available|
|V1-EPS|Unknown|Motherboard.eps8Required, PSU.eps8Available|
|V1-GPU-THICKNESS|Unknown|GPU.thicknessSlots, Case.gpuSlots|
|V1-INTEGRATED|NotApplicable||
|V1-LANE-SHARING|Unknown|Motherboard.storageSlotsWithGpu, Motherboard.storageInterface, GPU.pciePlacement|
|V1-LOCKS|Compatible||
|V1-MIN-MEMORY|NotApplicable||
|V1-MIN-STORAGE|NotApplicable||
|V1-PSU-FORM|Unknown|PSU.formFactor, Case.supportedPsuForms|
|V1-RADIATOR|Unknown|Cooler.coolerType, Cooler.radiatorProfile, Case.supportedRadiatorProfiles, Case.maxGpuWithRadiatorUm|
|V1-REQUIRED|Incompatible|Cooler|
|V1-STORAGE-INTERFACE|Unknown|Motherboard.supportedStorageInterfaces|
|V1-STORAGE-SLOTS|Unknown|Motherboard.storageInterface, Motherboard.storageSlots|

Full spatial result/statistics and matching CPU profile conditions remain in the machine review. No price total, installed BIOS or physical collision clearance is invented.
