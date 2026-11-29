import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

test.use({ baseURL: "http://127.0.0.1:18788" });
const supabase = "https://lily-test.supabase.co";
const origin = "http://127.0.0.1:18788";
const clip = fileURLToPath(
  new URL("../fixtures/lecture.webm", import.meta.url),
);
const plan = JSON.parse(
  readFileSync(new URL("../fixtures/teaching-plan-v1.json", import.meta.url)),
);
const authHeaders = {
  "access-control-allow-origin": origin,
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "POST, OPTIONS",
};

test("hosted build supports sign-in, session restoration, tutoring and sign-out", async ({
  page,
}) => {
  let submissions = 0;
  const user = {
    id: "fake-user",
    email: "student@example.test",
    aud: "authenticated",
  };
  const accessToken = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlLXVzZXIifQ.fake";
  await page.route(supabase + "/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: authHeaders });
    if (path === "/auth/v1/token") {
      expect(request.postDataJSON().email).toBe(user.email);
      if (request.postDataJSON().password === "incorrect") {
        return route.fulfill({
          status: 400,
          headers: authHeaders,
          json: {
            code: "invalid_credentials",
            message: "Invalid login credentials",
          },
        });
      }
      return route.fulfill({
        headers: authHeaders,
        json: {
          user,
          access_token: accessToken,
          refresh_token: "fake-refresh",
          token_type: "bearer",
          expires_in: 3600,
        },
      });
    }
    if (path === "/rest/v1/profiles")
      return route.fulfill({
        headers: authHeaders,
        json: [{ role: "student" }],
      });
    if (path === "/rest/v1/lectures")
      return route.fulfill({ headers: authHeaders, json: [] });
    if (path === "/auth/v1/logout")
      return route.fulfill({ status: 204, headers: authHeaders });
    if (path === "/functions/v1/teach") {
      submissions++;
      expect(request.headers().authorization).toBe("Bearer " + accessToken);
      expect(request.headers().apikey).toBe("sb_publishable_test");
      expect(request.postDataJSON()).toMatchObject({
        authorized: true,
        question: "Explain A",
        frame: expect.stringMatching(/^\/9j\//),
      });
      return route.fulfill({ headers: authHeaders, json: { plan } });
    }
    return route.fulfill({
      status: 404,
      headers: authHeaders,
      json: { error: "Unexpected test route" },
    });
  });
  await page.addInitScript(() =>
    Object.defineProperty(window, "speechSynthesis", { value: undefined }),
  );
  const libraryRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/lectures"))
      libraryRequests.push(request.url());
  });
  const pageResponse = await page.goto("/");
  expect(pageResponse.headers()["content-security-policy"]).toContain(
    "https://*.supabase.co",
  );
  const config = await page.request.get("/studio-config.json");
  expect(await config.json()).toEqual({
    auth: { url: supabase, key: "sb_publishable_test" },
    localLibrary: false,
  });
  await expect(
    page.getByRole("navigation", { name: "Lecture library" }),
  ).toBeHidden();
  const ask = page.getByRole("button", { name: "Ask Lily" });
  await page.locator("#file").setInputFiles(clip);
  await page.locator("#grant").check();
  await page.locator("#question").fill("Explain A");
  await expect(ask).toBeDisabled();
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill("incorrect");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("#account-status")).toContainText(
    "Could not sign in",
  );
  await expect(ask).toBeDisabled();
  await page.getByLabel("Password").fill("synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText(user.email)).toBeVisible();
  await page.reload();
  await expect(page.getByText(user.email)).toBeVisible();
  await page.locator("#file").setInputFiles(clip);
  await page.locator("#grant").check();
  await page.locator("#question").fill("Explain A");
  await ask.click();
  await expect(page.locator("#caption")).toHaveText(plan.steps[0].narration);
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(ask).toBeDisabled();
  await expect(page.locator("#caption")).toBeEmpty();
  await expect(page.locator("#grant")).not.toBeChecked();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});
