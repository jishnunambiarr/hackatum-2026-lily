import { test, expect } from "@playwright/test";
import { fakeSupabase } from "./fake-supabase.mjs";

test.use({ baseURL: "http://127.0.0.1:18788" });

test("a visitor goes from the landing page through sign-in and role choice to courses", async ({
  page,
}) => {
  await fakeSupabase(page, {
    users: [{ email: "new@example.test", password: "synthetic-password" }],
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).click();
  await page.getByLabel("Email").fill("new@example.test");
  await page.getByLabel("Password").fill("synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "I'm a student" }).click();
  await expect(page).toHaveURL(/#\/courses$/);
  // Signed-in people skip the landing page.
  await page.goto("/#/welcome");
  await expect(page).toHaveURL(/#\/courses$/);
});

test("an unknown address shows a not-found page", async ({ page }) => {
  await fakeSupabase(page, { users: [] });
  await page.goto("/#/nowhere");
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});
