import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:18787";
export default defineConfig({
  testDir: "tests/browser",
  workers: 1,
  use: {
    baseURL,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    },
  },
  webServer: {
    command: "node worker/server.mjs",
    url: baseURL,
    env: {
      LILY_PORT: "18787",
      OPENAI_API_KEY: "",
      LILY_LIBRARY_DIR: "test-results/library",
    },
  },
});
