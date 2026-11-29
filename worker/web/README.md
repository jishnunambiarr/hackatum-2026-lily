# Studio front end

Plain ES modules, no framework or bundler. `npm run build` copies this folder to `dist/` for Vercel, and the Node studio serves it directly. Both pick up new files without registration.

```
index.html     App shell: top bar, account menu, sidebar, page outlet, Lily companion
app.js         Entry: reads studio-config.json, starts the shell parts, defines routes
router.js      Hash router, access checks, page mount/unmount, templates
store.js       Shared account state (mode, phase, user, role, tutoring target)
icons.js       The only place icons are defined
components/    Shell parts: account menu, sidebar filters, companion/
services/      Supabase auth, and the lecture catalog with its filters
data/          Every Supabase and server call the pages make
pages/<name>/  page.html (markup), page.js (mount/unmount), page.css (optional)
styles/        tokens.css → base.css → components.css → shell.css
```

## Pages

| Route            | Page                                             | Who                                              |
| ---------------- | ------------------------------------------------ | ------------------------------------------------ |
| `#/library`      | Catalog with search, semester and course filters | Everyone                                         |
| `#/lecture/<id>` | Player. Lily attaches to it                      | Everyone. Private lectures need a signed-in role |
| `#/professor`    | Uploads and your lectures                        | Professors and admins                            |
| `#/admin`        | Users and roles                                  | Admins                                           |

Visitors without access to a page land on the library. If they then sign in with an account that has access, they are taken to the page they asked for. Sign-in and onboarding live in the account menu, available on every page.

## Adding a page

1. Create `pages/<name>/page.html` and `pages/<name>/page.js`. The module exports `mount(root, { params, navigate, focus })` and returns `{ unmount() }`. Optionally export `title`, and `styles` set to `new URL("./page.css", import.meta.url)`.
2. Add one entry to `routes` in `app.js` with a pattern and an `access(state)` check that returns `true` or the path to redirect to. If it needs a link, add it to `#view-links` in `index.html`, with `data-requires` for role-gated links.

A page only queries elements inside its `root`, reads shared state from `store` and `catalog`, and calls `data/` modules for I/O. When the account changes, the router unmounts and remounts the page, so `unmount()` must cancel pending work.

A page with a video can lend it to the tutor: call `companion.attach({ video, ink })` on mount and `companion.detach()` on unmount.

## Styling

- Change colors, spacing, type and radii in `styles/tokens.css`. No other file contains hex colors. Canvas drawing reads tokens through `getComputedStyle`. The demo artwork in `images/` has its own colors.
- Build controls from `styles/components.css`: `.btn` (`-primary`, `-danger`, `-ghost`, `-small`), `.field`, `.input`, `.select`, `.card`, `.card-grid`, `.badge`, `.choice-list`, `.item-list`, `.table`, `.status`, `.empty-state`, `.popover` and `.page-header`.
- Page-specific layout goes in that page's `page.css`.
- Icons come from `icon(name)`, or a `<span data-icon="name"></span>` placeholder in markup. Edit `icons.js` to replace them.
