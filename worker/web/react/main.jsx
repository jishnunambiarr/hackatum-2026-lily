import React from "react";
import { createRoot } from "react-dom/client";
import { Theme } from "@radix-ui/themes";
import "@radix-ui/themes/styles.css";
import "./style.css";
import { App } from "./App.jsx";
import { store } from "../store.js";
import { startAuth } from "../services/auth.js";
createRoot(document.getElementById("root")).render(
  <Theme appearance="dark" accentColor="iris" grayColor="slate" radius="large">
    <App />
  </Theme>,
);
async function initialize() {
  try {
    const response = await fetch("/studio-config.json");
    if (!response.ok) throw Error();
    const { auth, localLibrary } = await response.json();
    if (auth) await startAuth(auth);
    else
      store.set({
        mode: localLibrary ? "local" : "none",
        phase: "ready",
        target: localLibrary
          ? { url: "/teach", headers: { "x-lily-client": "lecture-web" } }
          : null,
      });
  } catch {
    store.set({
      mode: "none",
      phase: "error",
      message: "Could not load account settings. Reload to retry.",
    });
  }
}
initialize();
