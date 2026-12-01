import { expect, test } from "@playwright/test";
import {
  seedAdminSession,
  mockAdminBootstrapRoutes,
  buildAdminEventPayload,
} from "./support/adminApi";
const session = {
  id: 1,
  email: "organizer@example.com",
  name: "운영자",
  role: "event_manager" as const,
  accessToken: "test-token",
};

test("OAuth callback restores the requested organizer page", async ({
  page,
}) => {
  await seedAdminSession(page, session);
  await mockAdminBootstrapRoutes({ page, session, events: [] });
  await page.route("**/api/admin/drafts", (route) =>
    route.fulfill({ json: { drafts: [] } }),
  );
  await page.addInitScript(() =>
    sessionStorage.setItem("bingo-organizer-next", "/organizer/new"),
  );
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/organizer\/new$/);
  await expect(page.getByLabel("행사 이름")).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem("bingo-organizer-next")),
  ).toBeNull();
});

test("rejected session hides event settings and permits login again", async ({
  page,
}) => {
  await seedAdminSession(page, session);
  await page.route("**/api/admin/auth/me", (route) =>
    route.fulfill({
      status: 401,
      json: { detail: "관리자 인증이 만료되었거나 유효하지 않습니다." },
    }),
  );
  await page.goto("/organizer/new");
  await expect(page.getByRole("alert")).toContainText("인증이 만료");
  await expect(
    page.getByRole("button", { name: "Google로 계속하기" }),
  ).toBeEnabled();
  await expect(page.getByLabel("행사 이름")).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("event-bingo.admin-session.v1"),
    ),
  ).toBeNull();
});

for (const width of [375, 1280])
  test(`organizer draft, error retry, publish and reload at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      const original = window.scrollTo;
      Object.defineProperty(window, "scrollTo", {
        configurable: true,
        value: (...args: unknown[]) => {
          const calls = JSON.parse(sessionStorage.getItem("test.organizer-scroll") || "[]");
          sessionStorage.setItem("test.organizer-scroll", JSON.stringify([...calls, args]));
          Reflect.apply(original, window, args);
        },
      });
    });
    await seedAdminSession(page, session);
    await mockAdminBootstrapRoutes({ page, session, events: [] });
    let draft: { id: string | undefined; content: Record<string, unknown>; revision: number; published_event_id: null; updated_at: string } | null = null;
    let published: ReturnType<typeof buildAdminEventPayload> & { game_mode?: string; team_size?: number } | null = null;
    let failSave = true;
    let publishes = 0;
    await page.route("**/api/admin/drafts**", async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path.endsWith("/publish")) {
        publishes++;
        const body = req.postDataJSON();
        published = {
          ...buildAdminEventPayload({
            id: 707,
            slug: "renewal-test",
            name: body.name,
            boardSize: body.board_size,
            adminEmail: body.admin_email,
            location: body.location,
            eventTeam: body.event_team,
            startAt: body.start_at,
            endAt: body.end_at,
            keywords: body.keywords,
          }),
          game_mode: body.game_mode,
          team_size: body.team_size,
        };
        if (publishes === 1) {
          // Publication may commit even when the client receives an error.
          await route.fulfill({
            status: 503,
            json: {
              detail: "개설 결과를 확인하지 못했습니다. 다시 시도해주세요.",
            },
          });
          return;
        }
        await route.fulfill({ json: { event_id: 707 } });
        return;
      }
      if (req.method() === "GET") {
        await route.fulfill({
          json: { drafts: draft && !published ? [draft] : [] },
        });
        return;
      }
      if (failSave) {
        failSave = false;
        await route.fulfill({
          status: 503,
          json: { detail: "일시적인 저장 오류" },
        });
        return;
      }
      const data = req.postDataJSON();
      draft = {
        id: path.split("/").pop(),
        content: data.content,
        revision: data.revision + 1,
        published_event_id: null,
        updated_at: new Date().toISOString(),
      };
      await route.fulfill({ json: draft });
    });
    await page.route("**/api/admin/events/707", async (route) => {
      if (route.request().method() === "PUT") {
        published = { ...published, ...route.request().postDataJSON() };
      }
      await route.fulfill({ json: { ok: true, event: published } });
    });
    await page.goto("/organizer/new");
    await page.getByLabel("행사 이름").fill("리뉴얼 테스트");
    await page.getByRole("button", { name: "임시저장", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("일시적인 저장 오류");
    await expect(page.getByLabel("행사 이름")).toHaveValue("리뉴얼 테스트");
    await page.getByRole("button", { name: "임시저장", exact: true }).click();
    await expect(
      page.getByText("임시저장했습니다.", { exact: false }),
    ).toBeVisible();
    await page.getByRole("link", { name: "← 내 행사" }).click();
    await page.getByRole("link", { name: "이어서 작성" }).click();
    await expect(page.getByLabel("행사 이름")).toHaveValue("리뉴얼 테스트");
    await page.getByLabel("운영팀").fill("테스트팀");
    await page.getByLabel("행사 장소").fill("서울");
    await page.getByLabel("시작 시각").fill("2026-12-01T10:00");
    await page.getByLabel("종료 시각").fill("2026-12-01T12:00");
    await page
      .getByLabel("행사 키워드", { exact: true })
      .fill(Array.from({ length: 16 }, (_, i) => `관심사${i}`).join("\n"));
    await page.getByRole("button", { name: /세부 설정/ }).click();
    await page.getByLabel("게임 모드").selectOption("team");
    await page.getByLabel("팀 인원").fill("4");
    const preview = page.locator("aside").filter({ hasText: "참가자 보드 미리보기" });
    await expect(preview.getByRole("heading", { name: "리뉴얼 테스트" })).toBeVisible();
    await expect(preview).toContainText("테스트팀 · 팀전 (4명)");
    await expect(preview).toContainText("관심사15");
    await expect(page.getByRole("button", { name: "참가 화면 미리보기" })).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `/home/ubuntu/.local/state/bingo/home-login-release-20261124/b-settings-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "행사 개설하기" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "개설 결과를 확인하지 못했습니다.",
    );
    expect(await page.evaluate(() => sessionStorage.getItem("test.organizer-scroll"))).toBeNull();
    await expect(page.getByLabel("행사 이름")).toHaveValue("리뉴얼 테스트");
    await page.getByRole("button", { name: "행사 개설하기" }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    await page.getByRole("button", { name: "행사 개설하기" }).click();
    await expect(page).toHaveURL(/organizer\/events\/707\?created=1/);
    await expect(page.getByRole("heading", { name: "리뉴얼 테스트", level: 1, exact: true })).toBeInViewport();
    await expect(page.getByText("행사를 개설했습니다. 아래 참가 링크와 QR 상태를 확인해 주십시오.", { exact: true })).toBeInViewport();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("test.organizer-scroll") || "[]"))).toEqual([
      [{ top: 0, left: 0, behavior: "instant" }],
    ]);
    expect(publishes).toBe(2);
    expect(published.team_size).toBe(4);
    await page.screenshot({ path: test.info().outputPath("created-event-title.png") });
    const renamedEvent = "2026커뮤니티네트워킹".repeat(6);
    await page.getByLabel("행사 이름").fill(renamedEvent);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("리뉴얼 테스트");
    await page.getByRole("button", { name: "변경사항 저장" }).click();
    await expect(page.getByText("변경사항을 저장했습니다.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(renamedEvent);
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("test.organizer-scroll") || "[]").length)).toBe(1);
    await page.reload();
    await expect(page.getByLabel("행사 이름")).toHaveValue(renamedEvent);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(renamedEvent);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: test.info().outputPath("long-event-title.png") });
  });
