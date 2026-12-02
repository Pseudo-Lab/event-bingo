import { expect, test, type Page } from "@playwright/test";
import { buildBoardData, mockPublicEventProfile } from "./support/bingoApi";

const sessionKey = "event-bingo.supabase.auth.v1";
const eventA = "bingo-networking";
const eventB = "second-event";
const gamePath = (eventSlug: string) => `/event/${eventSlug}/bingo`;

type Account = {
  googleUserId: string; token: string; email: string; userId: number;
  /** Name on the Google profile; empty when Google provides none. */
  googleName: string;
  /** Name kept on a participant record from before Google login. */
  memberName?: string;
};
const named: Account = { googleUserId: "google-named", token: "token-named",
  email: "mail-prefix@example.invalid", userId: 7, googleName: "김구글" };
const otherNamed: Account = { googleUserId: "google-other", token: "token-other",
  email: "other-prefix@example.invalid", userId: 8, googleName: "박다른" };
const nameless: Account = { googleUserId: "google-nameless", token: "token-nameless",
  email: "nameless-prefix@example.invalid", userId: 9, googleName: "" };

const sessionFor = (account: Account) => ({
  access_token: account.token, refresh_token: "refresh-token", token_type: "bearer",
  expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: account.googleUserId, email: account.email, aud: "authenticated", role: "authenticated",
    app_metadata: { provider: "google" },
    user_metadata: account.googleName ? { full_name: account.googleName, name: account.googleName } : {} },
});

// Stands in for a completed Google login that already reached an event in this tab.
async function signInAs(page: Page, account: Account) {
  await page.goto("/terms");
  await page.evaluate(({ sessionKey, session, userId }) => {
    localStorage.setItem(sessionKey, JSON.stringify(session));
    sessionStorage.setItem("myGoogleUserId", session.user.id);
    sessionStorage.setItem("myID", String(userId));
    sessionStorage.setItem("myUserName", "");
    sessionStorage.setItem("myLoginId", "CODE");
  }, { sessionKey, session: sessionFor(account), userId: account.userId });
}

// The same shared-session change another tab makes when a different Google account signs in.
async function switchGoogleAccount(page: Page, account: Account) {
  await page.evaluate(async (next) => {
    const path = "/src/lib/supabaseClient.ts";
    const { getSupabaseClient } = await import(/* @vite-ignore */ path);
    const client = getSupabaseClient();
    await client.auth._saveSession(next);
    await client.auth._notifyAllSubscribers("SIGNED_IN", next);
  }, sessionFor(account));
}

type NameRequest = { user_id: number; event_slug: string; display_name: string };

// A small participant server: event names are stored per participant and event ("userId:eventSlug").
// A null name is a board that was saved without one.
async function mockParticipantApi(page: Page, accounts: Account[], boards: Record<string, string | null> = {}) {
  const server = {
    boards: new Map(Object.entries(boards)),
    created: [] as NameRequest[],
    renamed: [] as NameRequest[],
    profileWrites: [] as string[],
  };
  const accountOf = (authorization = "") => accounts.find((item) => authorization === `Bearer ${item.token}`);

  await page.route("**/api/auth/bingo/google", (route) => {
    const account = accountOf(route.request().headers().authorization);
    if (!account) return route.fulfill({ status: 401, json: { detail: "로그인이 필요합니다." } });
    return route.fulfill({ json: { ok: true, message: "ok", user_id: account.userId,
      login_id: `CODE${account.userId}`, user_name: account.memberName ?? null, user_email: account.email,
      account_id: 40 + account.userId, is_new_user: false } });
  });
  await page.route(/\/api\/bingo\/boards\/state\/\d+/, (route) => {
    const url = new URL(route.request().url());
    const userId = Number(url.pathname.split("/").pop());
    const key = `${userId}:${url.searchParams.get("event_slug")}`;
    const board = server.boards.has(key)
      ? { ok: true, message: "ok", user_id: userId, display_name: server.boards.get(key),
          board_data: buildBoardData({ selectedValues: ["키워드 1", "키워드 2", "키워드 3"] }),
          bingo_count: 0, user_interaction_count: 0 }
      : { ok: true, message: "ok", user_id: userId, board_data: null };
    return route.fulfill({ json: { ok: true, message: "ok", board, interactions: [] } });
  });
  await page.route("**/api/bingo/boards", (route) => {
    const { user_id, event_slug, display_name } = route.request().postDataJSON() as NameRequest;
    server.created.push({ user_id, event_slug, display_name });
    server.boards.set(`${user_id}:${event_slug}`, display_name);
    return route.fulfill({ json: { ok: true, message: "ok", user_id, display_name } });
  });
  await page.route("**/api/auth/bingo/display-name", (route) => {
    const body = route.request().postDataJSON() as NameRequest;
    server.renamed.push(body);
    server.boards.set(`${body.user_id}:${body.event_slug}`, body.display_name);
    return route.fulfill({ json: { ok: true, message: "ok", display_name: body.display_name } });
  });
  // The account profile lives in Supabase. Reading it succeeds here, so a write is never
  // skipped only because the profile could not be read first.
  await page.route("**/auth/v1/user", (route) => {
    const request = route.request();
    if (request.method() !== "GET") server.profileWrites.push(`${request.method()} ${request.postData() ?? ""}`);
    const account = accountOf(request.headers().authorization);
    return route.fulfill({ json: account ? sessionFor(account).user : {} });
  });
  return server;
}

const nameHeading = (page: Page) => page.getByRole("heading", { name: "이름 설정" });
const nameInput = (page: Page) => page.getByPlaceholder("이름을 입력하세요");
const shownName = (page: Page) => page.locator(".bingo-hero__identity");

async function finishKeywordSetup(page: Page) {
  await expect(page.getByRole("heading", { name: "관심사 선택" })).toBeVisible();
  for (const keyword of ["키워드 1", "키워드 2", "키워드 3"]) {
    await page.getByRole("button", { name: new RegExp(`^${keyword}$`) }).click();
  }
  await page.getByRole("button", { name: "빙고 시작하기" }).click();
  await expect(page.getByLabel("상대방 이름 검색")).toBeVisible();
}

for (const memberName of [undefined, "예전 회원 이름"]) {
  test(`a first visit to an event offers the Google profile name (${memberName ? "linked earlier record" : "new participant"})`, async ({ page }) => {
    const account = { ...named, memberName };
    const server = await mockParticipantApi(page, [account]);
    await mockPublicEventProfile(page, eventA);
    await signInAs(page, account);

    await page.goto(gamePath(eventA));
    await expect(nameHeading(page)).toBeVisible();
    await expect(nameInput(page)).toHaveValue("김구글");
    await expect(page.getByRole("button", { name: "다음" })).toBeEnabled();
    expect(server.created).toEqual([]);
    expect(server.profileWrites).toEqual([]);
  });
}

test("a Google profile without a name leaves the input empty instead of using the email", async ({ page }) => {
  await mockParticipantApi(page, [nameless]);
  await mockPublicEventProfile(page, eventA);
  await signInAs(page, nameless);

  await page.goto(gamePath(eventA));
  await expect(nameHeading(page)).toBeVisible();
  await expect(nameInput(page)).toHaveValue("");
  await expect(page.getByRole("button", { name: "다음" })).toBeDisabled();

  await nameInput(page).fill("직접 입력");
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByRole("heading", { name: "관심사 선택" })).toBeVisible();
});

test("a name edited in one event is saved to that event only", async ({ page }) => {
  const server = await mockParticipantApi(page, [named], { [`7:${eventA}`]: "A행사 이름" });
  await mockPublicEventProfile(page, eventA);
  await mockPublicEventProfile(page, eventB);
  await signInAs(page, named);

  // The name already saved for event A is shown as is, not replaced by the Google name.
  await page.goto(gamePath(eventA));
  await expect(shownName(page)).toContainText("A행사 이름");
  await expect(nameHeading(page)).toHaveCount(0);

  // A new event starts from the Google name, not from the name used in event A.
  await page.goto(gamePath(eventB));
  await expect(nameHeading(page)).toBeVisible();
  await expect(nameInput(page)).toHaveValue("김구글");
  await nameInput(page).fill("B행사 닉네임");
  await page.getByRole("button", { name: "다음" }).click();
  await finishKeywordSetup(page);
  await expect(shownName(page)).toContainText("B행사 닉네임");

  await page.goto(gamePath(eventA));
  await expect(shownName(page)).toContainText("A행사 이름");
  await expect(nameHeading(page)).toHaveCount(0);

  expect(server.created).toEqual([{ user_id: 7, event_slug: eventB, display_name: "B행사 닉네임" }]);
  expect(server.renamed).toEqual([]);
  expect(server.boards.get(`7:${eventA}`)).toBe("A행사 이름");
  expect(server.profileWrites).toEqual([]);
});

for (const account of [named, nameless]) {
  test(`an existing board without a saved name offers ${account.googleName ? "the Google name" : "an empty input"}`, async ({ page }) => {
    const member = { ...account, memberName: "예전 회원 이름" };
    const server = await mockParticipantApi(page, [member], { [`${member.userId}:${eventA}`]: null });
    await mockPublicEventProfile(page, eventA);
    await signInAs(page, member);

    await page.goto(gamePath(eventA));
    await expect(nameHeading(page)).toBeVisible();
    await expect(nameInput(page)).toHaveValue(member.googleName);
    const save = page.getByRole("button", { name: "저장" });
    if (!member.googleName) {
      await expect(save).toBeDisabled();
      await nameInput(page).fill("직접 입력");
    }
    await save.click();

    const savedName = member.googleName || "직접 입력";
    await expect(shownName(page)).toContainText(savedName);
    expect(server.renamed).toEqual([{ user_id: member.userId, event_slug: eventA, display_name: savedName }]);
    expect(server.created).toEqual([]);
    expect(server.profileWrites).toEqual([]);
  });
}

for (const next of [otherNamed, nameless]) {
  test(`after switching accounts the default follows ${next.googleName ? "the new Google name" : "a profile without a name"}`, async ({ page }) => {
    const server = await mockParticipantApi(page, [named, otherNamed, nameless]);
    await mockPublicEventProfile(page, eventA);
    await signInAs(page, named);

    await page.goto(gamePath(eventA));
    await expect(nameInput(page)).toHaveValue("김구글");
    await nameInput(page).fill("앞 계정이 고친 이름");
    await page.getByRole("button", { name: "다음" }).click();
    await expect(page.getByRole("heading", { name: "관심사 선택" })).toBeVisible();

    await switchGoogleAccount(page, next);
    await expect(nameHeading(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("myID"))).toBe(String(next.userId));
    await expect(nameInput(page)).toHaveValue(next.googleName);
    expect(server.created).toEqual([]);
    expect(server.profileWrites).toEqual([]);
  });
}

test("a test login keeps its stored name as the default", async ({ page }) => {
  await mockPublicEventProfile(page, eventA);
  await page.goto("/terms");
  await page.evaluate(() => {
    sessionStorage.setItem("bingo.mockApiMode", "true");
    sessionStorage.setItem("myID", "1");
    sessionStorage.setItem("myUserName", "테스트 민트");
    sessionStorage.setItem("myLoginId", "MINT01");
  });

  await page.goto(gamePath(eventA));
  await expect(nameHeading(page)).toBeVisible();
  await expect(nameInput(page)).toHaveValue("테스트 민트");
});

for (const width of [375, 1280]) {
 for (const entry of ["home", "game"] as const) {
  test(`${entry} event entry waits for the signed-in participant before showing a page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockParticipantApi(page, [named]);
    await mockPublicEventProfile(page, eventA);
    await signInAs(page, named);
    if (entry === "game") await page.evaluate(() => sessionStorage.clear());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let requested!: () => void;
    const requestSeen = new Promise<void>((resolve) => { requested = resolve; });
    await page.route("**/api/auth/bingo/google", async (route) => {
      requested();
      await gate;
      await route.fallback();
    });
    await page.goto(entry === "home" ? `/event/${eventA}` : gamePath(eventA));
    await requestSeen;
    try {
      await expect(page.locator(".login-page")).toHaveCount(0);
      if (entry === "game") await expect(page).toHaveURL(new RegExp(`${gamePath(eventA)}$`));
    } finally {
      release();
    }
    await expect(nameHeading(page)).toBeVisible();
    await expect(nameInput(page)).toHaveValue("김구글");
    await expect(page).toHaveURL(new RegExp(`${gamePath(eventA)}$`));
    await page.reload();
    await expect(nameHeading(page)).toBeVisible();
    await expect(page.locator(".login-page")).toHaveCount(0);
  });
}
}

test("changing the entry language keeps the restored participant card mounted", async ({ page }) => {
  const account = { ...named, memberName: "저장된 이름" };
  await mockParticipantApi(page, [account]);
  await mockPublicEventProfile(page, eventA);
  await signInAs(page, account);
  let bridgeRequests = 0;
  await page.route("**/api/auth/bingo/google", async (route) => {
    bridgeRequests += 1;
    await route.fallback();
  });
  await page.goto(`/event/${eventA}`);
  await expect(page.getByRole("heading", { name: "저장된 이름" })).toBeVisible();
  const card = await page.locator(".login-session").elementHandle();
  expect(card).not.toBeNull();
  const restoredRequests = bridgeRequests;
  expect(restoredRequests).toBeGreaterThan(0);
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("button", { name: "English", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await card!.evaluate((element) => element.isConnected)).toBe(true);
  expect(bridgeRequests).toBe(restoredRequests);
  await page.getByRole("button", { name: "한국어", exact: true }).click();
  await expect(page.getByRole("button", { name: "한국어", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await card!.evaluate((element) => element.isConnected)).toBe(true);
  expect(bridgeRequests).toBe(restoredRequests);
});
