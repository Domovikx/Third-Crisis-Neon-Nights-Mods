---
name: deploy-translator
description: Установка/удаление NeonTranslatorDX в игру — раскладка «одна папка» (<игра>/dwmapi.dll + <игра>/mods/NeonTranslatorDX/), словарь из po/<lang>.po, манифест установки, --uninstall, --migrate со старых раскладок. Одна TS-точка входа (deploy.mts), путь к игре — scripts/game_dir.mts.
license: MIT
compatibility: opencode
---

# deploy-translator — установка и удаление NeonTranslatorDX

Вся нагрузка мода живёт в одной папке `<игра>/mods/NeonTranslatorDX/` (единая
конвенция с TSSR); вне её — только лоадер `dwmapi.dll` (DLL-hijack, иначе
рантайм не загрузится). Источник переводов — POT-хаб (`po/template.pot` +
`po/<lang>.po`), словарь собирается тем же `rust-l10n po2dat`, что и
`npm run po2dat` (второй реализации нет).

```text
<игра>/
  dwmapi.dll                    # единственный файл вне папки мода
  mods/
    NeonTranslatorDX/
      NeonTranslatorDX.dll
      fonts/{RobotoCondensed-Regular,NotoSansSC,NotoSansJP,...}.ttf
      fonts/typography.json
      patch_<lang>.dat
      active_lang.txt
      install-manifest.json     # файл, размер, sha256 каждого поставленного файла
      dwmapi_real.dll           # цель форвардов прокси (если собрана)
      NeonTranslatorDX.log      # создаёт рантайм при запуске игры
```

## Команды

Из корня репозитория; путь к игре — `TCNN_GAME_DIR` или автопоиск по
Steam-библиотекам (`scripts/game_dir.mts`).

```bash
node .opencode/skills/deploy-translator/scripts/deploy.mts --lang ru           # деплой RU
node .opencode/skills/deploy-translator/scripts/deploy.mts --lang ru --dry-run # только план
node .opencode/skills/deploy-translator/scripts/deploy.mts --lang en           # native English, без словаря
node .opencode/skills/deploy-translator/scripts/deploy.mts --lang de --rebuild # + пересборка C# DLL
node .opencode/skills/deploy-translator/scripts/deploy.mts --lang de --proxy   # + пересборка dwmapi.dll (MSVC)
node .opencode/skills/deploy-translator/scripts/deploy.mts --lang ru --migrate # + перенос/чистка старых раскладок
node .opencode/skills/deploy-translator/scripts/deploy.mts --uninstall         # удалить ровно поставленное
node .opencode/skills/deploy-translator/scripts/deploy.mts --uninstall --dry-run
node .opencode/skills/deploy-translator/scripts/deploy.mts --help
```

`--rebuild`/`--proxy` зовут функции скилла `build-translator` (не подпроцессы).

## Что делает деплой (и в каком порядке)

1. `--rebuild`: `runtime/NeonTranslatorDX.dll` (нужны `csc.exe` и игра).
2. `--proxy`: `<игра>/dwmapi.dll` + `<игра>/mods/NeonTranslatorDX/dwmapi_real.dll`
   (+ копии в репозиторий; нужен MSVC).
3. `po/<lang>.po` → `runtime/patch_<lang>.dat` (`rust-l10n po2dat` подпроцессом;
   запись атомарная) → `mods/NeonTranslatorDX/patch_<lang>.dat`.
4. В `mods/NeonTranslatorDX/`: `NeonTranslatorDX.dll`, `fonts/*.ttf`,
   `fonts/typography.json`, `patch_<lang>.dat`, `active_lang.txt` (без перевода
   строки), необязательный `dwmapi_real.dll`.
5. `dwmapi.dll` из репозитория → корень игры.
6. `install-manifest.json` — ПОСЛЕ копирования: размер и sha256 каждого файла
   (пути от корня игры, с `mods/...`). Без манифеста `--uninstall` отказывается
   что-либо удалять.

`--lang en` — native-режим: словарь не собирается и не кладётся, в
`active_lang.txt` пишется `en`.

## Удаление (`--uninstall`)

- читает манифест; удаляет только перечисленные файлы, причём лишь если sha256
  на диске совпал (изменённый вручную файл остаётся с предупреждением);
- дополнительно удаляет собственные артефакты в папке мода
  (`NeonTranslatorDX.log`, `dump_GUIDictionary.json`, `nolog.txt`), все
  `patch_*.dat` (после смены языка) и `dwmapi_real.dll`;
- удаляет манифест и опустевшие папки (`mods/NeonTranslatorDX/fonts`,
  `mods/NeonTranslatorDX`, `mods`) — непустые не трогает; никакого рекурсивного
  удаления;
- чужие файлы в `Managed/`, `mods/` и папке мода не затрагиваются.

## Переезд со старых раскладок (`--migrate`)

По умолчанию старые артефакты не трогаются (только предупреждение в плане).
С флагом деплой сначала ставит новую раскладку, затем:

- **переносит** из `Managed/` и старых `<игра>/NeonTranslatorDX/`,
  `<игра>/NeonTranslator/` всё, чего нет в новой папке: `patch_*.dat`, шрифты,
  `typography.json`, `dwmapi_real.dll` (свежая сборка имеет приоритет);
- удаляет по списку старые `Managed/`-артефакты: `NeonTranslatorRuntime.dll`,
  `NeonTranslatorDX.dll`, `patch_*.dat`, `active_lang.txt`, логи,
  `dump_GUIDictionary.json`, шрифты;
- удаляет старые корневые папки мода — только известные имена; папка исчезает,
  если опустела (чужой файл её сохранит);
- удаляет мусор сборки в корне: `dwmapi.exp`, `dwmapi.lib`, `dwmapi_real.dll`,
  `nul`.

Каждый шаг печатается строками `+ migrated: <путь>` и `- legacy: <путь>`.

## Проверка после деплоя

```bash
G="<игра>"; M="$G/mods/NeonTranslatorDX"
cat "$M/active_lang.txt"                          # ожидаемый код языка
sha256sum "$M/patch_ru.dat" runtime/patch_ru.dat  # хэши совпадают
cat "$M/install-manifest.json"                    # список поставленного
```

Затем перезапустить игру и смотреть `mods/NeonTranslatorDX/NeonTranslatorDX.log`
(`Lang: ru`, `Translations: N`).

## E2E языков в живой игре (`lang_e2e.mts`)

Проверяет, что каждый язык **реально поднимается и переводит интерфейс**, а не
только «словарь собрался». Игра должна быть закрыта (скрипт откажется работать с
запущенной); `active_lang.txt` пишется перед запуском и восстанавливается в
`finally`; в установку ничего не копируется.

```bash
# по умолчанию: 11 запусков (10 языков + контрольный en), ~3 мин
node .opencode/skills/deploy-translator/scripts/lang_e2e.mts
node .opencode/skills/deploy-translator/scripts/lang_e2e.mts --langs ru,de
node .opencode/skills/deploy-translator/scripts/lang_e2e.mts --no-shot
# один запуск: клики по плиткам страницы языка, ~40 с
node .opencode/skills/deploy-translator/scripts/lang_e2e.mts --switcher
```

Как читает результат: по байтовому offset `mods/NeonTranslatorDX/NeonTranslatorDX.log`
(скриншоты — клиентской области, DPI-aware, в `tmp/e2e/lang-<code>.png`).

PASS на язык (все пункты обязательны):

- `Lang: <code>` и `source:` оканчивается на `patch_<code>.dat` (не фолбэк
  `patch_ru.dat`);
- `Translations: N` == офлайн-оракул по **установленному** dat (оракул повторяет
  загрузчик: первый не-копийный ключ побеждает, регистр не важен);
- `Populate: replaced >= 8` и подписи `New Game` / `Options` / `Exit` совпадают с
  оракулом (в `en` — `Translations: 0` и никаких `Populate`);
- `Font: preload chain <code> = True`, `covered == needed`, `unrenderable 0`;
- `Switcher: ready (...)` со всеми 11 кодами;
- нет error-маркеров (`ERROR:`, `Switcher error:`, `Page … error`, `Fonts: …
failed/unavailable`, `Fonts: unrenderable`); `Overflow:` и `Fit: shrunk` —
  белый список (типографика, не дефект);
- скриншот 1300×780, не пустой (цвета/яркость), снят после init.

`--switcher` проверяет **сам переключатель**: один запуск, клик по чипу и по
плиткам всех языков; для каждого — `Lang switched: <code>`, `Translations`,
`Font chain`. Меню игры при этом остаётся прежним — это ожидаемо (страница
применяется после рестарта), поэтому UI языков `--switcher` НЕ доказывает.

Что e2e **не** покрывает:

- качество перевода (смысл, естественность) — только человек;
- вёрстку/читаемость (обрезка длинных строк, переносы, «тофу» редких глифов,
  CJK-интерлиньяж) — «unrenderable 0» покрывает только корпус словаря;
- экраны вне главного меню (диалоги, журнал, квесты, сохранения/загрузка) —
  нужен проход по игре или `qa_mode.txt` + `qa_log.txt`;
- кнопку ✓ `RestartGame` (её процесс запускает сама игра) — проверять отдельно.

Отчёты: `tmp/e2e/lang-e2e-restart-report.json` / `…-switcher-report.json`
(JSON с проверками по каждому языку).

## Файлы

- `scripts/deploy.mts` — вся логика: `planDeploy`/`executeDeploy`,
  `planUninstall`/`executeUninstall`, `planMigrate`/`planMigrateCopies`/
  `executeMigrate`, атомарные `writeAtomic`/`copyAtomic`, разбор CLI.
- `tests/deploy.test.mts` — тесты на фейковой установке в `tmp/` (раскладка,
  манифест, uninstall, migrate с переносом, паритет `.dat`).
- `scripts/lang_e2e.mts` — живой e2e языков (см. выше); `scripts/e2e_window.ps1`
  (DPI-aware окно: resize/move/click/close) и `scripts/shot_screen.ps1`
  (снимок клиентской области + проверка «не пусто» по цветам).
- `runtime/NeonTranslatorDX.dll`, `runtime/patch_<lang>.dat` — артефакты сборки
  (в git не попадают).
- `<игра>/dwmapi.dll` — лоадер; Steam «verify integrity» его удаляет → просто
  повторить деплой.
- `deploy.ps1` был легаси и удалён (2026-11-21, после порта на `.mts`).
