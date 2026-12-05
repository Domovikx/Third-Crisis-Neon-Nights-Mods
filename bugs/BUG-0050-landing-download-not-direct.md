# BUG-0050 — Кнопки загрузки на лендинге ведут в список релизов, а не на файл

- **Статус:** NEW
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

## План

1. Строить прямые ссылки на ассеты от `SITE_VERSION`:
   `…/releases/download/v<V>/NeonTranslatorDXManager-<V>-x64-setup.exe` и
   `…/NeonTranslatorDX-v<V>-manual.7z`.
2. Primary-кнопка → `setup.exe`, ghost → `manual.7z`; в тексте — «берёте .exe;
   .7z — если антивирус блокирует exe».
3. Тест (`site/e2e`): href содержит имя ассета и версию, а не `/releases`.
4. Проверка: клик скачивает файл сразу (без страницы релиза).

## История

- 2026-12-05 — заведён по отчёту тестировщика.
