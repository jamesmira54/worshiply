# Independent Review

**Status:** changes-requested
**Target commit:** 9af8159489995f31688dc3ce33164e20d614ca78
**Base commit:** 973e9c68cf6c8b18f5fb20fe6e0700c03e942a7a
**Base ref:** origin/main
**Spec hash:** 149c0de37f87a7d3346079e337c77e4016e1846424c1f6dcba8c0b50235912b0
**Prepared by:** claude
**Builder model:** claude-opus-5-6
**Requested reviewer:** claude
**Requested model:** claude-opus-5-6
**Requested execution:** automatic
**Requested at:** 2026-12-29T16:37:03Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-6
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-29T16:53:53Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** changes-requested
**Check result:** not-required

## Handoff

Review the active spec and the complete `973e9c6..9af8159` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

## Commands

- `npm run typecheck`: pass
- `npm test`: pass (67 tests)
- `npm run build`: pass
- `npm run test:api`: unavailable as declared (fixed to port 3000); an unmodified copy apart from the port passed against the production build on port 3400
- Chrome probes against the production build through a delaying proxy: fail (they confirmed F-11 to F-16; the working flows are listed under Evidence)

## Evidence

- Saving signed out stores songs and no lineups; signing in and updating adds lineups.
- With the network cut, the library, a song, a song in a lineup, lineups, a lineup, and the Bible opened under their own addresses. A song page also opened after a browser restart. The projector window opened with both fonts loaded.
- An expired sign-in kept the saved lineups and showed the sign-in notice. Signing out removed both caches and the service worker, except as described in F-16.
- F-11: one HTTP 500 left "Saving: 98%" showing and Save disabled.
- F-12: the server had the edited title and the saved copy had the old one.
- F-13: four page loads in a row were offline with a 1.5 second server.
- F-14, F-15, F-16: see the ledger entries for the observed states.

## Findings

- F-11 (P1, blocking)
- F-12, F-13, F-14, F-15 (P2)
- F-16 (P3)
- F-08, F-09, F-10 (P3): earlier findings, not re-examined, left open

## Remaining risk

- `npm run test:api` was not run in its declared form against port 3000.
- iPhone, iPad, Safari, Firefox, the live HTTPS site, and a real new-version rollout were not tested.
- No lint command and no browser test command exist, so the save, refresh, and service worker behavior has no automated regression coverage.
