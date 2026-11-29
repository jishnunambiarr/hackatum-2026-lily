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
  webServer: [
    // Build dist before either server is asked to serve the application.
    {
      command: "npm run build && node tests/support/serve-static.mjs",
      url: "http://127.0.0.1:18788",
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "https://lily-test.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
        OPENAI_API_KEY: "synthetic-build-secret",
      },
    },
    {
      command: "node worker/server.mjs",
      url: baseURL,
      env: {
        LILY_PORT: "18787",
        OPENAI_API_KEY: "",
        LILY_LIBRARY_DIR: "test-results/library-18787",
        NEXT_PUBLIC_SUPABASE_URL: "",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      },
    },
  ],
});
