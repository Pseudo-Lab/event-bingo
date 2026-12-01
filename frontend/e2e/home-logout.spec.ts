import { expect, test, type Page } from "@playwright/test";

const sessionKey = "event-bingo.supabase.auth.v1";
const adminCacheKey = "event-bingo.admin-session.v1";

type Account = { id: number; email: string; name: string; googleUserId: string; token: string };
const accountA: Account = { id: 9, email: "host-a@example.invalid", name: "A 주최자", googleUserId: "google-user-a", token: "token-a" };
const accountB: Account = { id: 10, email: "host-b@example.invalid", name: "B 주최자", googleUserId: "google-user-b", token: "token-b" };

// Stands in for a completed Google login: the shared session, plus this tab's cached
// organizer and participant identities. It is not an init script, so later navigations
// in the same tab do not seed the caches again.
async function signInAs(page: Page, account: Account, { caches = true } = {}) {
  await page.goto("/terms");
  await page.evaluate(({ account, caches, sessionKey, adminCacheKey }) => {
    localStorage.setItem(sessionKey, JSON.stringify({
      access_token: account.token, refresh_token: "refresh-token", token_type: "bearer",
      expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: account.googleUserId, email: account.email, aud: "authenticated", role: "authenticated" },
    }));
    if (!caches) return;
    sessionStorage.setItem(adminCacheKey, JSON.stringify({
      id: account.id, email: account.email, name: account.name, role: "event_manager", accessToken: account.token,
    }));
    sessionStorage.setItem("myGoogleUserId", account.googleUserId);
    sessionStorage.setItem("myID", "7");
    sessionStorage.setItem("myUserName", account.name);
    sessionStorage.setItem("myLoginId", "CODE");
  }, { account, caches, sessionKey, adminCacheKey });
}

// Answers the private API as whichever account the bearer token belongs to.
async function mockPrivateApi(page: Page, tokens: string[] = []) {
  await page.route("**/api/admin/auth/me", (route) => {
    const token = route.request().headers().authorization ?? "";
    tokens.push(token);
    const account = [accountA, accountB].find((item) => token === `Bearer ${item.token}`);
    if (!account) return route.fulfill({ status: 401, json: { detail: "로그인이 필요합니다." } });
    return route.fulfill({ json: { ok: true, message: "ok",
      admin: { id: account.id, email: account.email, name: account.name, role: "event_manager" } } });
  });
  await page.route("**/api/admin/events", (route) => route.fulfill({ json: { ok: true, message: "ok", events: [] } }));
  await page.route("**/api/admin/drafts", (route) => route.fulfill({ json: { drafts: [] } }));
}

const readStorage = (page: Page) => page.evaluate(({ sessionKey, adminCacheKey }) => ({
  session: localStorage.getItem(sessionKey),
  adminCache: sessionStorage.getItem(adminCacheKey),
  participantId: sessionStorage.getItem("myID"),
  participantGoogleId: sessionStorage.getItem("myGoogleUserId"),
}), { sessionKey, adminCacheKey });

const mainMenu = (page: Page) => page.getByRole("navigation", { name: "주 메뉴" });
const loginLink = (page: Page) => mainMenu(page).getByRole("link", { name: "로그인", exact: true });
const logoutButton = (page: Page) => mainMenu(page).getByRole("button", { name: "로그아웃" });

for (const width of [375, 1280]) {
  test(`home offers logout only when signed in and clears the session at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(loginLink(page)).toBeVisible();
    await expect(logoutButton(page)).toHaveCount(0);

    await signInAs(page, accountA);
    await page.route("**/auth/v1/logout*", (route) => route.fulfill({ status: 204 }));
    await page.goto("/");
    await expect(logoutButton(page)).toBeVisible();
    await expect(loginLink(page)).toHaveCount(0);
    await expect(mainMenu(page).getByRole("link", { name: "행사 관리", exact: true })).toBeVisible();

    // Reachable by touch, inside the viewport, and not covering the brand or another menu item.
    const layout = await logoutButton(page).evaluate((button) => {
      const own = button.getBoundingClientRect();
      const covered = [...document.querySelectorAll(".renewal-topbar a")].filter((link) => {
        const other = link.getBoundingClientRect();
        return other.width > 0 && own.left < other.right && other.left < own.right &&
          own.top < other.bottom && other.top < own.bottom;
      }).length;
      return { height: own.height, right: own.right, covered,
        fitsWidth: document.documentElement.scrollWidth <= innerWidth };
    });
    expect(layout.height).toBeGreaterThanOrEqual(44);
    expect(layout.right).toBeLessThanOrEqual(width);
    expect(layout.covered).toBe(0);
    expect(layout.fitsWidth).toBe(true);

    await logoutButton(page).click();
    await expect(loginLink(page)).toBeVisible();
    await expect(logoutButton(page)).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    expect(await readStorage(page)).toEqual({
      session: null, adminCache: null, participantId: null, participantGoogleId: null,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test(`home logout failure keeps the session and can be retried at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signInAs(page, accountA);
    let failing = true;
    let logoutRequests = 0;
    await page.route("**/auth/v1/logout*", (route) => {
      logoutRequests += 1;
      return failing ? route.abort("failed") : route.fulfill({ status: 204 });
    });
    await page.goto("/");
    await expect(logoutButton(page)).toBeVisible();

    // The top bar is sticky, so logout is still reachable after scrolling down.
    await page.evaluate(() => window.scrollTo(0, 700));
    await logoutButton(page).click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("로그아웃하지 못했습니다");
    await expect(alert).toBeInViewport();
    await expect(logoutButton(page)).toBeEnabled();
    await expect(loginLink(page)).toHaveCount(0);
    const kept = await readStorage(page);
    expect(kept.session).toContain(accountA.token);
    expect(kept.adminCache).toContain(accountA.email);
    expect(kept.participantId).toBe("7");
    expect(kept.participantGoogleId).toBe(accountA.googleUserId);

    // A reload still finds the same signed-in session.
    await page.reload();
    await expect(logoutButton(page)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);

    failing = false;
    await logoutButton(page).click();
    await expect(loginLink(page)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await readStorage(page)).toEqual({
      session: null, adminCache: null, participantId: null, participantGoogleId: null,
    });
    expect(logoutRequests).toBe(2);
  });
}

test("home logout signs out the other open tabs", async ({ page, context }) => {
  await signInAs(page, accountA);
  await page.route("**/auth/v1/logout*", (route) => route.fulfill({ status: 204 }));
  await page.goto("/");
  await expect(logoutButton(page)).toBeVisible();

  const organizerTab = await context.newPage();
  await mockPrivateApi(organizerTab);
  await organizerTab.goto("/organizer");
  await expect(organizerTab.getByRole("heading", { name: "내 행사", exact: true })).toBeVisible();

  const homeTab = await context.newPage();
  await signInAs(homeTab, accountA);
  await homeTab.goto("/");
  await expect(logoutButton(homeTab)).toBeVisible();

  await logoutButton(page).click();
  await expect(loginLink(page)).toBeVisible();

  await expect(organizerTab.getByRole("heading", { name: "로그인", exact: true })).toBeVisible();
  expect(await organizerTab.evaluate((key) => sessionStorage.getItem(key), adminCacheKey)).toBeNull();
  await expect(loginLink(homeTab)).toBeVisible();
  await expect(logoutButton(homeTab)).toHaveCount(0);
  await expect.poll(() => homeTab.evaluate(() => sessionStorage.getItem("myID"))).toBeNull();
});

test("the next account does not inherit the previous account after home logout", async ({ page }) => {
  const tokens: string[] = [];
  await mockPrivateApi(page, tokens);
  await page.route("**/api/admin/members", (route) => route.fulfill({ json: { ok: true, message: "ok", members: [] } }));
  await page.route("**/api/admin/event-manager-requests", (route) =>
    route.fulfill({ json: { ok: true, message: "ok", requests: [], pending_count: 0 } }));
  await page.route("**/auth/v1/logout*", (route) => route.fulfill({ status: 204 }));

  await signInAs(page, accountA);
  await page.goto("/");
  await logoutButton(page).click();
  await expect(loginLink(page)).toBeVisible();
  expect(tokens).toEqual([]);

  // Another account signs in on the same tab and opens the admin console directly.
  // That screen reuses a cached identity when one is left behind, and no organizer
  // screen is visited in between to clear it.
  await signInAs(page, accountB, { caches: false });
  await page.goto("/admin/events");
  await expect(page.getByText(accountB.email)).toBeVisible();
  await expect(page.getByText(accountA.email)).toHaveCount(0);
  expect(tokens.length).toBeGreaterThan(0);
  expect(tokens.every((token) => token === `Bearer ${accountB.token}`)).toBe(true);
  const after = await readStorage(page);
  expect(after.adminCache).toContain(accountB.email);
  expect(after.adminCache).not.toContain(accountA.email);
  expect(after.participantId).toBeNull();
});
