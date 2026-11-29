# Split the studio into page modules with shared tokens

**Proposed.** [Issue #14](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/14) · Extends [student navigation](007-student-library-navigation.md) · [Front-end guide](../../worker/web/README.md)

The studio had one HTML file, one stylesheet and a script that held routing, catalog, player and tutor together, so most visual changes touched everything.

The proposal keeps the buildless app and splits it into a persistent shell, one folder per page loaded by a small hash router, a store for account state, a data layer for server calls, and layered stylesheets whose values come from one token file. Lily stays a shell component and borrows the lecture page's player through `attach` and `detach`.

This keeps the behavior from decision 007: signed-out visitors can browse, and sign-in stays in the account menu. Issue #14 listed a separate `#/sign-in` page. It is not added, because that would gate the catalog or duplicate the sign-in form.

A framework would give components and reactive state, at the cost of a build step and a rewrite of working behavior. Revisit if pages need shared components with their own state.
