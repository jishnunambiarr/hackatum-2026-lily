# React interface and shared controls

**Implemented in [PR #24](https://github.com/jishnunambiarr/hackatum-2026-lily/pull/24); architecture proposed for team review.** User-directed replacement for the plain DOM interface; tldraw and new whiteboard features are deferred. Preserves the teaching and publishing contracts on main. Related page-structure work: #14 / PR #19.

Use React and Vite with Radix Themes controls (dialogs, popovers, tooltips, buttons, text fields, scroll areas) and Lucide icons. Keep the charcoal/violet palette, lecture catalog and floating Lily. Build a multiline chat composer, assistant avatars, distinct student bubbles, visible recording/thinking states, and keyboard access. Professor uploads and admin settings become icon links with accessible names and tooltips. Remove the routine Refresh button; fetch on account changes and publishing, with a Retry action only on errors.

React owns rendered UI and state. Data access stays in data/services; the existing canvas drawing and narration helpers remain behind component refs. Async media/catalog work is cancelled or discarded when its account or lecture changes. Keep hash deep links, local Node APIs, static hosted build, Supabase roles, signed media, caption tracks, consent and provider safeguards.

Acceptance (verified locally on 2026-11-29): synthetic local and hosted journeys cover login/onboarding/logout, role-only upload/settings navigation, upload/delete/admin roles, filters/deep links, recording/cancellation, consented teaching, narration and retained drawing behavior. Check desktop and 375px views, focus/keyboard and no horizontal overflow. No real provider/microphone access during automated checks. Live microphone/narration and deployed Supabase policy verification remain device checks.

Sources: https://www.radix-ui.com/themes/docs/components, https://www.radix-ui.com/themes/docs/components/text-area, https://www.radix-ui.com/themes/docs/components/scroll-area, https://vite.dev/guide/ . Libraries are installed as dependencies; custom layout composes their existing components. No tldraw package or license is introduced.

## Verification evidence

- Clean `npm ci`: zero dependency audit findings. Chromium installed with `npx playwright install chromium`.
- `npm test`: 42 passed; one storage integration check skipped because no local Supabase database is configured.
- `npm run test:browser`: all 23 passed, covering the acceptance journeys above plus timeline playback, insights summaries, change logging and course overview. Uses synthetic accounts, recordings and provider responses.
- `npm run format:check` and production Vite build passed. Desktop library/chat/account/upload/settings and mobile chat were visually inspected. Browser checks cover 320px, 375px and desktop overflow.
- Real microphone capture, live provider narration, cross-browser codec checks and deployed database policy checks remain pending under [device checks](../device-checks.md). No real lecture frames or provider calls were used.

Reproduce: `npm ci && npm start`, open the printed local URL, open Lily from the bottom corner, type a multiline draft, and press Escape to close. With Supabase configured, a professor/admin sees the upload icon; only admins see the settings icon. The question-insights dashboard merged during implementation is retained behind a React mount boundary with cancellation when leaving its route.

Architecture: [React and shared components](../decisions/012-react-ui-components.md). New whiteboard functionality remains deferred.
