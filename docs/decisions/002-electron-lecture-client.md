# Evaluate an Electron client for cross-platform lecture capture

Historical record. The [browser studio decision](../decisions/003-live-drawing-playback.md) describes the current implementation.

**Proposed.** Related [feature spec and acceptance examples](../specs/electron-lecture-turn.md).

Two of the four developers have Macs. The Swift client depends on Apple frameworks for capture, speech and presentation. The [gateway](../../supabase/functions/_shared/teach.mjs) already accepts an image and a question and validates a portable drawing plan.

The proposal is to build a thin Electron client and evaluate one complete lecture turn on Windows before expanding platform support. Preserve the [window preview and explicit send decision](001-window-capture.md). Keep credentials in the gateway.

Continuing with Swift alone has the lowest immediate implementation cost and limits desktop demos to Macs. A second native Windows client offers platform-specific controls and introduces another UI implementation. Electron offers a shared UI and requires new capture, permissions and packaging tests on each target OS.

Revisit the choice if the Windows prototype cannot reliably identify and preview the authorized window, or if equivalent behavior across platforms costs more than the team can maintain. Record the prototype evidence and the team's decision before marking this record accepted.
