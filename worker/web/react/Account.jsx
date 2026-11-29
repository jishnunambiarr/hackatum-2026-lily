import React from "react";
import { Popover, Button, Badge } from "@radix-ui/themes";
import { UserRound, LogOut } from "lucide-react";
import { useAccount, Status } from "./ui.jsx";
import { signOut } from "../services/auth.js";
import { SignInForm, RoleForm, useAction } from "./SignIn.jsx";
export function Account() {
  const state = useAccount();
  const { busy, error, run } = useAction();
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
              <SignInForm busy={busy} run={run} />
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
            {state.phase === "onboarding" && <RoleForm busy={busy} run={run} />}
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
