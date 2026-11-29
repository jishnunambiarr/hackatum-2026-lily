// Sign-in and first-time role choice, shared by the account popover and the
// sign-in page.
import React, { useState } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { ArrowRight, GraduationCap, Presentation } from "lucide-react";
import { signIn, chooseRole } from "../services/auth.js";

export function useAction() {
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
  return { busy, error, run };
}

export function SignInForm({ busy, run }) {
  return (
    <form
      id="sign-in"
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        run(async () => {
          await signIn(data.get("email").trim(), data.get("password"));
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
  );
}

export function RoleForm({ busy, run }) {
  return (
    <form
      id="onboarding"
      aria-label="Welcome to Lily"
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const role = e.nativeEvent.submitter.value;
        run(() => chooseRole(role));
      }}
    >
      <p>How will you use Lily?</p>
      <Button value="student" type="submit" disabled={busy}>
        <GraduationCap size={16} />
        I'm a student
      </Button>
      <Button value="professor" variant="soft" type="submit" disabled={busy}>
        <Presentation size={16} />
        I'm a professor
      </Button>
    </form>
  );
}
