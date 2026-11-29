# Synthesize and play narration one teaching step at a time

**Proposed for review.** [Narration spec](../specs/elevenlabs-narration.md)

Lily’s browser voice varies by device. The whiteboard demo needs a consistent voice and a completion signal for each step. Use ElevenLabs text-to-speech through the existing authenticated Supabase `teach` function. Return short-lived per-step authorizations bound to the signed-in user and the narrated text. The browser requests audio only as a step starts and cancels it with the turn.

Generating all clips during the teaching request adds latency up front and generates audio for skipped steps. Streaming a whole turn reduces pauses between steps and requires coordinating audio timestamps with drawing events. Short clips fit the current playback contract and make interruption straightforward. They add a network request per step. Revisit delivery if live measurements show distracting pauses. Keep browser speech where the hosted voice is unconfigured.
