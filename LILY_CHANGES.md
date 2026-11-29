# Upstream and MVP status

Lily adapts the MIT-licensed original farzaa/clicky at revision `e71105ce091d71dff4d89cf5d8d37ea1df460961`. The copyright and license are preserved in LICENSE and included in the packaged app. The native Xcode project and ScreenCaptureKit JPEG capture approach derive from that revision. This is a selective port. The upstream multi-display capture path, global monitoring, update checks, analytics, feedback, public proxy and external speech services are omitted. The upstream app was inspected, but its three-provider voice baseline was not run.

Lily adds explicit window selection, per-session authorization, exact-frame preview, on-device dictation, a single-provider loopback gateway, validated concept maps, speech-synchronized steps, in-memory follow-ups, cancellation, and a multiple-choice understanding check. Playback stays in the browser under learner control.

The verified release path for this prototype is scripts/build-app.sh and Start Lily.command. The build uses an available Apple Development signing identity, with ad-hoc signing as a fallback. The Xcode project is retained for development. Submission eligibility for reuse still needs organizer confirmation.

The gateway uses OpenAI for model inference.
