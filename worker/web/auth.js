const account = document.getElementById("account");
const form = document.getElementById("sign-in");
const onboarding = document.getElementById("onboarding");
const status = document.getElementById("account-status");
const roleNames = {
  student: "Student",
  professor: "Professor",
  admin: "Admin",
};

function loadClient() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/supabase.js";
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

// Calls onChange(state, identityChanged). state is null until the user may use
// the studio, then { mode: "supabase", target, client, user, role }.
export async function connectAuth(config, onChange) {
  try {
    account.hidden = false;
    status.textContent = "Checking your account…";
    await loadClient();
    const client = window.supabase.createClient(config.url, config.key, {
      auth: { detectSessionInUrl: false },
    });
    const sessionControls = document.getElementById("session");
    const emailLabel = document.getElementById("signed-in-email");
    const roleLabel = document.getElementById("signed-in-role");
    let userId = null;
    let role = null;
    let session = null;

    function publish(changed) {
      const user = session?.user;
      onChange(
        user && role
          ? {
              mode: "supabase",
              client,
              user,
              role,
              target: {
                url: config.url + "/functions/v1/teach",
                headers: {
                  apikey: config.key,
                  authorization: "Bearer " + session.access_token,
                },
              },
            }
          : null,
        changed,
      );
    }

    async function loadRole(id) {
      const { data, error } = await client
        .from("profiles")
        .select("role")
        .eq("id", id)
        .maybeSingle();
      if (id !== userId) return;
      if (error || !data) {
        status.textContent =
          "Could not load your account. Refresh to retry, or ask an admin to check your profile.";
        return;
      }
      role = data.role;
      showRole();
      publish(false);
    }

    function showRole() {
      roleLabel.textContent = role ? roleNames[role] : "";
      onboarding.hidden = Boolean(role) || !userId;
      if (userId && !role)
        status.textContent = "Choose how you'll use Lily to continue.";
      else if (userId) status.textContent = "";
    }

    client.auth.onAuthStateChange((event, nextSession) => {
      session = nextSession;
      const user = session?.user;
      const nextId = user?.id ?? null;
      const changed = nextId !== userId;
      userId = nextId;
      form.hidden = Boolean(user);
      sessionControls.hidden = !user;
      emailLabel.textContent = user?.email ?? "";
      if (changed) {
        role = null;
        roleLabel.textContent = "";
        onboarding.hidden = true;
      }
      if (!user) status.textContent = "Sign in to use Lily.";
      else if (changed || event === "INITIAL_SESSION")
        status.textContent = "Loading your account…";
      publish(changed);
      // Supabase advises against awaiting other client calls inside this callback.
      if (user && (changed || !role)) setTimeout(() => loadRole(nextId));
    });

    onboarding.onsubmit = async (event) => {
      event.preventDefault();
      const requested = event.submitter?.value;
      const buttons = onboarding.querySelectorAll("button");
      buttons.forEach((button) => (button.disabled = true));
      status.textContent = "Saving your role…";
      const id = userId;
      try {
        const { data, error } = await client.rpc("choose_role", { requested });
        if (id !== userId) return;
        if (error) throw error;
        role = data;
        showRole();
        publish(false);
      } catch (error) {
        status.textContent = error.message || "Could not save your role.";
        // Another tab may have set it already.
        if (id === userId) loadRole(id);
      } finally {
        buttons.forEach((button) => (button.disabled = false));
      }
    };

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
