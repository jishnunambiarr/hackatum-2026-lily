// The lecture catalog and the library filters, shared by the sidebar and the
// library and lecture pages. Filters persist while the app stays open.
import { loadCatalog } from "../data/lectures.js";

let state = {
  items: [],
  loading: true,
  status: "",
  notice: "",
  search: "",
  semester: "all",
  course: "all",
};
const listeners = new Set();
let latest = Promise.resolve();
let loads = 0;

function set(patch) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener(state);
}

export const catalog = {
  get: () => state,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  filter: (patch) => set({ notice: "", ...patch }),
  notify: (notice) => set({ notice }),
  clearFilters: () => set({ search: "", semester: "all", course: "all" }),

  refresh(account) {
    const id = ++loads;
    // Another account's private lectures disappear immediately.
    set({
      items: state.items.filter((item) => !item.remote),
      loading: true,
      status: "Loading lectures…",
    });
    latest = loadCatalog(account).then(
      ({ items, status }) => {
        if (id === loads) set({ items, status, loading: false });
      },
      () => {
        if (id === loads)
          set({
            status: "Could not load the lecture catalog. Refresh to retry.",
            loading: false,
          });
      },
    );
    return latest;
  },
  // Resolves with the items once the newest load has finished.
  async ready() {
    let seen;
    while (seen !== latest) {
      seen = latest;
      await seen;
    }
    return state.items;
  },
};

export function filtered({ items, search, semester, course }) {
  const query = search.trim().toLocaleLowerCase();
  return items.filter(
    (item) =>
      (semester === "all" || item.semester === semester) &&
      (course === "all" || item.course === course) &&
      (item.title + " " + item.course).toLocaleLowerCase().includes(query),
  );
}
