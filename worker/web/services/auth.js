// Supabase sign-in, onboarding and session state. Writes everything to the
// store; pages call the exported actions and never touch the auth client.
import { store } from "../store.js";

let client = null;
let config = null;
let session = null;
let userId = null;
let role = null;

function loadClient() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/supabase.js";
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

function target() {
  return {
    url: config.url + "/functions/v1/teach",
    headers: {
      apikey: config.key,
      authorization: "Bearer " + session.access_token,
    },
  };
}

function publish(patch = {}) {
  const user = session?.user ?? null;
  const phase = !user
    ? "signed-out"
    : (patch.phase ?? (role ? "ready" : "onboarding"));
  store.set({
    mode: "supabase",
    client,
    user,
    role: user ? role : null,
    phase,
    target: user && role ? target() : null,
    message: "",
    ...patch,
  });
}

async function loadRole(id) {
  const { data, error } = await client
    .from("profiles")
    .select("role")
    .eq("id", id)
    .maybeSingle();
  if (id !== userId) return;
  if (error || !data)
    return publish({
      phase: "error",
      message:
        "Could not load your account. Refresh to retry, or ask an admin to check your profile.",
    });
  role = data.role;
  publish();
}

export async function startAuth(nextConfig) {
  config = nextConfig;
  store.set({
    mode: "supabase",
    phase: "loading",
    message: "Checking your account…",
  });
  try {
    await loadClient();
  } catch {
    return store.set({
      phase: "error",
      message: "Could not load sign-in settings. Refresh to retry.",
    });
  }
  client = window.supabase.createClient(config.url, config.key, {
    auth: { detectSessionInUrl: false },
  });
  client.auth.onAuthStateChange((event, nextSession) => {
    session = nextSession;
    const nextId = session?.user?.id ?? null;
    const changed = nextId !== userId;
    userId = nextId;
    if (changed) role = null;
    if (nextId && (changed || !role)) {
      publish({ phase: "loading", message: "Loading your account…" });
      // Supabase advises against awaiting other client calls inside this callback.
      setTimeout(() => loadRole(nextId));
    } else publish();
  });
}

export async function signIn(email, password) {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error)
    throw new Error(
      "Could not sign in. Check your email and password and try again.",
    );
}

export async function chooseRole(requested) {
  const id = userId;
  const { data, error } = await client.rpc("choose_role", { requested });
  if (id !== userId) return;
  if (error) {
    // Another tab may have set it already.
    loadRole(id);
    throw new Error(error.message || "Could not save your role.");
  }
  role = data;
  publish();
}

export async function signOut() {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw new Error("Could not sign out. Try again.");
}
