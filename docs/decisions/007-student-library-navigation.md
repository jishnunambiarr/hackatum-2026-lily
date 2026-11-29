# Separate the student catalog from lecture study

**Proposed.** [Feature specification](../specs/student-lecture-library.md).

The existing studio puts uploads, browsing, video and tutoring on one page. Students need to discover university-provided lectures; professor/admin publishing now has its own role-based views on main.

Use two hash-routed views in the existing buildless browser app: library and lecture. Keep filters in page memory and reset transient teaching on navigation. This works on both Node and existing static hosting without new routing dependencies. Preserve the Supabase authentication boundary. A static catalog supplies labeled demo content and an integration point for course/semester metadata; local and Supabase published videos augment it without fabricating metadata. Keep main’s professor/admin hash routes and private signed media/caption loading from [decision 005](005-supabase-lecture-library.md).

A framework router would add build/runtime complexity for two views. Separate HTML pages would duplicate the shell and require more coordination of account/teaching state. Revisit this choice if deep navigation, persistent study sessions or authenticated course APIs expand the product. Hiding upload UI is only presentation; hosted role enforcement remains in the existing Supabase policies.
