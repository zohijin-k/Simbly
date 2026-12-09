# Public data audit · 2026-11-26 KST

Internal approval in the historical registry does not authorize a public release. The public
review is recorded separately in `datasets/production/source-reviews.json`; historical hashes
and normalization remain reproducible.

| Asset | Access | Public redistribution/commercial | Integrity | Disposition |
|---|---|---|---|---|
| 97 catalog parts | Retained author CC BY repository | Pending upstream review | Raw and normalized SHA-256 verified | Internal only |
| Blender CPU raw/aggregates | Official retained archive CC0 | Approved within CC0 | Archive + selected raw + aggregate reproduction | Eligible separately; mapping catalog still blocked |
| GPU measurements | Same CC0 archive | Grant available | Read-only rescan | No SKU profiles published |
| Manufacturer field observations | Limited official-page review | Pending public review | Raw SHA + locators | Internal only |
| Manufacturer HTML/images/manuals/CAD | HTML retained internally; other assets unused | No public grant established | Internal evidence | Excluded from public package |
| User prices/coolers | User assertions, account scope | No bulk public permission inferred | Snapshot/hash | Prices redacted in shares; cooler facts explicitly selected for share |
| Code-generated geometry/icons | Authored code | Owner release license decision | Versioned source/build | No third-party CAD/image rights claimed |
| Fonts | System font stack | No downloaded font redistribution | CSS | No external font provider |
| External libraries | npm/Maven licenses | SPDX inventory generated | Lockfile / SBOM | Final transitive notice review required |

The [upstream author](https://github.com/iBlessi/pc-builder-parts#how-specs-and-tiers-are-sourced)
identifies manufacturer/retailer/TechPowerUp/review sources. Its license cannot prove rights held
by those sources. [CC BY terms](https://creativecommons.org/licenses/by/4.0/) do not establish
ownership of all included material. No blanket public approval is issued here.
[Blender about](https://opendata.blender.org/about/) returned 402 through browsing; the retained
official archive's CC0 file and checksum are the reproducible evidence actually used.

No new price API contract, image rights, manufacturer database agreement or external auth
provider terms have been obtained. Legal review, operator identity, target regions, deletion
retention and provider transfers remain release blockers. The privacy/terms screens are drafts,
not a declaration of compliance. See the [PIPC drafting guidance](https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000%22&nttId=10125)
and [cross-border guidance](https://pipc.go.kr/np/default/page.do?mCode=D060040000).
