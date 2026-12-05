# BUG-0050 — Кнопки загрузки на лендинге ведут в список релизов, а не на файл

- **Статус:** FIXED
- **Серьёзность:** major
- **Приоритет:** P1
- **Область:** Сайт / конверсия
- **Дата:** 2026-12-05
- **Версия/сборка:** лендинг 2026.12.05
- **Окружение:** Chrome, десктоп

## Что видно

«Download for Windows — 6.3 MB» и «No .exe? Manual archive (4.7 MB)» ведут на
**одну и ту же** страницу релизов. Дальше игрок должен развернуть «Assets»,
увидеть два файла и угадать, какой брать (`.7z` стоит первым).

## Доказательства

- `site/src/widgets/hero/ui/Hero.tsx:49,53` — оба `<a href={LINKS.releases}>`.
- `site/src/shared/config/constants.ts:10` — `releases` = страница списка.
- Скриншоты: `tmp/e2e/user-journey/05-github-releases.png`,
  `07-github-full.png`, `08-download-bubble.png`.
- Отчёт тестировщика: «три клика и два перехода вместо обещанного одного».

## Правка

Файлы:

- `site/src/shared/config/constants.ts` — `downloadUrl("manager" | "manual")`
  строит прямую ссылку от `SITE.version`:
  `…/releases/download/v<V>/NeonTranslatorDXManager-<V>-x64-setup.exe` и
  `…/releases/download/v<V>/NeonTranslatorDX-v<V>-manual.7z`.
- `site/src/shared/config/index.ts` — экспорт `downloadUrl`.
- `site/src/widgets/hero/ui/Hero.tsx` — primary → manager, ghost → manual.
  Ссылка «v{version} — see what changed» по-прежнему ведёт на страницу релиза
  (там changelog), это осознанно.
- `site/e2e/page.spec.ts` — тест: href обеих кнопок содержит имя ассета и
  версию, а не `/releases`; в секции установки ровно одна ссылка на `.exe` и
  одна на `.7z`.

Проверка: `npm run test:site` (Playwright) — зелёный.

## История

- 2026-12-05 — заведён по отчёту тестировщика.
- 2026-12-05 — исправлено: прямые ссылки на ассеты, тест закрепляет имена.
