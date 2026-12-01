import { expect, test, type Page } from "@playwright/test";

import { CATALOGUE } from "../src/shared/config/i18n.locales";
import { localize } from "../src/shared/config/i18n.types";
import { LANGS } from "../src/shared/config/languages";

const BASE = "/Third-Crisis-Neon-Nights-Mods/";
const TITLE = "NeonTranslatorDX — ten languages for Third Crisis: Neon Nights";

const trigger = (page: Page) => page.getByTestId("LanguageSwitcher");
const option = (page: Page, lang: string) => page.getByTestId(`LanguageSwitcher--${lang}`);
const menu = (page: Page) => page.getByRole("listbox");

const openMenu = async (page: Page): Promise<void> => {
  await trigger(page).click();
  await expect(menu(page)).toBeVisible();
};

test.describe("язык: переключатель", () => {
  test("дропдаун: 11 языков родными названиями", async ({ page }) => {
    await page.goto(BASE);
    await expect(trigger(page)).toContainText("English");
    await openMenu(page);
    await expect(menu(page).getByRole("option")).toHaveCount(11);
    for (const [lang, label] of [
      ["ru", "Русский"],
      ["zh", "中文"],
      ["de", "Deutsch"],
      ["es", "Español"],
      ["fr", "Français"],
      ["it", "Italiano"],
      ["ja", "日本語"],
      ["ko", "한국어"],
      ["pl", "Polski"],
      ["pt", "Português"],
    ] as const) {
      await expect(option(page, lang)).toContainText(label);
    }
  });

  test("смена языка живая: контент меняется без перезагрузки", async ({ page }) => {
    await page.goto(BASE);
    const before = await page.title();
    await page.evaluate(() => {
      (window as never as { __noReload?: boolean }).__noReload = true;
    });
    await openMenu(page);
    await option(page, "ru").click();
    await expect(trigger(page)).toContainText("Русский");
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    expect(await page.title()).not.toBe(before);
    expect(
      await page.evaluate(() => (window as never as { __noReload?: boolean }).__noReload),
    ).toBe(true);
  });

  test("выбор сохраняется между визитами", async ({ page }) => {
    await page.goto(BASE);
    await openMenu(page);
    await option(page, "de").click();
    await expect(trigger(page)).toContainText("Deutsch");
    await page.reload();
    await expect(trigger(page)).toContainText("Deutsch");
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
  });

  test("закрытие: Escape и клик мимо", async ({ page }) => {
    await page.goto(BASE);
    await openMenu(page);
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await openMenu(page);
    await page.mouse.click(10, 500);
    await expect(menu(page)).toBeHidden();
  });

  test("каждый язык матрицы подключён (титул из своей локали)", async ({ page }) => {
    await page.goto(BASE);
    for (const lang of LANGS) {
      if (lang === "en") continue;
      await openMenu(page);
      await option(page, lang).click();
      await expect(page.locator("html"), `html lang=${lang}`).toHaveAttribute("lang", lang);
      const expected = (localize(CATALOGUE, lang) as unknown as Record<string, string>)[TITLE]!;
      await expect(page, `title ${lang}`).toHaveTitle(expected);
    }
  });

  test.describe("авто-определение", () => {
    test.use({ locale: "ru-RU" });
    test("ru-RU → Русский", async ({ page }) => {
      await page.goto(BASE);
      await expect(trigger(page)).toContainText("Русский");
    });
  });
});
