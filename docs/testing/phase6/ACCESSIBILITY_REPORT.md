# Phase 6 accessibility report

Actual Chromium against production standalone build. Automated axe WCAG2.1 A/AA subset.

| Screen | Passed checks | Incomplete checks |
|---|---:|---:|
| landing | 21 | 0 |
| account-dialog | 13 | 0 |
| studio-mobile-dark | 24 | 2 |

Final violations: 0. Initial dark-transition contrast issue retained in accessibility-before.json.

Keyboard dialog open, Escape and return focus were exercised. Mobile account button remains reachable.
1440/900/390 viewport scroll width matched viewport width. Existing Assembly table/fallback tests retained.
Actual PNGs were inspected. No screen-reader, physical touch device, full contrast/flow audit,
other-browser acceptance or WCAG certification is claimed. Incomplete checks require human review.
