---
name: verify-lily
description: Verify Lily gateway, teaching-plan and macOS session changes for a pull request or demo. Use when collecting acceptance evidence or arranging a Mac device handoff.
---

Read the issue's acceptance example and the changed files. From the repository root, run the checks that exercise the change.

- For consent, model routing or drawing validation, run `node --test tests/gateway.test.mjs`. Use the injected fake provider for automated checks.
- For a teaching-plan contract change, exercise the shared fixture in `tests/fixtures/teaching-plan-v1.json` in both suites. On macOS run `scripts/test-native.sh`. On other systems use the macOS CI result and distinguish a pending run from a pass.
- For capture, signing, dictation or interruption, use the relevant scenario in `docs/device-checks.md`. Use a team-owned slide and the app's explicit preview flow for live testing. A headless test cannot establish how a permission prompt or narration behaved on the device.

Report the acceptance example, checks actually performed, results and any device check still needed. Supply the evidence for a teammate to reproduce the result and review it independently.
