import { expect, test, type Page } from "@playwright/test";
import { buildAdminEventPayload, mockAdminBootstrapRoutes, seedAdminSession } from "./support/adminApi";

const manager = { id: 9, email: "new-host@example.invalid", name: "새 주최자", role: "event_manager" as const, accessToken: "test-token" };

async function emptyOrganizer(page: Page) {
  await seedAdminSession(page, manager);
  await mockAdminBootstrapRoutes({ page, session: manager, events: [] });
  await page.route("**/api/admin/drafts", route => route.fulfill({ json: { drafts: [] } }));
}

test("explicit login ignores a retained session and OAuth failure is retryable", async ({ page }) => {
  await emptyOrganizer(page);
  let privateRequests = 0;
  page.on("request", req => { if (req.url().includes("/api/admin/")) privateRequests++; });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "로그인", exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const path = "/src/lib/supabaseClient.ts";
    const { getSupabaseClient } = await import(/* @vite-ignore */ path);
    getSupabaseClient().auth.signInWithOAuth = async () => ({ data: { provider: "google", url: null }, error: new Error("인증 연결 오류") });
  });
  expect(privateRequests).toBe(0);
  await page.getByRole("button", { name: "Google로 계속하기" }).click();
  await expect(page.getByRole("alert")).toContainText("인증 연결 오류");
  await expect(page.getByRole("button", { name: "Google로 계속하기" })).toBeEnabled();
  expect(privateRequests).toBe(0);
  await expect(page).toHaveURL(/\/login$/);
  for (const [name, href] of [["이용약관", "/terms"], ["개인정보처리방침", "/privacy"]]) {
    await expect(page.getByRole("link", { name, exact: true }).first()).toHaveAttribute("href", href);
  }
});

test("logout failure is visible and preserves the signed-in state", async ({ page }) => {
  await emptyOrganizer(page);
  await page.goto("/organizer");
  await expect(page.getByRole("heading", { name: "내 행사", exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const path = "/src/lib/supabaseClient.ts";
    const { getSupabaseClient } = await import(/* @vite-ignore */ path);
    getSupabaseClient().auth.signOut = async () => ({ error: new Error("network unavailable") });
  });
  await page.getByLabel("프로필 메뉴").click();
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByRole("alert")).toContainText("로그아웃하지 못했습니다");
  await expect(page.getByRole("heading", { name: "내 행사", exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("event-bingo.admin-session.v1"))).not.toBeNull();
});

for (const width of [375, 1280]) {
  test(`organizer logout clears the shared session at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await emptyOrganizer(page);
    await page.route("**/auth/v1/logout*", route => route.fulfill({ status: 204 }));
    await page.goto("/organizer");
    await expect(page.getByRole("heading", { name: "내 행사", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "운영 관리자", exact: true })).toHaveCount(0);
    await page.getByLabel("프로필 메뉴").click();
    await page.getByRole("button", { name: "로그아웃" }).click();
    await expect(page.getByRole("heading", { name: "로그인", exact: true })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("event-bingo.admin-session.v1"))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("event-bingo.supabase.auth.v1"))).toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("read-only event access does not enable owner editing controls", async ({ page }) => {
  await emptyOrganizer(page);
  const event = buildAdminEventPayload({ id: 707, slug: "other-owner", name: "읽기 전용 행사", canEdit: false });
  await page.route("**/api/admin/events/707", route => route.fulfill({ json: { ok: true, event } }));
  await page.goto("/organizer/events/707");
  await expect(page.getByRole("status").filter({ hasText: "읽기 전용 행사입니다" })).toBeVisible();
  await expect(page.getByLabel("행사 이름")).toBeDisabled();
  await expect(page.getByRole("button", { name: "변경사항 저장" })).toBeDisabled();
});
