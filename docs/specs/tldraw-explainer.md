# Lily's dedicated tldraw explainer

**First demo implemented for review.** [Issue #7](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/7), [contract coordination #21](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/21), [rendering decision](../decisions/013-tldraw-explainer.md). [PR #26](https://github.com/jishnunambiarr/hackatum-2026-lily/pull/26) builds on the React interface from [PR #24](https://github.com/jishnunambiarr/hackatum-2026-lily/pull/24).

## Student experience

A student asks a question in the existing Lily chat. A small whiteboard action explicitly requests a diagram; ordinary questions can also produce a diagram when useful. A dedicated, expandable panel opens beside the paused lecture on desktop and as a larger view on mobile. Lily builds one readable step at a time while narrating. Chat remains the place for questions and follow-ups. Do not add onboarding copy, another chat or a permanently empty board.

The first demo uses labels, boxes, arrows, highlights and a worked sequence. Keep the lecture's Canvas overlay for marks tied to the video. Use tldraw for the separate concept board. Student pan/zoom and fit-to-content are included; arbitrary student editing, collaboration, persistent boards, generated code/HTML, and lecture recap ingestion are deferred.

## Existing behavior and proposed boundary

`worker/web/react/tutor.js` already requests a validated teaching plan and schedules drawing against narration. `worker/web/drawing.js` currently combines a lecture overlay with a fixed concept canvas. The gateway in `supabase/functions/_shared/teach.mjs` validates v1 plans with up to five steps, six nodes and eight arrows; the [shared fixture](../../tests/fixtures/teaching-plan-v1.json) is the first integration example. Those limits do not yet support unrestricted detailed explanations.

Use this flow: question + consented paused frame + bounded board state → existing teach gateway → validated teaching steps → renderer adapter → tldraw Editor. The model emits typed drawing instructions, not JavaScript or raw SDK records. The adapter maps stable application IDs to shape IDs, computes layout, binds arrows, and applies each step atomically. Follow-ups include the committed semantic board so Lily can refer to existing objects.

Initially map the existing `node`, `arrow`, `highlight`, and `updateText` commands to tldraw without changing the protocol. Then introduce a versioned detailed-board contract in coordination with #21. Specify explicit versus automatic whiteboard intent, bounded positions/geometry, text and step limits, and scene transitions. Explicit whiteboard intent must reject an overlay-only answer. Preserve v1 callers and avoid simply removing validation limits: organize longer explanations into readable scenes. Update gateway schema, prompt, validation, fixture and renderer together.

Keep the current provider and voice gateway. No second agent service or browser-held model API key is needed. Reuse per-step narration grants, manual advancement and Stop. Ignore late results on seek, resume, lecture/account changes or unmount. Stop retains completed board content for follow-ups; seeking/resuming clears the explanation as today. Delay starting a step until the lazy-loaded editor is mounted. Missing audio must still permit reading and manual progression; an editor error must leave chat and playback usable.

## Implementation order

1. Install and pin compatible tldraw packages. Lazy-load a React whiteboard with an explicit-size container. Bundle fonts/icons through `@tldraw/assets/imports.vite` so the existing same-origin policy works. Configure the supplied license through `VITE_TLDRAW_LICENSE_KEY`, passed explicitly to `licenseKey`. Vite's root is `worker/web`, so configure the environment directory intentionally to read the repository-root local environment. Do not commit the supplied value. Configure preview/production environments separately; verify the SDK accepts the key on the demo origin.
2. Separate slide-overlay rendering from board rendering. Feed the existing shared fixture through a tldraw adapter, retaining stable shapes across steps and fitting the camera without jumping during narration. Mount the board outside the small chat body.
3. Add the whiteboard action and explicit intent; coordinate and implement the detailed-plan contract described above. Keep automatic diagram choice available for normal questions.
4. Connect narration, cancellation and follow-up context. Add only regression tests for observable new behavior and contract failures.
5. Verify local/static builds and one team-approved live worked example. Open a separate PR against the React branch while #24 is pending, or rebase onto main after it merges.

## Acceptance checks

| Scenario | Observable result | Evidence to collect |
| --- | --- | --- |
| Existing two-step fixture | Stable labelled shapes and connected arrows appear in order | Browser test using shared fixture |
| Explicit whiteboard question | A dedicated board opens; overlay-only output is rejected | Gateway and browser test |
| Follow-up referencing an existing concept | Existing objects are extended or highlighted without duplication | Browser fixture |
| Stop or navigate during delayed generation/audio/editor mount | No late shapes or voice appear in another session | Cancellation regression |
| Audio unavailable | Captions and manual Next still work | Existing narration flow adapted |
| Resize, seek, resume | Overlay stays aligned; seeking/resuming cancels and resets | Browser playback check |
| Narrow viewport and keyboard | Board expands, fits content and closes without trapping chat | Visual and keyboard check |
| Licensed production build | Editor and locally bundled assets load without license/CSP errors | Build and deployed preview check |

No live frame/model calls are authorized merely by this plan. Automated checks use synthetic data. Real microphone, narration timing and explanation quality require the existing consent flow and a team-owned lecture under [device checks](../device-checks.md).

Sources: [installation and assets](https://tldraw.dev/installation), [Editor API](https://tldraw.dev/docs/editor), [AI integration patterns](https://tldraw.dev/docs/ai), [license configuration](https://tldraw.dev/sdk-features/license-key). The supplied key appears to encode a December 13, 2026 expiry; this is not SDK verification.

## Implemented demo

The presentation icon in the composer selects whiteboard mode. Typed and dictated questions use the same optional boolean in the teach request. Explicit requests require board commands in at least two steps. The browser renders the v1 nodes, bound arrows, labels and highlights in a dedicated tldraw panel. Follow-ups reuse the committed scene. Cmd/Ctrl+K displays interim speech, Enter requests submission after final recognition, and Escape discards the session. Production preview licensing, live narration timing and microphone quality still require a device check.
