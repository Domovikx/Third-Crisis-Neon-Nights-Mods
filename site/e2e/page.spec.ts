import { expect, test } from "@playwright/test";

/** Смоук лендинга: контент, цифры из po, секции и отсутствие ошибок. */
const BASE = "/Third-Crisis-Neon-Nights-Mods/";

test.describe("лендинг", () => {
  test("главные блоки и цифры на месте", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto(BASE);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Third Crisis: Neon Nights, in your language",
    );
    await expect(page.getByTestId("Languages--grid")).toBeVisible();
    await expect(page.getByTestId("Languages--ru")).toBeVisible();
    await expect(page.getByText("17 271").first()).toBeVisible();
    await expect(page.getByText("100%").first()).toBeVisible();
    await expect(page.getByTestId("Languages--grid").getByRole("listitem")).toHaveCount(10);
    await expect(page.getByTestId("Screenshots--0")).toBeVisible();
    await expect(page.getByTestId("Install--manager")).toContainText("Manager");
    await expect(page.getByTestId("Faq--list").locator("details")).toHaveCount(9);
    expect(errors).toEqual([]);
  });

  test("переключение на русский меняет заголовок секции", async ({ page }) => {
    await page.goto(BASE);
    await page.getByTestId("LanguageSwitcher").click();
    await page.getByTestId("LanguageSwitcher--ru").click();
    await expect(page.getByRole("heading", { name: /Что переводится/ })).toBeVisible();
  });

  test("картинки скриншотов грузятся", async ({ page }) => {
    await page.goto(BASE);
    const stage = page.getByTestId("Screenshots--grid");
    await expect(stage.locator("img")).toHaveCount(9);
    await page.waitForFunction(() => {
      const img = document.querySelector(
        '[data-testid="Screenshots--grid"] img',
      ) as HTMLImageElement | null;
      return !!img && img.complete && img.naturalWidth > 0;
    });
  });
});
