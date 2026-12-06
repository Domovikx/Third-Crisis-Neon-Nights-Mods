import { expect, test } from "@playwright/test";

import { SITE } from "../src/shared/config/site.generated";

/** Смоук лендинга: контент, цифры из po, секции и отсутствие ошибок. */
const BASE = "/Third-Crisis-Neon-Nights-Mods/";

const github = "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods";
const version = SITE.version;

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
    await expect(
      page.getByText(String(SITE.lines).replace(/\B(?=(\d{3})+(?!\d))/g, " ")).first(),
    ).toBeVisible();
    await expect(page.getByTestId("Hero--badge-langs")).not.toContainText("100%");
    // Размер подтягивается из релиза; без сети — fallback, но цифра обязана быть.
    await expect(page.getByTestId("Hero--manager")).toContainText("MB");
    await expect(page.getByTestId("Languages--grid").getByRole("listitem")).toHaveCount(10);
    await expect(page.getByTestId("Screenshots--0")).toBeVisible();
    await expect(page.getByTestId("Install--manager")).toContainText("Manager");
    await expect(page.getByTestId("Faq--list").locator("details")).toHaveCount(9);
    expect(errors).toEqual([]);
  });

  test("кнопки скачивания ведут прямо на ассеты релиза", async ({ page }) => {
    await page.goto(BASE);
    await expect(page.getByTestId("Hero--manager")).toHaveAttribute(
      "href",
      `${github}/releases/download/v${version}/NeonTranslatorDX-Manager-v${version}.exe`,
    );
    await expect(page.getByTestId("Hero--full")).toHaveAttribute(
      "href",
      `${github}/releases/download/v${version}/NeonTranslatorDX-Full-v${version}.7z`,
    );

    const install = page.getByTestId("Install--section");
    await expect(
      install.locator(`a[href$="NeonTranslatorDX-Manager-v${version}.exe"]`),
    ).toHaveCount(1);
    await expect(install.locator(`a[href$="NeonTranslatorDX-Full-v${version}.7z"]`)).toHaveCount(1);
    await expect(page.getByTestId("Install--manager-download")).toHaveAttribute(
      "href",
      `${github}/releases/download/v${version}/NeonTranslatorDX-Manager-v${version}.exe`,
    );
    await expect(page.getByTestId("Install--archive")).toHaveAttribute(
      "href",
      `${github}/releases/download/v${version}/NeonTranslatorDX-Full-v${version}.7z`,
    );
  });

  test("переключение на русский меняет заголовок секции", async ({ page }) => {
    await page.goto(BASE);
    await page.getByTestId("LanguageSwitcher").click();
    await page.getByTestId("LanguageSwitcher--ru").click();
    await expect(page.getByRole("heading", { name: /Что переводится/ })).toBeVisible();
  });

  test("скриншот менеджера и его адаптивные версии на месте", async ({ page }) => {
    await page.goto(BASE);
    const shot = page.getByTestId("Install--shot").locator("img");
    await expect(shot).toHaveAttribute("src", /shots\/manager\.jpg$/);
    await shot.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const img = document.querySelector(
        '[data-testid="Install--shot"] img',
      ) as HTMLImageElement | null;
      return !!img && img.complete && img.naturalWidth > 0;
    });
    for (const file of ["manager.jpg", "manager@720.jpg", "manager@360.jpg"]) {
      const resp = await page.request.get(`${BASE}shots/${file}`);
      expect(resp.status(), file).toBe(200);
    }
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
