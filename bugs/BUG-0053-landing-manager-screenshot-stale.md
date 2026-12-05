# BUG-0053 — Скриншот менеджера на лендинге устарел (версия 2026.12.02, путь автора)

- **Статус:** FIXED
- **Серьёзность:** cosmetic
- **Приоритет:** P2
- **Область:** Сайт / контент
- **Дата:** 2026-12-05

## Что видно

На скриншоте в секции Installation видна версия `2026.12.02` и локальный путь
автора `c:\program files (x86)\...`. Лендинг при этом заявляет 2026.12.05.

## Доказательства

- `site/public/shots/manager.jpg` — файл от 2026-12-03.
- Скриншот: `tmp/e2e/user-journey/04b-landing-install-section.png`.

## Правка

Переснят текущий менеджер (сборка 2026.12.5, payload 2026.12.05):

- менеджер собран из текущих исходников (`npm run tauri build`), поэтому на
  скриншоте новые тексты («нажмите плашку языка…», без F9);
- окно запущено с `TCNN_GAME_DIR=C:\TCNN-demo` — на нейтральной тестовой
  установке, поэтому в кадре нет пути автора (только `C:\TCNN-demo`) и версия
  `2026.12.05`;
- `site/public/shots/manager.jpg` — 1193×918 (ffmpeg, lanczos);
- добавлены `site/public/shots/manager@720.jpg` (720×554) и
  `site/public/shots/manager@360.jpg` (360×277);
- `site/src/widgets/install/ui/Install.tsx` — `srcSet`/`sizes`, актуальные
  `width`/`height` и новый alt-текст «Manager window: the game is found and the
  translation is ready» (10 языков, ключ в `i18n.locales.ts`);
- `site/e2e/page.spec.ts` — тест: картинка грузится (`naturalWidth > 0`),
  `manager.jpg`, `manager@720.jpg`, `manager@360.jpg` отдаются с HTTP 200.

Тестовый каталог `C:\TCNN-demo` удалён после съёмки; живая установка игры не
затрагивалась.

Проверка: `npm run test:site` — зелёный.

## История

- 2026-12-05 — заведён по отчёту тестировщика.
- 2026-12-05 — переснят на текущей версии, нейтральный путь, добавлены
  адаптивные версии и alt/тест.
