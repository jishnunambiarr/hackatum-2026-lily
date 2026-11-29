// Users and their roles. Admins only.
import { listUsers, setRole } from "../../data/users.js";
import { loadTemplate } from "../../router.js";
import { roleNames, store } from "../../store.js";

export const title = "Users";

export async function mount(root) {
  root.append(await loadTemplate(new URL("./page.html", import.meta.url)));
  const $ = (id) => root.querySelector("#" + id);
  const { client, user } = store.get();
  const status = $("admin-status");
  let active = true;

  async function refresh() {
    let profiles;
    try {
      profiles = await listUsers(client);
    } catch {
      // Only load failures are reported here; role-change results stay visible.
      if (active)
        status.textContent = "Could not load users. Refresh to retry.";
      return;
    }
    if (!active) return;
    $("user-rows").replaceChildren(
      ...profiles.map((profile) => {
        const row = document.createElement("tr");
        const email = document.createElement("td");
        email.textContent = profile.email;
        const cell = document.createElement("td");
        const select = document.createElement("select");
        select.className = "select";
        select.setAttribute("aria-label", "Role for " + profile.email);
        if (!profile.role) select.add(new Option("Not chosen yet", ""));
        for (const [value, label] of Object.entries(roleNames))
          select.add(new Option(label, value));
        select.value = profile.role ?? "";
        select.disabled = profile.id === user.id;
        select.onchange = async () => {
          select.disabled = true;
          try {
            await setRole(client, profile.id, select.value);
            if (active)
              status.textContent = `${profile.email} is now ${roleNames[select.value].toLowerCase()}.`;
          } catch (error) {
            if (active) status.textContent = error.message;
          }
          refresh();
        };
        cell.append(select);
        if (profile.id === user.id) cell.append(" (you)");
        row.append(email, cell);
        return row;
      }),
    );
  }

  refresh();
  return {
    unmount() {
      active = false;
    },
  };
}
