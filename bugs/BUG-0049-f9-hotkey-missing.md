# BUG-0049 — Везде написано «нажмите F9», но хоткей удалён

- **Статус:** FIXED
- **Серьёзность:** major
- **Приоритет:** P0
- **Область:** UI / документация
- **Дата:** 2026-12-05
- **Версия/сборка:** мод 2026.12.05, менеджер 2026.12.05
- **Окружение:** Windows 11, игра 0.5.8

## Что видно

Игрок ставит мод, читает «нажмите F9», нажимает — **ничего не происходит**.
Панель языков открывается только кликом по крошечному чипу «RU» в правом
нижнем углу, о котором нигде не сказано.

## Шаги

1. Установить мод, запустить игру.
2. Нажать F9 (фокус окна подтверждён).
3. Открыть панель кликом по чипу «RU».

**Ожидалось:** панель открывается по F9 (так написано на лендинге, в
менеджере, README и гайде).
**Фактически:** F9 не даёт ничего; панель открывается только кликом.

## Доказательства

- `tmp/e2e/user-journey/16-game-f9-panel.png`, `19-game-f9-real.png` — F9
  отправлен при подтверждённом фокусе, панели нет; F10 в том же режиме
  сработал и записался в лог (значит, дело не в автоматизации).
- `NeonLanguageSwitcher.cs`: обрабатывается только `KeyCode.Escape`.
- Коммит `1f66ad0` (2026-11-28) — «Removed the F9 hotkey (Esc still closes) and
  made the chip pointer-only»: удаление осознанное.
- Тексты: `site/src/shared/config/i18n.locales.ts` (10 языков, 2 фразы),
  менеджер, `README.md`, Steam-гайд, `NeonUiStrings.cs` («F9 — закрыть»).

## Причина

Дизайн-решение «только клик по чипу» не довели до текстов и не сделали чип
самоочевидным.

## Правка

F9 **не возвращён** (решение 2026-11-28 остаётся): исправлены все
пользовательские тексты и усилена сама плашка.

Файлы и тексты:

- `site/src/shared/config/i18n.locales.ts` — 6 фраз про F9 переписаны на
  «плашку языка в правом нижнем углу» (10 языков), в т.ч. фичи, список языков,
  шаг установки, FAQ, подпись в футере, meta-description. Пример:
  EN «Click the language chip in the bottom-right corner and pick a language…»,
  RU «Нажмите плашку языка в правом нижнем углу и выберите язык…».
- `site/src/widgets/{features,languages,faq,footer,install}/ui/*.tsx`,
  `site/src/shared/config/i18n.ts` — те же ключи в коде.
- `installer-ui/src/i18n.locales.ts` — `inGameHint`, `inGameTileCaption`,
  `startLangAuto` (11 языков). Пример:
  RU «Чтобы сменить язык, нажмите плашку языка в правом нижнем углу игры».
- `installer-ui/src/components/GameTile.tsx`, `LanguageList.tsx`,
  `core/flow.ts` — комментарии без F9.
- `README.md`, `installer-ui/README.md` — «плашка языка в правом нижнем углу».
- `.opencode/skills/build-translator/source/NeonUiStrings.cs` — подсказка
  панели: EN «Esc — close · click the chip to switch», RU «Esc — закрыть ·
  клик по плашке — сменить язык» (10 языков) + tooltip плашки.
- `.opencode/skills/build-translator/source/NeonLanguageSwitcher.cs` — плашка
  показывает `RU ›` (стрелка есть в Rubik; `▾` в шрифте нет) и при наведении
  подсказку «Язык — нажмите, чтобы сменить» (10 языков). Подсказка висит над
  плашкой и не перекрывает кнопки.
- `.opencode/skills/build-translator/source/NeonPointerClick.cs` — события
  hover enter/exit для показа/скрытия подсказки.
- `docs/steam-guide-draft.md`, `docs/site-copy.md` — гайд и копирайт без F9.

Гейты:

- `grep -rn "F9" site/src site/e2e installer-ui/src README.md README-INSTALL.md
installer-ui/README.md .opencode/skills/build-translator/source/NeonUiStrings.cs`
  — 0 совпадений.
- `site/e2e/locales.spec.ts` и `installer-ui/src/i18n.test.ts` — новые тесты
  «в пользовательских текстах нет F9».
- `npm run build` (C#) — OK.
- `npm run test:site:static`, `cd installer-ui && npm test` — зелёные.

## История

- 2026-12-05 — заведён по отчёту независимого тестировщика.
- 2026-12-05 — исправлено: F9 убран из текстов, плашка получила видимую
  стрелку и hover-подсказку, добавлен тест-гейт.
