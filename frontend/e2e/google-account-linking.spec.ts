import { expect, test } from "@playwright/test";
import { mockEmptyBoardBootstrap, mockPublicEventProfile, seedBingoSession } from "./support/bingoApi";

const home = "/event/bingo-networking";
const game = `${home}/bingo`;

test("bridge failure preserves shared Google/admin session without registration fallback", async ({ page }) => {
  await mockPublicEventProfile(page);
  await seedBingoSession(page, { userId: 7, userName: "old", loginId: "OLD" });
  await page.addInitScript(() => sessionStorage.setItem("event-bingo.admin-session.v1", "admin-marker"));
  const legacyRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/auth\/bingo\/(login|register)/.test(request.url())) legacyRequests.push(request.url());
  });
  await page.route("**/api/auth/bingo/google", (route) => route.fulfill({
    status: 409, contentType: "application/json", body: JSON.stringify({ detail: "legacy proof rejected" }),
  }));
  await page.goto(home);
  await expect(page.getByText("legacy proof rejected")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("myID"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("event-bingo.supabase.auth.v1"))).toContain("test-google-token");
  expect(await page.evaluate(() => sessionStorage.getItem("event-bingo.admin-session.v1"))).toBe("admin-marker");
  expect(legacyRequests).toEqual([]);
});

test("direct entry after sign-out cannot load cached participant board", async ({ page }) => {
  await mockPublicEventProfile(page);
  await seedBingoSession(page, { userId: 7, userName: "old", loginId: "OLD" });
  await page.addInitScript(() => sessionStorage.removeItem("event-bingo.supabase.auth.v1"));
  const boards: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/bingo/boards/")) boards.push(request.url()); });
  await page.goto(game);
  await expect(page).toHaveURL(new RegExp(`${home}$`));
  expect(await page.evaluate(() => sessionStorage.getItem("myID"))).toBeNull();
  expect(boards).toEqual([]);
});

test("game uses server participant ID instead of cached ID", async ({ page }) => {
  await mockPublicEventProfile(page);
  await seedBingoSession(page, { userId: 7, userName: "old", loginId: "OLD" });
  await page.route("**/api/auth/bingo/google", (route) => {
    expect(route.request().headers().authorization).toBe("Bearer test-google-token");
    expect(route.request().postDataJSON()).toEqual({ event_slug: "bingo-networking" });
    return route.fulfill({ json: { ok: true, message: "ok", user_id: 8, login_id: "NEW",
      user_name: "new", account_id: 43, is_new_user: false } });
  });
  await mockEmptyBoardBootstrap(page, 8);
  const boards: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/bingo/boards/")) boards.push(request.url()); });
  await page.goto(game);
  await expect(page.getByRole("heading", { name: "이름 설정" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("myID"))).toBe("8");
  expect(boards.length).toBeGreaterThan(0);
  expect(boards.every((url) => url.includes("/8"))).toBe(true);
});

for (const change of ["signout", "switch"] as const) {
  test(`active participant is invalidated on Google ${change}`, async ({ page }) => {
    await mockPublicEventProfile(page);
    await seedBingoSession(page, { userId: 7, userName: "old", loginId: "OLD" });
    await mockEmptyBoardBootstrap(page, 7);
    await page.route("**/auth/v1/logout*", (route) => route.fulfill({ status: 204 }));
    await page.goto(game);
    await expect(page.getByRole("heading", { name: "이름 설정" })).toBeVisible();
    if (change === "switch") {
      await page.route("**/api/auth/bingo/google", (route) => route.fulfill({ json: {
        ok: true, message: "ok", user_id: 8, login_id: "NEW", user_name: "new",
        account_id: 43, is_new_user: false,
      } }));
    }
    await page.evaluate(async (kind) => {
      const path = "/src/lib/supabaseClient.ts";
      const { getSupabaseClient } = await import(/* @vite-ignore */ path);
      const client = getSupabaseClient();
      if (kind === "signout") await client.auth.signOut({ scope: "local" });
      else {
        const { data: { session } } = await client.auth.getSession();
        const next = { ...session, user: { ...session.user, id: "other-google" } };
        await client.auth._saveSession(next);
        await client.auth._notifyAllSubscribers("SIGNED_IN", next);
      }
    }, change);
    await expect(page).toHaveURL(new RegExp(`${home}$`));
    await expect(page.getByRole("heading", { name: "이름 설정" })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("myID")))
      .toBe(change === "signout" ? null : "8");
  });
}

for (const change of ["signout", "switch"] as const) {
  test(`Admin route clears linked participant cache on Google ${change}`, async ({ page }) => {
    await seedBingoSession(page, { userId: 7, userName: "old", loginId: "OLD" });
    await page.route("**/auth/v1/logout*", (route) => route.fulfill({ status: 204 }));
    await page.route("**/api/admin/auth/me", (route) => route.fulfill({
      status: 403, json: { detail: "No organizer access in participant fixture" },
    }));
    await page.goto("/admin");
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("myID"))).toBe("7");
    await page.evaluate(async (kind) => {
      const path = "/src/lib/supabaseClient.ts";
      const { getSupabaseClient } = await import(/* @vite-ignore */ path);
      const client = getSupabaseClient();
      if (kind === "signout") await client.auth.signOut({ scope: "local" });
      else {
        const { data: { session } } = await client.auth.getSession();
        const next = { ...session, user: { ...session.user, id: "other-google" } };
        await client.auth._saveSession(next);
        await client.auth._notifyAllSubscribers("SIGNED_IN", next);
      }
    }, change);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("myID"))).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem("myGoogleUserId"))).toBeNull();
  });
}
