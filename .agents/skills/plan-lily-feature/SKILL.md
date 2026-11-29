---
name: plan-lily-feature
description: Plan a Lily feature before implementation, write or revise its repository spec, and document proposed architecture decisions. Use when scoping an issue, coordinating a shared interface, or preparing a design for review.
---

Start from the requested learner or developer outcome. Inspect the issue if supplied, the current entry points, tests and related records in `docs/specs/` and `docs/decisions/`. Identify the existing behavior and the smallest demonstrable change. Record reversible assumptions in the draft. Ask for a decision when different answers would materially change the design.

Write the spec to `docs/specs/<feature-slug>.md` in the repository. Update the existing spec for that feature when available. Include:

- A descriptive title, proposal status, and links to the issue and earlier decisions where available.
- The concrete outcome, first slice and deferred scope.
- Current and proposed behavior, affected components, data crossing boundaries, and compatibility or failure handling where relevant. Link to the code or shared fixture that defines an existing contract.
- Observable acceptance examples paired with a test or device check. Mark checks as planned until there is evidence.
- Small implementation steps with dependencies, and any open decisions. Call out work that can run on any laptop and work that requires a device when that affects handoff.

When the feature introduces or revises a lasting choice about platform, interfaces, data handling, or ownership of state, create a short proposed architecture decision record in `docs/decisions/`. Use the next available numbered filename, rechecking it before merge. State the context, realistic alternatives, proposed choice, tradeoffs and evidence that could change the decision. Link the spec and decision in both directions. If an existing decision already covers the feature, link it directly.

Keep a proposal marked proposed until the team accepts that decision. When a later decision replaces an accepted one, preserve the earlier rationale and link the superseding record. At implementation review, reconcile the spec with what shipped and link the PR and verification evidence. A planning request produces documents; implementation follows its own authorization.
