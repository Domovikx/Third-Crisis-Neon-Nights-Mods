import { describe, expect, it } from "vitest";

import { LOCALES, MESSAGES, errorText, parseError, t } from "@/i18n";

describe("i18n: 11 языков", () => {
  it("у каждого ключа есть все 11 локалей", () => {
    const keys = Object.keys(MESSAGES);
    expect(keys.length).toBeGreaterThan(80);
    for (const key of keys) {
      for (const locale of LOCALES) {
        const value = MESSAGES[key as keyof typeof MESSAGES][locale];
        expect(typeof value, `${key}.${locale}`).toBe("string");
      }
    }
  });

  it("ни одна строка не пустая", () => {
    for (const [key, row] of Object.entries(MESSAGES)) {
      for (const locale of LOCALES) {
        expect(row[locale].trim(), `${key}.${locale}`).not.toBe("");
      }
    }
  });

  it("в текстах нет F9: панель открывается плашкой языка", () => {
    for (const [key, row] of Object.entries(MESSAGES)) {
      // Исключение — предупреждение про старый менеджер: там F9 упомянут
      // именно как устаревшая подсказка старого окна (BUG-0056).
      if (key.startsWith("legacyManager")) continue;
      for (const locale of LOCALES) {
        expect(row[locale], `${key}.${locale}`).not.toMatch(/\bF9\b/);
      }
    }
  });

  it("плейсхолдеры английского сохранены во всех переводах", () => {
    const tokens = (text: string): string[] =>
      [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const [key, row] of Object.entries(MESSAGES)) {
      const expected = tokens(row.en);
      if (!expected.length) continue;
      for (const locale of LOCALES) {
        expect(tokens(row[locale]), `${key}.${locale}`).toEqual(expected);
      }
    }
  });

  it("подставляет параметры, а метки Done без плейсхолдеров", () => {
    expect(t("en", "progressFile", { done: 2, total: 5, path: "a.dat" })).toBe("2 of 5: a.dat");
    expect(t("ru", "doneCopied")).toBe("Записано файлов");
    for (const key of [
      "doneCopied",
      "doneSkipped",
      "doneRemoved",
      "doneSize",
      "doneVersion",
    ] as const) {
      for (const locale of LOCALES) expect(t(locale, key)).not.toContain("{");
    }
  });

  it("разбирает ошибку Rust и переводит известные коды", () => {
    expect(parseError("payload-missing: нет папки")).toEqual({
      code: "payload-missing",
      detail: "нет папки",
    });
    expect(parseError("io")).toEqual({ code: "io", detail: "" });
    expect(errorText("ru", "game-invalid: нет exe")).toBe("Папка не похожа на установку игры.");
    expect(errorText("en", "io: disk")).toBe("File system error.");
    expect(errorText("ru", "weird: подробность")).toBe("Неизвестная ошибка: подробность");
  });

  it("Access denied объясняет права без обещания админа", () => {
    const text = errorText("ru", "io: C:\\Game: Access is denied. (os error 5)");
    expect(text).toContain("Папка игры защищена");
    expect(text).toContain("не запрашивает права администратора");
  });

  it("ошибки скачивания и распаковки пака переводятся", () => {
    expect(errorText("ru", "payload-download: HTTP 404")).toContain("Не удалось скачать пакет");
    expect(errorText("ru", "payload-extract: bad")).toContain("Не удалось распаковать");
  });
});
