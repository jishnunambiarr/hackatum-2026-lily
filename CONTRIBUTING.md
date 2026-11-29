# Working on Lily

Claim a small issue with one observable acceptance criterion. Coordinate changes to the gateway and whiteboard by agreeing on a sample plan first. Both suites consume [the same synthetic fixture](tests/fixtures/teaching-plan-v1.json).

1. Start a short-lived branch from current main, named as described in [Branches and commits](#branches-and-commits). For example, run `git fetch origin`, then `git switch -c feat/lecture-library origin/main`.
2. Push your branch with `git push -u origin HEAD` and open a draft PR. Include the issue, the behavior you expect and any interface changes.
3. Run the relevant checks below. For a regression, reproduce it first when practical. Use fake credentials and synthetic frames for automated tests.
4. Ask one teammate to check the diff and reproduce an acceptance example. Record actual results, including device checks still pending. An agent can prepare evidence. A teammate provides the approval.
5. Rebase onto main and merge with **Rebase and merge** after the required CI jobs pass and one teammate approves. If another merge changes the same contract, rebase again and rerun the affected checks.

## Branches and commits

Every PR adds exactly one commit on top of main.

- **Branch names** use a type prefix followed by a short kebab-case description: `feat/<description>` for new behavior, `fix/<description>` for bug fixes and `chore/<description>` for tooling, docs, CI and other upkeep. For example, `feat/window-reselection` or `fix/audio-dropout`.
- **One commit per PR.** Fold follow-up work such as review fixes, forgotten tests or lint into the existing commit with `git commit --amend`, then push with `git push --force-with-lease`. If you already have several local commits, squash them with `git reset --soft origin/main` and commit again.
- **Commit messages** have a short summary line, a blank line, then a bulleted body with one point for each thing added, changed or fixed:

  ```
  feat(whiteboard): let learners reselect the captured window

  - add a "Change window" button to the session toolbar
  - change the capture picker to remember the last selected window
  - fix the preview staying blank after the window is closed
  ```

- **Stay on top of main.** Before review and again before merging, run `git fetch origin`, then `git rebase origin/main`, then `git push --force-with-lease`. Rebase rather than merging main into your branch, so the PR stays a single commit with no merge commits.

## Planning features

For features that need a design handoff, ask Codex to use `$plan-lily-feature` with the learner outcome or issue. The skill writes a Markdown spec under `docs/specs/` and links a decision record when the architecture changes. Use a small issue directly for straightforward fixes. The [lecture studio spec](docs/specs/live-whiteboard-drawing.md) links its acceptance examples to the platform decision. At review, compare shipped behavior with those examples and use `$verify-lily` to collect evidence.

## Running checks

Run `npm ci`, `npm test`, `npx playwright install chromium` and `npm run test:browser`. The same synthetic plan and video work on each teammate's laptop. Use the [browser device checklist](docs/device-checks.md) for live speech, codecs and annotation accuracy. CI uses synthetic inputs without provider credentials.

## Main branch settings

GitHub requires one approving teammate and the checks **Gateway tests** and **macOS build and session tests**. The latter retains its protected status name and now exercises browser sessions on macOS. Linux CI also exercises the browser flow.
