# Working on Lily

Claim a small issue with one observable acceptance criterion. Coordinate changes to the gateway and whiteboard by agreeing on a sample plan first. Both suites consume [the same synthetic fixture](tests/fixtures/teaching-plan-v1.json).

1. Start a short-lived branch from current main. For example, run `git fetch origin`, then `git switch -c feature/lecture-library origin/main`.
2. Push your branch with `git push -u origin HEAD` and open a draft PR. Include the issue, the behavior you expect and any interface changes.
3. Run the relevant checks below. For a regression, reproduce it first when practical. Use fake credentials and synthetic frames for automated tests.
4. Ask one teammate to check the diff and reproduce an acceptance example. Record actual results, including device checks still pending. An agent can prepare evidence. A teammate provides the approval.
5. Squash-merge after the required CI jobs pass and one teammate approves. If another merge changes the same contract, update the branch and rerun the affected checks.

## Planning features

For features that need a design handoff, ask Codex to use `$plan-lily-feature` with the learner outcome or issue. The skill writes a Markdown spec under `docs/specs/` and links a decision record when the architecture changes. Use a small issue directly for straightforward fixes. The [lecture studio spec](docs/specs/live-whiteboard-drawing.md) links its acceptance examples to the platform decision. At review, compare shipped behavior with those examples and use `$verify-lily` to collect evidence.

## Running checks

Run `npm ci`, `npm test`, `npx playwright install chromium` and `npm run test:browser`. The same synthetic plan and video work on each teammate's laptop. Use the [browser device checklist](docs/device-checks.md) for live speech, codecs and annotation accuracy. CI uses synthetic inputs without provider credentials.

## Main branch settings

GitHub requires one approving teammate and the checks **Gateway tests** and **macOS build and session tests**. The latter retains its protected status name and now exercises browser sessions on macOS. Linux CI also exercises the browser flow.
