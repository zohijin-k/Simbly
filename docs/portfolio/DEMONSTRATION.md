# Product Demonstration Script

Suggested 5–7 minute recording; **script prepared, video not recorded**. Use local developer environment, not a fake live site.
Show the dataset banner. Fixture prices and products are explicitly fictional; real-data user prices are manual assertions.
No FPS overlay, fake analytics or made-up optimization results.

| Sequence | Actual action and narration | Capture |
|---|---|---|
| 1 | Landing → Start Building; introduce evidence-aware PC workspace | phase7/screenshots/landing.png |
| 2 | Select development Fixture, add CPU A/Board A/G1 Short/DDR5 32/SSD/650W/Standard Case/Cooler | phase7/screenshots/studio.png |
| 3 | Replace Board A with Board B; expand socket/DDR error; explain Unknown vs known error | Fresh recording of Inspector; fixture |
| 4 | Restore Board A; enter budget/price; show missing price is not free | Fresh recording; manual prices explicitly stated |
| 5 | Switch to internal real catalog in a separate build, select a supported CPU, open Simulation; show scene/backend/version/sample/percentiles | phase7/regression/phase4/simulation-desktop.png |
| 6 | Return to fixture demo, lock GPU; run bounded optimizer, open actual candidate/constraint counters | phase7/regression/phase3/optimizer-desktop.png |
| 7 | Save candidate as experiment Branch; compare original cost/parts/constraints; preserve original revision | phase7/screenshots/what-if.png + live comparison |
| 8 | On internal real-data build open Assembly, toggle 2D/3D; call positions schematic and mounting Unknown | phase7/regression/phase5/assembly-3d.png |
| 9 | Save and reopen My Builds; local signed test issuer login, explicit guest migration | phase7/account.png; provider identified as test-only |
| 10 | Share selected revision, open separate context, show redacted prices; revoke and confirm unavailable | phase7/shared-build.png + fresh revoked response |
| 11 | End with actual Release Candidate/Blocked status and outstanding external gates | release register |

Paths in this table are relative to `docs/testing/`. Existing screenshots are actual Chromium captures, not generated artwork.
A screenshot may show a deliberately incomplete/unsupported state rather than the entire narration's end state.
Capture Inspector's actual known error, entered prices, two-revision diff and revoked state during recording; do not label
an unrelated existing screenshot as proof. Hide session/capability URLs/tokens and user data before sharing footage.
The developer scenario tests cover the task flow; they do not replace recruited user testing.
