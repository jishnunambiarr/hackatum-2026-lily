// Hash router. Each route names a page module that exports
//   mount(root, { params, navigate, focus }) -> { unmount() } (may be async)
// and optionally `styles`, a URL of the page's own stylesheet.
// A page only touches DOM inside the root it is given.
import { identity, store } from "./store.js";

let routes = [];
let current = null;
let renders = 0;
// A protected address requested before the account was ready.
let returnTo = null;
const loadedStyles = new Set();

function match(path) {
  for (const route of routes) {
    const found = route.pattern.exec(path);
    if (found) return { route, params: found.groups ?? {} };
  }
  return null;
}

// "#professor" and "#studio" are earlier addresses of the same pages.
function currentPath() {
  const path = location.hash.replace(/^#\/?/, "");
  return "/" + (path === "studio" || path === "" ? "library" : path);
}

function ensureStyles(href) {
  const url = String(href);
  if (loadedStyles.has(url)) return;
  loadedStyles.add(url);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = url;
  document.head.append(link);
}

function redirect(path) {
  location.replace("#" + path);
}

// focus is true when the learner navigated, false on load and account changes.
async function render(focus = false) {
  const state = store.get();
  // Wait for the configuration and the session, so deep links survive a reload.
  if (state.mode === "loading" || state.phase === "loading") return;
  const path = currentPath();
  if (returnTo && state.phase === "ready") {
    const wanted = returnTo;
    returnTo = null;
    if (wanted !== path && match(wanted)?.route.access(state) === true)
      return redirect(wanted);
  }
  const found = match(path);
  if (!found) return redirect("/library");
  const verdict = found.route.access(state);
  if (verdict !== true) {
    if (state.phase !== "ready") returnTo = path;
    return redirect(verdict);
  }

  const key = `${path}|${identity(state)}`;
  if (current?.key === key) return;
  const token = ++renders;
  current?.page?.unmount?.();
  // A fresh root per render: a slow, superseded mount writes into a detached node.
  const root = document.createElement("div");
  root.className = "page";
  current = { key, page: null };
  document.getElementById("main-content").replaceChildren(root);
  document.body.dataset.route = found.route.name;
  document.dispatchEvent(
    new CustomEvent("lily:route", { detail: found.route.name }),
  );

  const module = await found.route.load();
  if (token !== renders) return;
  if (module.styles) ensureStyles(module.styles);
  document.title = module.title ? module.title + " · Lily" : "Lily";
  const page =
    (await module.mount(root, { params: found.params, navigate, focus })) ?? {};
  if (token !== renders) return page.unmount?.();
  current.page = page;
}

export function navigate(hash, { replace = false } = {}) {
  if (location.hash === hash) return;
  if (replace) location.replace(hash);
  else location.hash = hash;
}

export function startRouter(routeList) {
  routes = routeList;
  window.addEventListener("hashchange", () => {
    // The skip link targets the content area and is not a page address.
    if (location.hash !== "#main-content") render(true);
  });
  // Renders again only when the identity changes; the key skips the rest.
  store.subscribe(() => render());
  render();
}

// Clones a page's HTML template. Cached per URL.
const templates = new Map();
export async function loadTemplate(url) {
  const href = String(url);
  if (!templates.has(href))
    templates.set(
      href,
      fetch(href).then((response) => {
        if (!response.ok) throw new Error("Could not load " + href);
        return response.text();
      }),
    );
  const template = document.createElement("template");
  template.innerHTML = await templates.get(href);
  return template.content;
}
