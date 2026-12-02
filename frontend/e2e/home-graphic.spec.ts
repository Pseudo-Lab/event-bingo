import { expect, test } from "@playwright/test";

type GraphicState = { mode: string; peer: number; mine: number[] };
type GraphicWindow = Window & {
  filmReady: boolean;
  filmDuration: number;
  renderFrame: (time: number) => void;
  visibleState: GraphicState;
};

for (const width of [375, 1280]) {
  test(`home graphic separates selection and receives keywords from two people before bingo at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const iframe = page.getByTitle("빙고 네트워킹 모션그래픽");
    await iframe.scrollIntoViewIfNeeded();
    const frame = page.frameLocator('iframe[title="빙고 네트워킹 모션그래픽"]');
    await expect(frame.locator("body")).toBeVisible();
    const content = await iframe.elementHandle().then((el) => el!.contentFrame());
    await expect.poll(() => content!.evaluate(() => (window as GraphicWindow).filmReady)).toBe(true);
    for (const [time, count] of [[0, 0], [1, 1], [1.6, 2], [2.8, 3]]) {
      await content!.evaluate((t) => (window as GraphicWindow).renderFrame(t), time);
      await expect(frame.getByRole("article", { name: "관심 키워드 선택", exact: true })).toBeVisible();
      await expect(frame.locator("#select-count")).toHaveText(`${count}/3 선택`);
      await expect(frame.locator(".select-chip--selected")).toHaveCount(count);
      await expect(frame.getByRole("article", { name: "내 빙고판", exact: true })).toBeHidden();
    }
    await content!.evaluate(() => (window as GraphicWindow).renderFrame(4.2));
    await expect(frame.getByRole("article", { name: "관심 키워드 선택", exact: true })).toBeHidden();
    await expect(frame.getByRole("article", { name: "내 빙고판", exact: true })).toBeVisible();
    expect(await content!.evaluate(() => (window as GraphicWindow).visibleState.mine)).toEqual([]);
    const story = await content!.evaluate(() => {
      const film = window as GraphicWindow;
      const states: GraphicState[] = [];
      for (let time = 0; time < film.filmDuration; time += 0.5) {
        film.renderFrame(time);
        states.push(JSON.parse(JSON.stringify(film.visibleState)) as GraphicState);
      }
      film.renderFrame(film.filmDuration - 4.9);
      return {
        states,
        finale: film.visibleState,
        overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
      };
    });
    expect([...new Set(story.states.filter((s) => s.mode === "receive").map((s) => s.peer))]).toEqual([0, 1]);
    expect(story.states.filter((s) => s.mode === "send" && s.peer === 0).every((s) => s.mine.length === 0)).toBe(true);
    expect(story.states.filter((s) => s.mode === "send" && s.peer === 1).every((s) => s.mine.length === 3)).toBe(true);
    expect(story.finale.mode).toBe("finale");
    expect([...story.finale.mine].sort()).toEqual([0, 1, 2, 3, 5, 7]);
    expect(story.overflow).toBe(false);
    await expect(frame.getByText("만날수록 채워지는 빙고", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("home graphic respects initial and changed reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/motion/bingo-home-motion.html");
  await expect.poll(() => page.evaluate(() => (window as GraphicWindow).filmReady)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as GraphicWindow).visibleState.mode)).toBe("finale");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => (window as GraphicWindow).renderFrame(1));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => page.evaluate(() => (window as GraphicWindow).visibleState.mode)).toBe("finale");
});

test("default graphic fits the homepage layout across mobile, tablet and desktop", async ({ page }) => {
  for (const width of [375, 390, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/");
    const iframe = page.getByTitle("빙고 네트워킹 모션그래픽");
    await expect(iframe).toBeVisible();
    const layout = await page.evaluate(() => {
      const rect = (selector: string) => {
        const r = document.querySelector(selector)!.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      return { heading: rect("h1"), stage: rect("iframe"), cta: rect(".hero-create-action"), overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(layout.overflow).toBeLessThanOrEqual(0);
    expect(layout.stage.width).toBeGreaterThan(300);
    expect(layout.stage.height).toBeLessThan(600);
    if (width >= 1024) expect(layout.heading.right).toBeLessThanOrEqual(layout.stage.left);
    else {
      expect(layout.heading.bottom).toBeLessThanOrEqual(layout.stage.top);
      expect(layout.stage.bottom).toBeLessThanOrEqual(layout.cta.top);
    }
  }
});

test.describe("touch browser motion size", () => {
  test.use({ isMobile: true, hasTouch: true });

  test("uses larger readable cards without clipping on phone and tablet layouts", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const width of [375, 390, 412, 480, 512, 540, 768, 980, 1024]) {
      await page.setViewportSize({ width, height: 915 });
      await page.goto("/");
      const iframe = page.getByTitle("빙고 네트워킹 모션그래픽");
      await iframe.scrollIntoViewIfNeeded();
      const content = await iframe.elementHandle().then((el) => el!.contentFrame());
      await expect.poll(() => content!.evaluate(() => (window as GraphicWindow).filmReady)).toBe(true);
      expect(await content!.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
      for (const time of [0, 2.8, 4.2, 8.8, 10.6, 15.5, 18]) {
        const layout = await content!.evaluate((time) => {
          (window as GraphicWindow).renderFrame(time);
          const clipped: string[] = [];
          for (const id of ["select-panel", "my-card", "partner-card", "finale-copy", "finale-node-0", "finale-node-1"]) {
            const el = document.getElementById(id)!;
            const style = getComputedStyle(el);
            if (style.visibility === "hidden" || Number(style.opacity) < 0.9) continue;
            const r = el.getBoundingClientRect();
            if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) clipped.push(id);
          }
          for (const label of document.querySelectorAll<HTMLElement>(".board-cell > span:first-child, .kw-pill")) {
            const card = label.closest<HTMLElement>(".motion-card")!;
            if (getComputedStyle(card).visibility === "hidden" || Number(getComputedStyle(card).opacity) < 0.9) continue;
            const box = label.classList.contains("kw-pill") ? label : label.parentElement!;
            const range = document.createRange();
            range.selectNodeContents(label);
            const text = range.getBoundingClientRect(), bounds = box.getBoundingClientRect();
            if (text.left < bounds.left - 1 || text.right > bounds.right + 1) clipped.push(label.textContent || "label");
          }
          const card = document.getElementById("my-card")!;
          return {
            clipped,
            font: parseFloat(getComputedStyle(card.querySelector(".board-cell")!).fontSize),
            cardWidth: card.getBoundingClientRect().width,
            frameWidth: innerWidth,
            overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
            state: (window as GraphicWindow).visibleState,
          };
        }, time);
        expect(layout.clipped, `${width}px at ${time}s`).toEqual([]);
        expect(layout.overflow).toBe(false);
        expect(layout.font).toBeGreaterThanOrEqual(13);
        if (layout.frameWidth < 480) {
          expect(layout.font).toBe(14);
          expect(layout.cardWidth).toBeGreaterThanOrEqual(Math.min(350, layout.frameWidth * 0.9));
        }
        if (time === 18) expect(layout.state.mine).toEqual([0, 1, 2, 3, 5, 7]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    expect(errors).toEqual([]);
  });
});
