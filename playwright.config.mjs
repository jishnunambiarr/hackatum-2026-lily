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
  webServer: [18787, 18788].map((port) => ({
    command: "node worker/server.mjs",
    url: "http://127.0.0.1:" + port,
    env: {
      LILY_PORT: String(port),
      OPENAI_API_KEY: "",
      LILY_LIBRARY_DIR: "test-results/library-" + port,
      NEXT_PUBLIC_SUPABASE_URL:
        port === 18788 ? "https://lily-test.supabase.co" : "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
        port === 18788 ? "sb_publishable_test" : "",
    },
  })),
});
