# Working on Lily

Claim a small issue with one observable acceptance criterion. Coordinate changes to the gateway and whiteboard by agreeing on a sample plan first. Both suites consume [the same synthetic fixture](tests/fixtures/teaching-plan-v1.json).

1. Start a short-lived branch from current main. For example, run `git fetch origin`, then `git switch -c feature/window-reselection origin/main`.
2. Push your branch with `git push -u origin HEAD` and open a draft PR. Include the issue, the behavior you expect and any interface changes.
3. Run the relevant checks below. For a regression, reproduce it first when practical. Use fake credentials and synthetic frames for automated tests.
4. Ask one teammate to check the diff and reproduce an acceptance example. Record actual results, including device checks still pending. An agent can prepare evidence. A teammate provides the approval.
5. Squash-merge after both CI jobs pass and one teammate approves. If another merge changes the same contract, update the branch and rerun the affected checks.

## Planning features

For features that need a design handoff, ask Codex to use `$plan-lily-feature` with the learner outcome or issue. The skill writes a Markdown spec under `docs/specs/` and links a decision record when the architecture changes. Use a small issue directly for straightforward fixes. The [draft Windows lecture turn](docs/specs/electron-lecture-turn.md) illustrates a feature spec with a linked architecture proposal. At review, compare shipped behavior with its acceptance examples and run `$verify-lily` for evidence.

## Sharing the two Macs

Gateway development, protocol design and review work on any laptop. Run `node --test tests/gateway.test.mjs` with Node 22.9 or later. A Mac teammate can run `scripts/test-native.sh` and build with `scripts/build-app.sh`. GitHub Actions runs the gateway suite on Linux and builds and tests the native code on macOS. No API key is required in CI.

For changes involving capture, playback or permissions, arrange a Mac handoff using the [device checklist](docs/device-checks.md). Codex users can invoke the repository skill `$verify-lily` for a scoped verification pass.

## Main branch settings

Require one approving review and the status checks **Gateway tests** and **macOS build and session tests** before merging to main. These controls live in GitHub repository settings. The workflow file supplies the checks.
