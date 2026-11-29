// The account menu: sign in, onboarding, signed-in details and sign out.
import { chooseRole, signIn, signOut } from "../services/auth.js";
import { roleNames, store } from "../store.js";

const el = (id) => document.getElementById(id);
const messages = {
  "signed-out": "Sign in to use Lily.",
  onboarding: "Choose how you'll use Lily to continue.",
};

export function startAccount() {
  const status = el("account-status");

  function render(state) {
    const hosted = state.mode === "supabase";
    el("account").hidden = !hosted;
    el("local-account").hidden = hosted;
    if (!hosted) {
      if (state.message) el("local-account").textContent = state.message;
      return;
    }
    el("sign-in").hidden = state.phase !== "signed-out";
    el("session").hidden = !state.user;
    el("onboarding").hidden = state.phase !== "onboarding";
    el("signed-in-email").textContent = state.user?.email ?? "";
    el("signed-in-role").textContent = state.role ? roleNames[state.role] : "";
    status.textContent = state.message || messages[state.phase] || "";
    status.classList.toggle("status-error", state.phase === "error");
  }

  el("sign-in").onsubmit = async (event) => {
    event.preventDefault();
    const button = el("sign-in-button");
    button.disabled = true;
    status.textContent = "Signing in…";
    try {
      await signIn(el("email").value.trim(), el("password").value);
      el("sign-in").reset();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      el("password").value = "";
      button.disabled = false;
    }
  };

  el("onboarding").onsubmit = async (event) => {
    event.preventDefault();
    const requested = event.submitter?.value;
    const buttons = el("onboarding").querySelectorAll("button");
    buttons.forEach((button) => (button.disabled = true));
    status.textContent = "Saving your role…";
    try {
      await chooseRole(requested);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      buttons.forEach((button) => (button.disabled = false));
    }
  };

  el("sign-out").onclick = async () => {
    el("sign-out").disabled = true;
    try {
      await signOut();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      el("sign-out").disabled = false;
    }
  };

  store.subscribe(render);
}
