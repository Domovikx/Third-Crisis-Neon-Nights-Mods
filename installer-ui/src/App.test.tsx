import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { App } from "./App";
import { createMockPlatform } from "./platform/mock";

/**
 * SSR-смоук: проверяем структуру, а не текст, потому что язык интерфейса
 * приходит из системы (`navigator.language`) и на разных машинах разный.
 */
describe("App (SSR-смоук)", () => {
  it("первый кадр — поиск игры, а не «не найдена»", () => {
    const markup = renderToStaticMarkup(<App platform={createMockPlatform()} />);
    expect(markup).toContain("NeonTranslator");
    expect(markup).toContain("DX");
    expect(markup).toContain('data-testid="Status--searching"');
    expect(markup).not.toContain('data-testid="NotFoundCard"');
    expect(markup).toContain('data-testid="LangSwitcher"');
    expect(markup).toContain("Демо-режим без Tauri");
  });

  it("подвал: версия, правовая строка, поддержка, отчёт", () => {
    const markup = renderToStaticMarkup(<App platform={createMockPlatform()} />);
    expect(markup).toContain('data-testid="App--feedback"');
    expect(markup).toContain('data-testid="App--legal"');
    expect(markup).toContain("18+");
    expect(markup).toContain("MIT");
    expect(markup).toContain('data-testid="Links--boosty"');
    expect(markup).toContain('data-testid="Links--patreon"');
    expect(markup).toContain('data-testid="Links--github"');
    expect(markup).toContain('data-testid="Links--steam-guide"');
    expect(markup).not.toMatch(/disabled[^>]*data-testid="Links--steam-guide"/);
  });

  it("шапка: подзаголовок-ценность и переключатель языка", () => {
    const markup = renderToStaticMarkup(<App platform={createMockPlatform()} />);
    expect(markup).toContain("Third Crisis");
    expect(markup).not.toContain("перевод под управлением");
    expect(markup).toContain("flag");
  });
});
