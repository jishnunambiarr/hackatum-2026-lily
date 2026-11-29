# React and a shared component library

**Proposed.** See [spec](../specs/react-interface.md).

The user requested a framework and established controls after the imperative interface became visually inconsistent. Adopt React with Vite, Radix Themes and Lucide. React owns component state and lifecycle; existing backend/provider contracts remain. Supabase session state is external and subscribed to by React. Async effects invalidate old account/lecture results. Keep browser drawing/narration helpers imperative behind refs, with cleanup on unmount. The newly merged insights chart renderer is retained within a React mount boundary; leaving its route invalidates pending reads and updates.

Alternatives: continue the framework-free module refactor (#19), or use a larger application framework with server rendering. The former does not meet the revised request; the latter adds hosting/runtime complexity to a static app. Vite retains static Vercel output and a local Node API. Components add bundle weight but give reusable, keyboard-accessible dialogs and controls. tldraw is explicitly deferred.
