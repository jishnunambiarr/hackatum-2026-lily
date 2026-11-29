// The one piece of state pages share: who is using the studio and how.
//
// mode:  "loading" until studio-config.json is read, then
//        "supabase" (accounts and roles), "local" (Node studio, no accounts)
//        or "none" (static build without Supabase: local videos only).
// phase: "loading" | "signed-out" | "onboarding" | "ready" | "error".
// target: where Ask sends tutoring requests, or null when tutoring is off.
let state = {
  mode: "loading",
  phase: "loading",
  message: "",
  notice: "",
  client: null,
  user: null,
  role: null,
  target: null,
};
const listeners = new Set();

export const store = {
  get: () => state,
  set(patch) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

// Changes when the person, their role or their sign-in phase changes, but not
// on token refreshes. The router remounts the current page when it changes.
export const identity = (s) =>
  `${s.mode}:${s.phase}:${s.user?.id ?? ""}:${s.role ?? ""}`;

export const can = {
  upload: (s) =>
    s.mode === "supabase" &&
    s.phase === "ready" &&
    ["professor", "admin"].includes(s.role),
  admin: (s) =>
    s.mode === "supabase" && s.phase === "ready" && s.role === "admin",
};

export const roleNames = {
  student: "Student",
  professor: "Professor",
  admin: "Admin",
};
