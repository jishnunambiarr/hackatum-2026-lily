// Entry point: reads the studio configuration, starts the shared shell parts
// and routing. Pages live in ./pages/<name>/.
import { startAccount } from "./components/account.js";
import { startCompanion } from "./components/companion/companion.js";
import { startSidebar } from "./components/sidebar.js";
import { fillIcons } from "./icons.js";
import { startRouter } from "./router.js";
import { startAuth } from "./services/auth.js";
import { catalog } from "./services/catalog.js";
import { can, identity, store } from "./store.js";

// To add a page: create pages/<name>/ and add one entry here.
const routes = [
  {
    name: "library",
    pattern: /^\/library$/,
    load: () => import("./pages/library/page.js"),
    access: () => true,
  },
  {
    name: "lecture",
    pattern: /^\/lecture\/(?<id>[^/]+)$/,
    load: () => import("./pages/lecture/page.js"),
    access: () => true,
  },
  {
    name: "professor",
    pattern: /^\/professor$/,
    load: () => import("./pages/professor/page.js"),
    access: (state) => can.upload(state) || "/library",
  },
  {
    name: "admin",
    pattern: /^\/admin$/,
    load: () => import("./pages/admin/page.js"),
    access: (state) => can.admin(state) || "/library",
  },
];

function renderNav(state) {
  const nav = document.getElementById("view-links");
  nav.hidden = !(state.mode === "supabase" && state.phase === "ready");
  for (const link of nav.querySelectorAll("[data-requires]"))
    link.hidden = !can[link.dataset.requires](state);
}

document.addEventListener("lily:route", ({ detail }) => {
  for (const link of document.querySelectorAll("#view-links a"))
    if (link.dataset.route === detail)
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
});

fillIcons(document.body);
let account = "";
// Subscribed before the router, so pages mount against the new account's catalog.
store.subscribe((state) => {
  renderNav(state);
  if (state.mode === "loading" || identity(state) === account) return;
  account = identity(state);
  catalog.refresh(state);
});
startAccount();
startCompanion();
startSidebar();
startRouter(routes);

try {
  const response = await fetch("/studio-config.json");
  if (!response.ok) throw new Error();
  const { auth, localLibrary } = await response.json();
  if (auth) await startAuth(auth);
  else if (localLibrary)
    store.set({
      mode: "local",
      phase: "ready",
      target: { url: "/teach", headers: { "x-lily-client": "lecture-web" } },
    });
  else store.set({ mode: "none", phase: "ready" });
} catch {
  store.set({
    mode: "none",
    phase: "error",
    message: "Could not load account settings. Refresh to retry.",
  });
}
