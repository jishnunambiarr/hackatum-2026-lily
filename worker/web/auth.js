const account = document.getElementById("account");
const form = document.getElementById("sign-in");
const status = document.getElementById("account-status");

function loadClient() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/supabase.js";
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

export async function connectAuth(onChange) {
  try {
    const response = await fetch("/auth/config");
    if (!response.ok) throw new Error();
    const config = await response.json();
    if (!config) {
      onChange(
        { url: "/teach", headers: { "x-lily-client": "lecture-web" } },
        false,
      );
      return;
    }

    account.hidden = false;
    status.textContent = "Checking your account…";
    await loadClient();
    const client = window.supabase.createClient(config.url, config.key, {
      auth: { detectSessionInUrl: false },
    });
    const sessionControls = document.getElementById("session");
    const emailLabel = document.getElementById("signed-in-email");
    let userId = null;
    client.auth.onAuthStateChange((event, session) => {
      const user = session?.user;
      const nextId = user?.id ?? null;
      const changed = nextId !== userId;
      userId = nextId;
      form.hidden = Boolean(user);
      sessionControls.hidden = !user;
      emailLabel.textContent = user?.email ?? "";
      if (changed || event === "INITIAL_SESSION")
        status.textContent = user ? "" : "Sign in to ask Lily.";
      onChange(
        user
          ? {
              url: config.url + "/functions/v1/teach",
              headers: {
                apikey: config.key,
                authorization: "Bearer " + session.access_token,
              },
            }
          : null,
        changed,
      );
    });

    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = document.getElementById("sign-in-button");
      const email = document.getElementById("email");
      const password = document.getElementById("password");
      button.disabled = true;
      status.textContent = "Signing in…";
      try {
        const { error } = await client.auth.signInWithPassword({
          email: email.value.trim(),
          password: password.value,
        });
        if (error)
          status.textContent =
            "Could not sign in. Check your email and password and try again.";
        else form.reset();
      } catch {
        status.textContent = "Could not sign in. Try again.";
      } finally {
        password.value = "";
        button.disabled = false;
      }
    };

    const signOut = document.getElementById("sign-out");
    signOut.onclick = async () => {
      signOut.disabled = true;
      try {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) throw error;
      } catch {
        status.textContent = "Could not sign out. Try again.";
      } finally {
        signOut.disabled = false;
      }
    };
  } catch {
    account.hidden = false;
    status.textContent = "Could not load sign-in settings. Refresh to retry.";
  }
}
