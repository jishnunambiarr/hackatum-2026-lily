# tldraw as Lily's concept-board renderer

**Proposed.** [Feature spec](../specs/tldraw-explainer.md). Extends [live drawing playback](003-live-drawing-playback.md) and builds on the proposed [React interface](012-react-ui-components.md).

The user supplied a tldraw license and requested detailed AI whiteboard explanations for the hackathon. The existing fixed Canvas concept map is limited, while React now provides a direct mounting boundary for tldraw.

Use tldraw's Editor API through an application-owned adapter for validated teaching commands. Retain Canvas for video-aligned marks and keep model/voice requests behind the existing gateway. Start with the v1 fixture; extend the teaching protocol explicitly for richer scenes after defining its contract. Read-only student viewing with pan/zoom keeps model context deterministic for the first demo.

Alternatives are extending the custom Canvas renderer or adopting the complete tldraw agent starter kit. Canvas avoids dependencies but requires custom layout and interaction work. The starter kit offers broader agent control but duplicates Lily's existing tutoring, consent and narration orchestration. An adapter reuses those flows while permitting richer graphics later.

Costs include SDK bundle size, asset hosting, license configuration, and translating semantic plans into stable shapes. Lazy loading and bundled assets limit the initial-page cost. Keep the supplied license out of repository history, though the SDK necessarily receives it in the browser. Reconsider the adapter if later student editing or unconstrained visual tasks require bidirectional editor context. Approval and acceptance checks are pending; no new runtime behavior is claimed by this record.
