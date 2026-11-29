# Ask Lily about a sample slide

**Implemented for review.** This demo builds on the [web tutoring flow](live-whiteboard-drawing.md) and [hosted gateway](supabase-tutoring.md).

Open **Lecture library → Try a sample slide**. Ask Lily why a model should be tested on a cat photo it has never seen, then continue to **AI 101** when that recording is available. If AI 101 is absent, offer the first playable recording the account can already access. If there are no playable recordings, link to the library.

The slide route uses a bundled illustration and an annotation canvas. The browser encodes just the illustration as a JPEG through the existing tutoring request. The composer and recording overlay explain what the send action shares. The hosted gateway applies the existing session check. Assignment policy and lecture timeline lookups still use their respective stages. Navigating to the lecture clears the slide conversation and changes the next request to the video frame.

| Action | Evidence |
| --- | --- |
| Ask about the sample slide, then continue to a recording and ask again | Playwright checks the outgoing image, a visible mark, the one-click transition, and the new frame and history |
| Open the sample as a signed-out hosted visitor | The page explains how to sign in; sending reaches no provider |
| Open Professor uploads with a fresh professor account | Open the published AI 101 recording and its whiteboard. The labeled sample lecture shows viewer and question counts from the dashboard fixture and links to its report |

The library and empty course list link to the slide. The professor card uses the same sample data as the analytics dashboard. General website help is outside this demo slice.
