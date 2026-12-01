import { expect, test, type Page } from "@playwright/test";

/** Галерея: Steam-паттерн вместо автобегущей маркизы (WCAG 2.2.2, APG). */
const BASE = "/Third-Crisis-Neon-Nights-Mods/";
const N = 9;

const stage = (page: Page) => page.getByTestId("Screenshots--grid");
const counter = (page: Page) => page.getByTestId("Screenshots--counter");
const shot = (page: Page, i: number) => page.getByTestId(`Screenshots--${i}`);
const thumb = (page: Page, i: number) => page.getByTestId(`Screenshots--thumb-${i}`);
const lightbox = (page: Page) => page.getByTestId("Screenshots--lightbox");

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

  test("стрелки и клавиатура листают, счётчик обновляется", async ({ page }) => {
    await page.goto(BASE);
    await expect(counter(page)).toHaveText(`1 / ${N}`);
    await page.getByTestId("Screenshots--next").click();
    await expect(counter(page)).toHaveText(`2 / ${N}`);
    await shot(page, 1).locator("button").focus();
    await page.keyboard.press("End");
    await expect(counter(page)).toHaveText(`${N} / ${N}`);
    await page.keyboard.press("Home");
    await expect(counter(page)).toHaveText(`1 / ${N}`);
    await page.getByTestId("Screenshots--prev").click();
    await expect(counter(page)).toHaveText(`1 / ${N}`);
  });

  test("миниатюры переключают кадр", async ({ page }) => {
    await page.goto(BASE);
    await thumb(page, 3).click();
    await expect(counter(page)).toHaveText(`4 / ${N}`);
    await expect(thumb(page, 3)).toHaveAttribute("aria-current", "true");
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

  test("лайтбокс: стрелки и цикл", async ({ page }) => {
    await page.goto(BASE);
    await shot(page, 0).locator("button").click();
    const dialog = lightbox(page);
    const img = dialog.locator("img");
    await expect(img).toHaveAttribute("src", /menu-ru\.jpg$/);
    await dialog.getByRole("button", { name: "Next screenshot" }).click();
    await expect(img).toHaveAttribute("src", /menu-en\.jpg$/);
    await dialog.getByRole("button", { name: "Previous screenshot" }).click();
    await dialog.getByRole("button", { name: "Previous screenshot" }).click();
    await expect(img).toHaveAttribute("src", /play-zh\.jpg$/);
    await expect(dialog).toContainText(`9 / ${N}`);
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
  });
});
