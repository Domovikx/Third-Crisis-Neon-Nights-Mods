import { expect, test, type Page } from "@playwright/test";

/** Галерея: Steam-паттерн вместо автобегущей маркизы (WCAG 2.2.2, APG). */
const BASE = "/Third-Crisis-Neon-Nights-Mods/";
const N = 9;

const stage = (page: Page) => page.getByTestId("Screenshots--grid");
const counter = (page: Page) => page.getByTestId("Screenshots--counter");
const shot = (page: Page, i: number) => page.getByTestId(`Screenshots--${i}`);
const thumb = (page: Page, i: number) => page.getByTestId(`Screenshots--thumb-${i}`);
const lightbox = (page: Page) => page.getByTestId("Screenshots--lightbox");

/** Клик мышью по координатам: locator.click() сам скроллит и маскирует баги. */
const box = async (page: Page, id: string) => {
  const el = page.getByTestId(id);
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  if (!b) throw new Error(`нет box у ${id}`);
  return b;
};
const clickAt = (page: Page, b: { x: number; y: number; width: number; height: number }) =>
  page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);

test.describe("галерея скриншотов", () => {
  test("нет автопрокрутки и дублей DOM", async ({ page }) => {
    await page.goto(BASE);
    const animation = await page
      .locator('[data-testid="Screenshots--grid"] ul')
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe("none");
    const before = await stage(page).evaluate((el) => el.scrollLeft);
    await page.waitForTimeout(1200);
    expect(await stage(page).evaluate((el) => el.scrollLeft)).toBe(before);
    await expect(stage(page).locator("img")).toHaveCount(N);
    const hiddenFocusable = await page
      .locator(
        '[data-testid="Screenshots--gallery"] [aria-hidden="true"] a, [data-testid="Screenshots--gallery"] [aria-hidden="true"] button',
      )
      .count();
    expect(hiddenFocusable).toBe(0);
  });

  test("стрелки не уезжают и кликаются повторно тем же местом", async ({ page }) => {
    await page.goto(BASE);
    await page.locator("#shots").scrollIntoViewIfNeeded();
    const before = await box(page, "Screenshots--next");
    await clickAt(page, before);
    await expect(counter(page)).toHaveText(`2 / ${N}`);
    const after = await box(page, "Screenshots--next");
    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
    const hit = await page.evaluate(
      ([x, y]) => (document.elementFromPoint(x, y) as HTMLElement | null)?.dataset.testid ?? null,
      [before.x + before.width / 2, before.y + before.height / 2],
    );
    expect(hit).toBe("Screenshots--next");
    await clickAt(page, before);
    await expect(counter(page)).toHaveText(`3 / ${N}`);
    await expect(lightbox(page)).not.toHaveAttribute("open", "");
  });

  test("быстрые клики складываются", async ({ page }) => {
    await page.goto(BASE);
    await page.locator("#shots").scrollIntoViewIfNeeded();
    const b = await box(page, "Screenshots--next");
    for (let i = 0; i < 5; i += 1) {
      await clickAt(page, b);
      await page.waitForTimeout(40);
    }
    await expect(counter(page)).toHaveText(`6 / ${N}`, { timeout: 5000 });
  });

  test("стрелки и клавиатура листают, счётчик обновляется", async ({ page }) => {
    await page.goto(BASE);
    await expect(counter(page)).toHaveText(`1 / ${N}`);
    await expect(page.getByTestId("Screenshots--prev")).toBeDisabled();
    await page.getByTestId("Screenshots--next").click();
    await expect(counter(page)).toHaveText(`2 / ${N}`);
    await shot(page, 1).locator("button").focus();
    await page.keyboard.press("End");
    await expect(counter(page)).toHaveText(`${N} / ${N}`);
    await expect(page.getByTestId("Screenshots--next")).toBeDisabled();
    await page.keyboard.press("Home");
    await expect(counter(page)).toHaveText(`1 / ${N}`);
    await expect(page.getByTestId("Screenshots--prev")).toBeDisabled();
  });

  test("миниатюры переключают кадр", async ({ page }) => {
    await page.goto(BASE);
    await thumb(page, 3).click();
    await expect(counter(page)).toHaveText(`4 / ${N}`);
    await expect(thumb(page, 3)).toHaveAttribute("aria-current", "true");
  });

  test("все девять миниатюр видны и последняя кликается", async ({ page }) => {
    await page.goto(BASE);
    await page.locator("#shots").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("Screenshots--thumbs").locator("button")).toHaveCount(N);
    const last = await box(page, "Screenshots--thumb-8");
    expect(last.y).toBeGreaterThan(0);
    await thumb(page, 8).click();
    await expect(counter(page)).toHaveText(`${N} / ${N}`);
    await expect(thumb(page, 8)).toHaveAttribute("aria-current", "true");
  });

  test("лайтбокс: открытие, Esc, возврат фокуса", async ({ page }) => {
    await page.goto(BASE);
    const opener = shot(page, 0).locator("button");
    await opener.click();
    const dialog = lightbox(page);
    await expect(dialog).toHaveAttribute("open", "");
    await expect(page.getByRole("dialog", { name: "Screenshots" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toHaveAttribute("open", "");
    await expect(opener).toBeFocused();
  });

  test("лайтбокс: стрелки и границы", async ({ page }) => {
    await page.goto(BASE);
    await shot(page, 0).locator("button").click();
    const dialog = lightbox(page);
    const img = dialog.locator("img");
    await expect(img).toHaveAttribute("src", /menu-ru\.jpg$/);
    await dialog.getByRole("button", { name: "Next screenshot" }).click();
    await expect(img).toHaveAttribute("src", /menu-en\.jpg$/);
    await expect(dialog).toContainText(`2 / ${N}`);
    await dialog.getByRole("button", { name: "Previous screenshot" }).click();
    await expect(img).toHaveAttribute("src", /menu-ru\.jpg$/);
    await expect(dialog.getByRole("button", { name: "Previous screenshot" })).toBeDisabled();
    await page.keyboard.press("ArrowLeft");
    await expect(img).toHaveAttribute("src", /menu-ru\.jpg$/);
    await expect(dialog).toContainText(`1 / ${N}`);
  });

  test("лайтбокс синхронен с галереей", async ({ page }) => {
    await page.goto(BASE);
    await shot(page, 2).locator("button").click();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(counter(page)).toHaveText(`5 / ${N}`);
  });

  test("кадры не обрезаются: contain, без cover", async ({ page }) => {
    await page.goto(BASE);
    for (const i of [0, 2, 8]) {
      const fit = await shot(page, i)
        .locator("img")
        .evaluate((el) => getComputedStyle(el).objectFit);
      expect(fit).toBe("contain");
    }
    const thumbFit = await page
      .getByTestId("Screenshots--thumb-0")
      .locator("img")
      .evaluate((el) => getComputedStyle(el).objectFit);
    expect(thumbFit).toBe("contain");
  });

  test("первый кадр eager, остальные lazy, превью с srcset", async ({ page }) => {
    await page.goto(BASE);
    const imgs = stage(page).locator("img");
    await expect(imgs.nth(0)).toHaveAttribute("loading", "eager");
    for (let i = 1; i < N; i += 1) {
      await expect(imgs.nth(i)).toHaveAttribute("loading", "lazy");
    }
    await expect(imgs.nth(1)).toHaveAttribute("srcset", /@720\.jpg 720w/);
  });

  test.describe("мобильный", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("нет горизонтального оверфлоу, свайп меняет кадр", async ({ page }) => {
      await page.goto(BASE);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      await expect(counter(page)).toHaveText(`1 / ${N}`);
      await stage(page).evaluate((el) => el.scrollTo({ left: el.clientWidth * 2 }));
      await expect(counter(page)).toHaveText(`3 / ${N}`);
    });

    test("две стрелки подряд на одном месте", async ({ page }) => {
      await page.goto(BASE);
      await page.locator("#shots").scrollIntoViewIfNeeded();
      const b = await box(page, "Screenshots--next");
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await expect(counter(page)).toHaveText(`2 / ${N}`);
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await expect(counter(page)).toHaveText(`3 / ${N}`);
    });
  });
});
