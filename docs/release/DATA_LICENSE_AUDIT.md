# Data License Audit · Phase 7

2026-11-26 KST · Engineering evidence review, **not legal approval**.
The earlier [Phase 6 audit](DATA_LICENSING_AUDIT.md) and immutable raw evidence remain available.
Access, reproduction and public redistribution are separate decisions. Current production manifest:
`datasets/production/current.json`, Blocked, 0 components. No private source has been relabeled cleared.

| Kind / source | Access | Redistribution | Modification | Commercial use | Attribution | Upstream rights / package decision |
|---|---|---|---|---|---|---|
| Hardware specifications: AMD/ASUS/Corsair/NZXT/Fractal/Lian Li official pages | Limited manual review retained | Unconfirmed for collected database/HTML/manual | No blanket grant | Pending | Preserve URL/locator/date/hash internally | Small facts, page expression, database and media need separate analysis; exclude raw pages and observations |
| Hardware catalog: TechFuelHQ / iBlessi pc-builder-parts retained v2.1.1 subset | Public author access | Author CC BY 4.0 grant; upstream chain pending | Author license permits adaptation | Author license permits it; upstream pending | TechFuelHQ link + CC BY 4.0 + modifications | Exclude all 97 internal rows from runtime candidate until cleared |
| Benchmark measurements: official Blender archive | Retained official archive | Archive CC0 evidence | CC0 | CC0, subject to non-copyright rights | Credit Blender/community; retain source/version/conditions | Technically reusable; candidate ships no measurements while catalog mapping/public runtime acceptance pending |
| Aggregated benchmark profiles | Deterministic internal derivation from CC0 | Same reviewed origin; hardware link unresolved for public bundle | Reaggregation allowed by CC0 evidence | Same boundary | Archive + method and dataset versions | Exclude current linked profiles; not a new rights grant over hardware |
| Product images | Not used | No grant | No grant | No grant | N/A | None shipped |
| Geometry assets | Code-generated boxes only | Authored code subject to owner code-license decision | Owner decision | Owner decision | No manufacturer endorsement | No CAD/texture/mesh downloaded; sourced dimension overlays excluded |
| External libraries | npm lock/Maven repositories | Per package licenses, not blanket clearance | Per package license | Per package license | License/copyright/NOTICE obligations | SBOM and included runtime notices; final transitive distribution review open |
| Fonts | System font stack | No font files redistributed | N/A | N/A | N/A | No network font service |
| Icons | Authored inline SVG | Project owner decision | Project owner decision | Project owner decision | Project notice | No external icon pack |

Live source check during this task: the [upstream README](https://github.com/iBlessi/pc-builder-parts#how-specs-and-tiers-are-sourced)
names manufacturer/review origins. This is evidence of origin, not evidence those upstream parties granted redistribution.
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) permits attribution-compliant adaptation and commercial reuse
within the licensor's rights; it does not resolve every other right. The conservative exclusion is an engineering decision,
not a legal conclusion that numerical facts are copyrighted.
[CC0](https://creativecommons.org/publicdomain/zero/1.0/) permits copying/adaptation/commercial reuse but leaves other rights
such as trademark/privacy outside its waiver. The Blender about URL returned HTTP 402 again; the retained official ZIP's
LICENSE.txt and checksum, not a newly fetched page, support the current archive review.

Legal/owner decisions required: source permission scope, database/factual extraction in service jurisdictions,
project code license and copyright holder, transitive notice completeness, public benchmark hardware mapping,
privacy/provider transfers and retention. No rights-holder messages, contracts, paid services or legal approvals were created.

Acceptance workflow: [publication](DATA_PUBLICATION.md). Phase 7 now rejects duplicate observations, evidence symlink escapes,
unverified Known fields even on non-reference SKUs, incomplete source review and incompatible/unknown full reference constraints.
Public price rows require a separate reviewed path and are currently rejected. These checks are necessary, not sufficient,
for rights clearance. Positive production publication/import/rollback remain unexecuted.
