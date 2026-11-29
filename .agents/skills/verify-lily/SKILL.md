---
name: verify-lily
description: Verify Lily browser playback, lecture uploads, consent and teaching graphics for a pull request or demo. Use when collecting acceptance evidence or arranging a browser device check.
---

Read the changed feature's spec and its observable acceptance examples. From the repository root:

- Run `npm test` for provider consent, validation, library uploads, byte ranges and HTTP boundaries.
- For player or teaching-plan changes, run `npm ci`, `npx playwright install chromium` and `npm run test:browser`. Exercise the shared synthetic video and teaching-plan fixture. Keep real credentials and lecture material out of test runs.
- For narration, codec compatibility or visual grounding, select the relevant scenario from `docs/device-checks.md`. Use a team-owned lecture and share a frame only with explicit authorization.

Report the acceptance example, checks performed, results and outstanding device checks. Give a teammate enough detail to reproduce one behavior independently.
