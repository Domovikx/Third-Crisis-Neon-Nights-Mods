# BUG-0051 — В карточке «Manager» на лендинге нет кнопки скачивания

- **Статус:** FIXED
- **Серьёзность:** minor
- **Приоритет:** P1
- **Область:** Сайт / конверсия
- **Дата:** 2026-12-05
- **Версия/сборка:** лендинг 2026.12.05

## Что видно

Секция «Installation»: у карточки **Manual archive** есть ссылка, у карточки
**Manager** — только текст и скриншот, кнопки нет. Игрок, дочитавший до этого
места, не может скачать оттуда.

## Доказательства

- `site/src/widgets/install/ui/Install.tsx` — ссылка только у архива
  (`ROOT--archive`), у менеджера ссылки нет.
- Скриншот: `tmp/e2e/user-journey/04b-landing-install-section.png`.

## Правка

Файлы:

- `site/src/widgets/install/ui/Install.tsx` — в карточке Manager добавлена
  ссылка «Download the manager» (`Install--manager-download`) с той же прямой
  ссылкой, что в hero (`downloadUrl("manager")`); у карточки архива осталась
  своя ссылка («Download the archive»).
- `site/src/shared/config/i18n.locales.ts` — ключ «Download the manager» на
  10 языков.
- `site/e2e/page.spec.ts` — в секции Installation ровно две ссылки на ассеты:
  одна `-x64-setup.exe`, одна `-manual.7z`; href совпадает с hero.

Проверка: `npm run test:site` — зелёный.

## История

- 2026-12-05 — заведён по отчёту тестировщика.
- 2026-12-05 — исправлено: кнопка скачивания менеджера в карточке.
