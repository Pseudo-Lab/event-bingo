import { expect, test, type Frame, type Page } from "@playwright/test";
import QRCode from "qrcode";
import {
  buildAdminEventPayload,
  mockAdminBootstrapRoutes,
  seedAdminSession,
} from "./support/adminApi";
import { mockPublicEventProfile } from "./support/bingoApi";

const EVENT_SLUG = "bingo-networking";
const EVENT_TITLE = "Bingo Networking Event";
const PROJECTOR_PATH = `/event/${EVENT_SLUG}/projector`;
const JOIN_PATH = `/event/${EVENT_SLUG}`;
const QR_ALT = `${EVENT_TITLE} 참가 QR 코드`;
const PROJECTOR_LINK_NAME = "현장 안내 화면 열기";
const MOTION_SRC = "/motion/bingo-home-motion.html";
const MOTION_TITLE = "빙고 사용법 모션그래픽";

type GraphicState = {
  mode: string;
  peer: number;
  mine: number[];
  stage?: number;
  time?: number;
};

type GraphicWindow = Window & {
  filmReady?: boolean;
  filmDuration?: number;
  renderFrame?: (time: number) => void;
  visibleState?: GraphicState;
};

const ORGANIZER_SESSION = {
  id: 1,
  email: "organizer@example.com",
  name: "운영자",
  role: "event_manager" as const,
  accessToken: "test-token",
};

const buildPublicEventResponse = (slug = EVENT_SLUG, name = EVENT_TITLE) => ({
  ok: true,
  message: "공개 이벤트 설정을 불러왔습니다.",
  event: {
    id: 101,
    slug,
    name,
    location: "서울 컨벤션 센터",
    event_team: "행사 운영팀",
    start_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    end_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    board_size: 5,
    bingo_mission_count: 3,
    restrict_before_start: false,
    english_support_enabled: false,
    keywords: Array.from({ length: 25 }, (_, index) => `키워드 ${index + 1}`),
    keyword_translations: {},
  },
});

const decodeSvgDataUri = (dataUri: string) => {
  const commaIndex = dataUri.indexOf(",");
  if (commaIndex === -1) {
    throw new Error("Invalid SVG data URI");
  }
  const header = dataUri.slice(0, commaIndex);
  const payload = dataUri.slice(commaIndex + 1);
  return header.includes(";base64")
    ? atob(payload)
    : decodeURIComponent(payload);
};

const extractQrDataPath = (svg: string) => {
  const match = svg.match(/<path[^>]*\bstroke="[^"]+"[^>]*\bd="([^"]+)"/);
  if (!match?.[1]) {
    throw new Error("Could not locate QR data path in SVG");
  }
  return match[1];
};

const installFullscreenMock = async (page: Page, mode: "allow" | "reject") => {
  await page.addInitScript((behavior: "allow" | "reject") => {
    let currentElement: Element | null = null;
    const setFullscreenElement = (element: Element | null) => {
      currentElement = element;
    };

    Object.defineProperty(document, "fullscreenEnabled", {
      configurable: true,
      get: () => true,
    });
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => currentElement,
    });

    Object.defineProperty(Element.prototype, "requestFullscreen", {
      configurable: true,
      writable: true,
      value(this: Element) {
        if (behavior === "reject") {
          return Promise.reject(
            new DOMException("Fullscreen permission denied", "NotAllowedError"),
          );
        }
        setFullscreenElement(this);
        this.dispatchEvent(new Event("fullscreenchange", { bubbles: true }));
        return Promise.resolve();
      },
    });

    Object.defineProperty(Document.prototype, "exitFullscreen", {
      configurable: true,
      writable: true,
      value() {
        const previous = currentElement;
        setFullscreenElement(null);
        (previous ?? document).dispatchEvent(
          new Event("fullscreenchange", { bubbles: true }),
        );
        return Promise.resolve();
      },
    });
  }, mode);
};

const getMotionIframe = (page: Page) =>
  page.locator(`iframe[title="${MOTION_TITLE}"]`);

const waitForMotionFrame = async (page: Page) => {
  const motionIframe = getMotionIframe(page);
  await expect(motionIframe).toBeVisible();
  await expect(motionIframe).toHaveAttribute("src", MOTION_SRC);

  let contentFrame: Frame | null = null;
  await expect
    .poll(async () => {
      const handle = await motionIframe.elementHandle();
      if (!handle) return false;
      try {
        contentFrame = await handle.contentFrame();
        if (!contentFrame) return false;
        return await contentFrame.evaluate(() =>
          Boolean((window as GraphicWindow).filmReady),
        );
      } catch {
        return false;
      } finally {
        await handle.dispose();
      }
    })
    .toBe(true);

  if (!contentFrame) {
    throw new Error("Motion iframe content frame was not ready");
  }
  return { motionIframe, contentFrame };
};

const expectNoVisibleJoinUrl = async (page: Page) => {
  await expect(
    page.getByRole("link", { name: "참가 페이지 주소" }),
  ).toHaveCount(0);
  await expect(page.locator(".event-projector a")).toHaveCount(0);
  const projectorRoot = page.locator("section.event-projector");
  await expect(projectorRoot).not.toContainText(JOIN_PATH);
  await expect(projectorRoot).not.toContainText(/https?:\/\//);
};

const inspectMotionFrameBounds = async (
  contentFrame: Frame,
  times: readonly number[],
) =>
  contentFrame.evaluate((sampleTimes) => {
    const film = window as GraphicWindow;
    const ids = [
      "select-panel",
      "my-card",
      "partner-card",
      "finale-copy",
      "finale-node-0",
      "finale-node-1",
    ];
    return sampleTimes.map((time) => {
      film.renderFrame?.(time);
      const clipped: string[] = [];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) continue;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || Number(style.opacity) < 0.9) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (
          rect.left < -1 ||
          rect.right > innerWidth + 1 ||
          rect.top < -1 ||
          rect.bottom > innerHeight + 1
        ) {
          clipped.push(id);
        }
      }
      return {
        time,
        clipped,
        overflow:
          document.documentElement.scrollWidth > innerWidth ||
          document.documentElement.scrollHeight > innerHeight,
      };
    });
  }, [...times]);

test("projector ready state renders event title, motion iframe, SVG QR from JOIN_PATH without URL text, and no admin navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const adminRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/admin/")) {
      adminRequests.push(request.url());
    }
  });

  await mockPublicEventProfile(page, EVENT_SLUG);
  await page.goto(PROJECTOR_PATH);

  await expect(
    page.getByRole("heading", { level: 1, name: EVENT_TITLE, exact: true }),
  ).toBeVisible();
  await expect(page.getByText("스캔하고 행사에 참여하세요")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "참가 순서" }),
  ).toBeVisible();

  const qrImage = page.getByRole("img", { name: QR_ALT });
  await expect(qrImage).toBeVisible();
  await expect(qrImage).toHaveAttribute("src", /^data:image\/svg\+xml/);
  await expect
    .poll(() =>
      qrImage.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    )
    .toBe(true);

  await expectNoVisibleJoinUrl(page);

  const pageUrl = new URL(page.url());
  const resolvedJoinUrl = new URL(JOIN_PATH, page.url());
  expect(resolvedJoinUrl.origin).toBe(pageUrl.origin);
  expect(resolvedJoinUrl.pathname).toBe(JOIN_PATH);
  expect(resolvedJoinUrl.pathname).not.toContain("/projector");

  const qrSrc = await qrImage.getAttribute("src");
  expect(qrSrc).toMatch(/^data:image\/svg\+xml/);
  const renderedQrPath = extractQrDataPath(decodeSvgDataUri(qrSrc ?? ""));
  const expectedJoinQrPath = extractQrDataPath(
    await QRCode.toString(resolvedJoinUrl.href, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 4,
    }),
  );
  const projectorUrlQrPath = extractQrDataPath(
    await QRCode.toString(pageUrl.href, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 4,
    }),
  );
  expect(renderedQrPath).toBe(expectedJoinQrPath);
  expect(renderedQrPath).not.toBe(projectorUrlQrPath);

  const { motionIframe, contentFrame } = await waitForMotionFrame(page);
  const initialQrBox = await qrImage.boundingBox();
  const initialMotionBox = await motionIframe.boundingBox();
  expect(initialQrBox).not.toBeNull();
  expect(initialMotionBox).not.toBeNull();
  if (!initialQrBox || !initialMotionBox) {
    throw new Error("Expected initial QR and motion bounding boxes");
  }
  expect(initialMotionBox.x + initialMotionBox.width).toBeLessThanOrEqual(
    initialQrBox.x + 1,
  );

  for (const [time, expectedMode] of [
    [1, "select"],
    [4.2, "send"],
    [17.5, "finale"],
  ] as const) {
    const mode = await contentFrame.evaluate((sampleTime) => {
      const film = window as GraphicWindow;
      film.renderFrame?.(sampleTime);
      return film.visibleState?.mode ?? null;
    }, time);
    expect(mode).toBe(expectedMode);

    await expect(qrImage).toBeVisible();
    await expect(qrImage).toHaveAttribute("src", qrSrc ?? "");
    const currentQrBox = await qrImage.boundingBox();
    expect(currentQrBox).not.toBeNull();
    if (!currentQrBox) {
      throw new Error(`QR bounding box missing at ${time}s`);
    }
    expect(Math.abs(currentQrBox.x - initialQrBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(currentQrBox.y - initialQrBox.y)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(currentQrBox.width - initialQrBox.width),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(currentQrBox.height - initialQrBox.height),
    ).toBeLessThanOrEqual(1);
  }

  await expect(
    page.locator('a[href^="/admin"], a[href^="/organizer"]'),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /내 행사|운영 관리자|통계/ }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "로그아웃" })).toHaveCount(0);
  expect(adminRequests).toEqual([]);
});

const VIEWPORTS = [
  { width: 1920, height: 1080, isProjector16x9: true, minQrPx: 500 },
  { width: 1280, height: 720, isProjector16x9: true, minQrPx: 350 },
  { width: 375, height: 812, isProjector16x9: false, minQrPx: 280 },
  { width: 360, height: 812, isProjector16x9: false, minQrPx: 280 },
  { width: 768, height: 1024, isProjector16x9: false, minQrPx: 400 },
] as const;

for (const viewport of VIEWPORTS) {
  test(`projector QR size, motion bounds, and overflow boundaries at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await mockPublicEventProfile(page, EVENT_SLUG);
    await page.goto(PROJECTOR_PATH);

    const heading = page.getByRole("heading", {
      level: 1,
      name: EVENT_TITLE,
      exact: true,
    });
    const qrImage = page.getByRole("img", { name: QR_ALT });

    await expect(heading).toBeVisible();
    await expect(qrImage).toBeVisible();
    await expectNoVisibleJoinUrl(page);

    const { motionIframe, contentFrame } = await waitForMotionFrame(page);

    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth);

    const qrBox = await qrImage.boundingBox();
    const motionBox = await motionIframe.boundingBox();
    expect(qrBox).not.toBeNull();
    expect(motionBox).not.toBeNull();
    if (!qrBox || !motionBox) {
      throw new Error("QR or motion iframe bounding box was not rendered");
    }
    expect(qrBox.width).toBeGreaterThanOrEqual(viewport.minQrPx);
    expect(Math.abs(qrBox.width - qrBox.height)).toBeLessThanOrEqual(4);
    expect(qrBox.x).toBeGreaterThanOrEqual(0);
    expect(qrBox.x + qrBox.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(motionBox.x).toBeGreaterThanOrEqual(0);
    expect(motionBox.x + motionBox.width).toBeLessThanOrEqual(
      viewport.width + 1,
    );

    const frameChecks = await inspectMotionFrameBounds(contentFrame, [
      1,
      4.2,
      17.5,
    ]);
    for (const check of frameChecks) {
      expect(
        check.overflow,
        `motion iframe overflow at ${viewport.width}x${viewport.height} (${check.time}s)`,
      ).toBe(false);
      expect(
        check.clipped,
        `motion iframe clipped elements at ${viewport.width}x${viewport.height} (${check.time}s)`,
      ).toEqual([]);
    }

    if (viewport.isProjector16x9) {
      expect(layout.scrollHeight).toBeLessThanOrEqual(layout.innerHeight + 2);
      expect(motionBox.x + motionBox.width).toBeLessThanOrEqual(qrBox.x + 1);

      for (const target of [heading, qrImage, motionIframe]) {
        const box = await target.boundingBox();
        expect(box).not.toBeNull();
        if (!box) {
          throw new Error("Expected projector element bounding box");
        }
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
      }
    } else {
      expect(motionBox.y + motionBox.height).toBeLessThanOrEqual(qrBox.y + 1);

      await contentFrame.evaluate(() =>
        (window as GraphicWindow).renderFrame?.(1),
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect
        .poll(() =>
          contentFrame.evaluate(() => ({
            matches: window.matchMedia("(prefers-reduced-motion: reduce)")
              .matches,
            mode: (window as GraphicWindow).visibleState?.mode ?? null,
          })),
        )
        .toEqual({ matches: true, mode: "finale" });
    }
  });
}

test("projector 404 hides QR, motion iframe, and join link", async ({
  page,
}) => {
  const missingSlug = "missing-projector-event";
  await page.route(`**/api/events/${missingSlug}`, (route) =>
    route.fulfill({
      status: 404,
      json: { ok: false, detail: "이벤트를 찾을 수 없습니다." },
    }),
  );

  const [response] = await Promise.all([
    page.waitForResponse((res) =>
      res.url().includes(`/api/events/${missingSlug}`),
    ),
    page.goto(`/event/${missingSlug}/projector`),
  ]);
  expect(response.status()).toBe(404);

  const notFoundAlert = page.getByRole("alert");
  await expect(notFoundAlert).toBeVisible();
  await expect(
    notFoundAlert.getByRole("heading", {
      level: 1,
      name: "행사를 찾을 수 없습니다.",
    }),
  ).toBeVisible();
  await expect(page.locator(".event-projector__qr img")).toHaveCount(0);
  await expect(
    page.getByRole("img", { name: /참가 QR 코드$/ }),
  ).toHaveCount(0);
  await expect(getMotionIframe(page)).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "참가 페이지 주소" }),
  ).toHaveCount(0);
});

test("projector 503 hides QR and motion iframe and recovers on retry reload", async ({
  page,
}) => {
  let attempts = 0;
  await page.route(`**/api/events/${EVENT_SLUG}`, async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({
        status: 503,
        json: { ok: false, detail: "일시적으로 행사 정보를 불러올 수 없습니다." },
      });
      return;
    }

    await route.fulfill({
      status: 200,
      json: buildPublicEventResponse(),
    });
  });

  await page.goto(PROJECTOR_PATH);

  const retryButton = page.getByRole("button", { name: "다시 시도" });
  await expect(retryButton).toBeVisible();
  await expect(page.locator(".event-projector__qr img")).toHaveCount(0);
  await expect(
    page.getByRole("img", { name: /참가 QR 코드$/ }),
  ).toHaveCount(0);
  await expect(getMotionIframe(page)).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "참가 페이지 주소" }),
  ).toHaveCount(0);

  await retryButton.click();

  await expect(
    page.getByRole("heading", { level: 1, name: EVENT_TITLE, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: QR_ALT })).toBeVisible();
  await waitForMotionFrame(page);
  await expectNoVisibleJoinUrl(page);
  expect(attempts).toBe(2);
});

test("EventShareQrCard opens projector in a new tab with noopener noreferrer", async ({
  context,
  page,
}) => {
  const eventPayload = buildAdminEventPayload({
    id: 707,
    slug: EVENT_SLUG,
    name: EVENT_TITLE,
    status: "in_progress",
    publishState: "published",
  });

  await seedAdminSession(page, ORGANIZER_SESSION);
  await mockAdminBootstrapRoutes({
    page,
    session: ORGANIZER_SESSION,
    events: [eventPayload],
  });
  await page.route("**/api/admin/drafts**", (route) =>
    route.fulfill({ json: { drafts: [] } }),
  );
  await page.route("**/api/admin/events/707", (route) =>
    route.fulfill({ json: { ok: true, event: eventPayload } }),
  );
  await context.route(`**/api/events/${EVENT_SLUG}`, (route) =>
    route.fulfill({ json: buildPublicEventResponse() }),
  );

  await page.goto("/organizer/events/707");

  const qrGroup = page.getByRole("group", { name: "현장 스캔용 QR", exact: true });
  const projectorLink = qrGroup.getByRole("link", { name: PROJECTOR_LINK_NAME });
  await expect(projectorLink).toBeVisible();
  await expect(qrGroup.getByRole("img", { name: QR_ALT })).toBeVisible();
  const qrBounds = await qrGroup.getByRole("img", { name: QR_ALT }).boundingBox();
  const actionBounds = await projectorLink.boundingBox();
  expect(qrBounds).not.toBeNull();
  expect(actionBounds).not.toBeNull();
  expect(actionBounds!.y).toBeGreaterThan(qrBounds!.y + qrBounds!.height);
  await expect(page.getByRole("link", { name: "행사 QR 크게 보기" })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "QR 발표 화면" }),
  ).toHaveCount(0);
  await expect(projectorLink).toHaveAttribute("href", PROJECTOR_PATH);
  await expect(projectorLink).toHaveAttribute("target", "_blank");

  const relTokens = ((await projectorLink.getAttribute("rel")) ?? "")
    .trim()
    .split(/\s+/);
  expect(relTokens).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));

  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    projectorLink.click(),
  ]);
  await popup.waitForLoadState("domcontentloaded");

  await expect(popup).toHaveURL(new RegExp(`${PROJECTOR_PATH}$`));
  expect(await popup.evaluate(() => window.opener)).toBeNull();
  await expect(
    popup.getByRole("heading", { level: 1, name: EVENT_TITLE, exact: true }),
  ).toBeVisible();
  await expect(popup.getByRole("img", { name: QR_ALT })).toBeVisible();
  await waitForMotionFrame(popup);
  await expectNoVisibleJoinUrl(popup);
  await popup.close();
});

test("fullscreen button toggles enter and exit when browser allows fullscreen", async ({
  page,
}) => {
  await installFullscreenMock(page, "allow");
  await mockPublicEventProfile(page, EVENT_SLUG);
  await page.goto(PROJECTOR_PATH);

  await expect(
    page.getByRole("heading", { level: 1, name: EVENT_TITLE, exact: true }),
  ).toBeVisible();

  const enterButton = page.getByRole("button", {
    name: "전체 화면",
    exact: true,
  });
  const exitButton = page.getByRole("button", {
    name: "전체 화면 종료",
    exact: true,
  });

  await expect(enterButton).toBeVisible();
  await enterButton.click();

  await expect(exitButton).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);

  await exitButton.click();
  await expect(enterButton).toBeVisible();
});

test("fullscreen rejection displays role alert and keeps enter label", async ({
  page,
}) => {
  await installFullscreenMock(page, "reject");
  await mockPublicEventProfile(page, EVENT_SLUG);
  await page.goto(PROJECTOR_PATH);

  await expect(
    page.getByRole("heading", { level: 1, name: EVENT_TITLE, exact: true }),
  ).toBeVisible();

  const enterButton = page.getByRole("button", {
    name: "전체 화면",
    exact: true,
  });
  await expect(enterButton).toBeVisible();
  await enterButton.click();

  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(/\S/);
  await expect(enterButton).toBeVisible();
  await expect(
    page.getByRole("button", { name: "전체 화면 종료", exact: true }),
  ).toHaveCount(0);
});
