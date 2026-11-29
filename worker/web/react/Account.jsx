import React, { useState } from "react";
import { Popover, Button, TextField, Badge } from "@radix-ui/themes";
import {
  UserRound,
  LogOut,
  ArrowRight,
  GraduationCap,
  Presentation,
} from "lucide-react";
import { useAccount, Status } from "./ui.jsx";
import { signIn, signOut, chooseRole } from "../services/auth.js";
export function Account() {
  const state = useAccount();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Popover.Root>
      <Popover.Trigger>
        <Button className="account-trigger" variant="soft" aria-label="Account">
          <UserRound size={16} />
          <span>{state.user ? "Account" : "Sign in"}</span>
        </Button>
      </Popover.Trigger>
      <Popover.Content className="account-content" width="320" sideOffset={12}>
        <div className="account-heading">
          <img src="/images/lily.png" alt="" />
          <h2>{state.user ? "Your account" : "Welcome to Lily"}</h2>
        </div>
        {state.mode === "supabase" ? (
          <section id="account" aria-label="Lily account">
            {!state.user && state.phase !== "loading" && (
              <form
                id="sign-in"
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const data = new FormData(form);
                  run(async () => {
                    await signIn(
                      data.get("email").trim(),
                      data.get("password"),
                    );
                    form.reset();
                  });
                }}
              >
                <label>
                  Email
                  <TextField.Root
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    placeholder="you@university.edu"
                    required
                  />
                </label>
                <label>
                  Password
                  <TextField.Root
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <Button type="submit" id="sign-in-button" disabled={busy}>
                  Sign in <ArrowRight size={16} />
                </Button>
              </form>
            )}
            {state.user && (
              <div id="session">
                <span id="signed-in-email">{state.user.email}</span>
                <Badge id="signed-in-role">
                  {state.role
                    ? state.role[0].toUpperCase() + state.role.slice(1)
                    : "New account"}
                </Badge>
                <Button
                  variant="soft"
                  color="gray"
                  onClick={() => run(signOut)}
                  disabled={busy}
                >
                  <LogOut size={15} />
                  Sign out
                </Button>
              </div>
            )}
            {state.phase === "onboarding" && (
              <form
                id="onboarding"
                aria-label="Welcome to Lily"
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => chooseRole(e.nativeEvent.submitter.value));
                }}
              >
                <p>How will you use Lily?</p>
                <Button value="student" type="submit" disabled={busy}>
                  <GraduationCap size={16} />
                  I'm a student
                </Button>
                <Button
                  value="professor"
                  variant="soft"
                  type="submit"
                  disabled={busy}
                >
                  <Presentation size={16} />
                  I'm a professor
                </Button>
              </form>
            )}
            <Status id="account-status">{error || state.message}</Status>
          </section>
        ) : (
          <Status>
            {state.message ||
              "Sign-in is available when Supabase is configured."}
          </Status>
        )}
      </Popover.Content>
    </Popover.Root>
  );
}
