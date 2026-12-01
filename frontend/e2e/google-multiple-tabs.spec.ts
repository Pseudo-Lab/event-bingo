import { expect, test } from "@playwright/test";
import { mockAdminBootstrapRoutes } from "./support/adminApi";
import { mockEmptyBoardBootstrap, mockPublicEventProfile, seedBingoSession } from "./support/bingoApi";

const googleStorageKey = "event-bingo.supabase.auth.v1";
const home = "/event/bingo-networking";
const admin = { id: 1, email: "tester@example.com", name: "Organizer",
  role: "event_manager" as const, accessToken: "test-google-token" };

test("a new independent tab reuses Google login and signout clears both tabs", async ({ page, context }) => {
  // This seeds the old tab-local storage so the migration is covered as well.
  await seedBingoSession(page, { userId: 7, userName: "Participant", loginId: "CODE" });
  await mockPublicEventProfile(page);
  await mockEmptyBoardBootstrap(page, 7);
  await page.goto(`${home}/bingo`);
  await expect(page.getByRole("heading", { name: "이름 설정" })).toBeVisible();

  const other = await context.newPage();
  // No opener, auth seed, participant cache or mocked OAuth login in this tab.
  await mockAdminBootstrapRoutes({ page: other, session: admin, events: [] });
  await other.route("**/api/admin/drafts", route => route.fulfill({ json: { drafts: [] } }));
  const headers: string[] = [];
  other.on("request", request => {
    if (request.url().includes("/api/admin/auth/me")) headers.push(request.headers().authorization);
  });
  await other.goto("/admin");
  await expect(other.getByRole("heading", { name: "내 행사", exact: true })).toBeVisible();
  expect(headers).toContain("Bearer test-google-token");
  expect(await other.evaluate(() => sessionStorage.getItem("myID"))).toBeNull();

  await other.route("**/auth/v1/logout*", route => route.fulfill({ status: 204 }));
  await other.evaluate(async () => {
    const path = "/src/lib/supabaseClient.ts";
    const { getSupabaseClient } = await import(/* @vite-ignore */ path);
    await getSupabaseClient().auth.signOut({ scope: "local" });
  });
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("myID"))).toBeNull();
  await expect(page).toHaveURL(new RegExp(`${home}$`));
  expect(await other.evaluate(key => localStorage.getItem(key), googleStorageKey)).toBeNull();
});

test("a stale legacy tab cannot restore Google login after shared signout", async ({ page, context }) => {
  await seedBingoSession(page, { userId: 7, userName: "Participant", loginId: "CODE" });
  await mockPublicEventProfile(page);
  await page.goto(home);
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), googleStorageKey)).not.toBeNull();
  const oldSession = await page.evaluate(key => localStorage.getItem(key), googleStorageKey);
  await page.route("**/auth/v1/logout*", route => route.fulfill({ status: 204 }));
  await page.evaluate(async () => {
    const path = "/src/lib/supabaseClient.ts";
    const { getSupabaseClient } = await import(/* @vite-ignore */ path);
    await getSupabaseClient().auth.signOut({ scope: "local" });
  });

  const stale = await context.newPage();
  await stale.addInitScript(({ key, value }) => sessionStorage.setItem(key, value!),
    { key: googleStorageKey, value: oldSession });
  let authenticatedRequests = 0;
  stale.on("request", request => {
    if (request.url().includes("/api/admin/auth/me")) authenticatedRequests++;
  });
  await stale.goto("/admin");
  await expect(stale.getByRole("button", { name: "Google로 계속하기" })).toBeVisible();
  expect(authenticatedRequests).toBe(0);
  expect(await stale.evaluate(key => localStorage.getItem(key), googleStorageKey)).toBeNull();
  expect(await stale.evaluate(key => sessionStorage.getItem(key), googleStorageKey)).toBeNull();
});
