# NeonTranslatorDX Manager

Один exe для Windows 10/11 (Tauri 2: Rust-бэкенд + React 19 + StyleX) — это
**менеджер мода**, а не «инсталлятор + удалятор». Он находит игру в Steam,
показывает состояние мода и работает в **одном окне**: главная кнопка меняет
смысл («Установить» → «Обновить до X» → «Играть»), рядом «Удалить». Второй
путь — тот же единый `.7z` (`NeonTranslatorDX-Full-v<V>.7z`) без exe и скриптов:
манифест создаёт сам рантайм при первом запуске игры, поэтому оба способа
удаляются одинаково.

Требования владельца к окну — `docs/manager-requirements.md`; метрики игрового
UI, к которым приводим менеджер, — `docs/ui-kit.md`; дизайн-спека (часть
отменена R-2/R-3) — `docs/manager-ui-spec.md`.

## Поток

```text
Статус: игра найдена/нет, мод стоит/нет, версия, язык, целостность
  ├─ Главная кнопка   Установить → Обновить до X → Играть
  ├─ Удалить          только своё, при совпадении sha256, + пустые папки
  └─ Ссылки           Проверить файлы, Открыть папку игры
```

Установка, прогресс, результат, проверка и удаление происходят **на том же
экране**: прогресс — полосой под кнопкой (кнопка показывает проценты), результат —
строкой «Готово: записано N файлов», проверка — строкой вердикта, удаление —
подтверждением на месте. Никаких переходов между экранами.

Языков выбора нет: payload несёт словари всех 10 переводов плюс английский
оригинал. Список языков показан статично (флаги + родные названия), игра
запустится на языке интерфейса, если его словарь есть в пакете, иначе на
оригинале; смена языка — плашкой языка в правом нижнем углу игры. При обновлении активный язык сохраняется,
если его словарь остался в пакете.

## Раскладка

```text
<игра>/dwmapi.dll                    лоадер, единственный файл вне папки мода
<игра>/mods/NeonTranslatorDX/
  NeonTranslatorDX.dll               рантайм (scan-and-replace)
  0Harmony.dll                       вендоренный Harmony (MIT), хуки на текст
  dwmapi_real.dll                    цель форвардов прокси-лоадера
  fonts/*.ttf + typography.json
  patch_<lang>.dat                   все 10 переводов сразу
  active_lang.txt                    стартовый язык
  install-manifest.json              файл, размер, sha256, версия пакета
```

Файлы игры не изменяются и не удаляются: `uninstall` трогает только пути из
манифеста (`dwmapi.dll`, `mods/NeonTranslatorDX/**`) и только при совпадении
sha256, плюс собственные файлы рантайма в папке мода (`NeonTranslatorDX.log`,
`dump_GUIDictionary.json`, `nolog.txt`, `dwmapi_real.dll`). `README-INSTALL.md`,
`payload.json` и `fomod/` из архива в корне игры менеджер не удаляет — это файлы
архива, не установки.

Манифест (контракт v1, общий для менеджера и рантайма):

```json
{
  "version": 1,
  "payloadVersion": "2026.12.01",
  "lang": "ru",
  "installedAt": "2026-12-01T05:44:41.980Z",
  "files": [{ "path": "dwmapi.dll", "size": 13824, "sha256": "…" }]
}
```

Rust-парсер принимает и массив, и одиночный объект (PowerShell схлопывает
`@(x)`) и снимает UTF-8 BOM — иначе установка из старых ручных архивов не
удалялась бы.

## Команды (Rust)

- `status_mod(game_dir)` — установлен ли мод, версия пакета, язык, число файлов,
  краткая целостность (`ok` / `missing` / `modified` / `broken` / `unknown`).
  Битый манифест не роняет статус: возвращается `broken` + `problem`.
  Каждый вызов пишет строку в `NeonTranslatorDXManager.log` (рядом с exe, иначе
  в `%TEMP%`).
- `install_mod` — свежая установка: копирует payload, пишет `active_lang.txt`
  (стартовый язык) и манифест (атомарно).
- `update_mod` — установка поверх: файлы заменяются только если sha256
  отличается (`copied`/`skipped`), исчезнувшие из пакета свои файлы удаляются
  (sha256 сверяется с прошлым манифестом), манифест перезаписывается атомарно.
  Прерванный прогон безопасно повторить — уже скопированное пропускается, так
  что повтор доводит установку до конца (идемпотентность).
- `uninstall_mod` — удаляет только своё (манифест + sha256 + пустые папки).
- `verify_mod` — сверка sha256 всех файлов манифеста.

CLI собранного exe (поддержка/E2E, без явного пути игру не ищет):

```bash
./target/debug/NeonTranslatorDXManager.exe --status "<папка игры>"
./target/debug/NeonTranslatorDXManager.exe --verify "<папка игры>"
./target/debug/NeonTranslatorDXManager.exe --install "<папка игры>" [lang]
./target/debug/NeonTranslatorDXManager.exe --update "<папка игры>"
./target/debug/NeonTranslatorDXManager.exe --uninstall "<папка игры>"
./target/debug/NeonTranslatorDXManager.exe --shortcut
./target/debug/NeonTranslatorDXManager.exe --manager-copy
./target/debug/NeonTranslatorDXManager.exe --legacy-status
./target/debug/NeonTranslatorDXManager.exe --remove-old-manager
./target/debug/NeonTranslatorDXManager.exe --selftest [payload]
```

`--selftest` гоняет полный цикл во временной «игре»: install → status(ok) →
update меньшим payload (лишний файл удалён) → повторное обновление
(идемпотентно) → verify(ok) → uninstall(пусто). `--install` ставит из payload
бандла (язык по умолчанию `ru`), `--update` — поверх установленного.

## Дерево

```text
installer-ui/
  package.json, vite.config.ts, vitest.config.ts, tsconfig.json, index.html
  src/
    main.tsx, App.tsx, App.styles.ts, tokens.css
    i18n.ts, i18n.locales.ts       11 языков; en — эталон, остальные ключи типизированы
    core/
      types.ts                     контракт с Rust (camelCase)
      flow.ts                      reducer одного окна (чистый, тестируется)
      format.ts                    байты/путь/код языка
      diagnostics.ts               текст для «Скопировать диагностику»
    hooks/useManager.ts            связка reducer ↔ платформа (только эффекты)
    platform/                      tauri.ts / mock.ts / index.ts
    screens/Status.tsx             единственный экран (+ GameCard, status/NotFoundCard)
    components/                    GameTile, LanguageList, LangSwitcher, Links, License, Safety…
    ui/                            primitives (Button, Panel, Note, Badge, Chip, Skeleton, Row), icons, cx
  scripts/
    build_payload.mts              payload/ из артефактов репозитория или из архива
    build_full_archive.mts         единый NeonTranslatorDX-Full-v<V>.7z (README + fomod + payload.json)
    package_manager.mts            релиз: пакет + портативный exe (sha256 вшит)
    make_icons.mts                 исходный арт → icons/{icon.ico, *.png} + мелкие 16/24/32
    manual_e2e.mts                 E2E: распаковка → манифест рантайма → verify/uninstall
    manifest_harness.cs            консольный harness для реального ModManifest.cs
  core/                            Rust-ядро БЕЗ Tauri: detect/status/install/
                                   update/uninstall/verify
  src-tauri/                       тонкий слой: #[tauri::command] + прогресс + лог
```

## Сборка

Требования: Node 22+, Rust stable (MSVC), MSVC Build Tools, WebView2 Runtime,
7-Zip (только для payload из архива и для `.7z`).

```bash
cd installer-ui
npm install
npm run payload                  # installer-ui/payload: лоадер + DLL + 10 словарей + шрифты
npm run icons                    # иконки из арта: src-tauri/icons/{icon.ico, *.png}
npm run tauri dev                # окно с hot-reload (или npm run dev — браузер на моке)

# Из корня репозитория — портативный релиз:
npm run package -- --version 2026.12.06
# → dist/NeonTranslatorDX-Manager-v2026.12.06.exe (~6 МБ)
# → dist/NeonTranslatorDX-Full-v2026.12.06.7z (~5 МБ)
```

`npm run package` собирает payload, пакует solid `.7z` (`-mx=9 -m0=lzma2 -ms=on`,
проверка `7z t`), запускает `tauri build --no-bundle` и **не** делает NSIS.
Версия и sha256 пакета вшиваются в exe как строки — сам payload не вшит.

`npm run build` (tsc + vite) проверяет типы и собирает `dist/`, который Tauri
вшивает в бандл; `src-tauri/build.rs` следит за `dist/`, поэтому UI-правка
пересобирает exe (без этого cargo оставлял старый фронтенд — поймано 2026-11-25).

### Единый пакет — отдельно, по требованию

`tauri.conf.json` больше не содержит `bundle.resources`: exe не несёт 26 файлов.

- При первом «Установить» менеджер скачивает `NeonTranslatorDX-Full-v<V>.7z` с
  GitHub Releases (`releases/download/v<V>/…`), сверяет sha256, вшитый в exe (или
  вшитого значения) и распаковывает в
  `%LOCALAPPDATA%\NeonTranslatorDX\payload-<V>\` (temp → rename). В игру из него
  копируются только `dwmapi.dll` и `mods/NeonTranslatorDX/`.
- Источники: явный `--payload <dir>` → папка `payload/` рядом с exe (dev/офлайн) →
  кэш `%LOCALAPPDATA%` → скачивание. Скачивание с докачкой по Range и прогрессом.
- `--status/--verify/--uninstall` сеть не трогают и пакет не требуют.
- `npm run package:archive -- --version <V>` собирает только `.7z` (хэш печатается, в релиз не кладём).

### Иконки

Иконка — **гибрид `game-hybrid`**: родная иконка игры (вынута из ресурсов
`Third Crisis Neon Nights.exe`) для 48+, отдельные пиксельные рисунки для
16/24/32 на фирменном фиолетовом. Resize мастера для мелких размеров даёт кашу.

```bash
npm run icons -- --src assets/icon-game.png --small-dir assets/icon-small
```

`assets/icon-small/{16,24,32}.png` — отдельные рисунки (буква N на #B560F4),
48+ — из оригинала. `icon.ico` несёт 16/24/32/48/64/128/256 (все записи BMP
32 bpp: PNG внутри `.ico` не читает, например, `System.Drawing.Icon`), плюс PNG
16…512. Иконка окна на Windows берётся из ресурса exe (`tauri-build` берёт
`icons/icon.ico` из `bundle.icon`).

### Payload из архива

```bash
npm run payload -- --from ../dist/NeonTranslatorDX-Full-v2026.12.01.7z --version 2026.12.01
```

Из архива берутся только `dwmapi.dll` и `mods/NeonTranslatorDX/`; README,
`fomod/` и `payload.json` игнорируются (у менеджера свой манифест).

### Единый пакет (Nexus-clean, без скриптов)

```bash
npm run package:archive -- --version 2026.12.01 --reuse
# → dist/NeonTranslatorDX-Full-v2026.12.01.7z (+ .sha256)
```

`--reuse` берёт уже собранный `installer-ui/payload` (без него payload
перезапишется версией из архива). Внутри архива версия — дата релиза
(`2026.12.01`), версия менеджера — `2026.12.1`.

Состав: `dwmapi.dll` + `mods/NeonTranslatorDX/…` (включая `active_lang.txt=ru`)

- `payload.json` + `README-INSTALL.md` + `fomod/info.xml` +
  `fomod/ModuleConfig.xml`. **Ни одного** `.exe/.cmd/.ps1` — сканер Nexus такие
  архивы отправляет в карантин; состав проверяется до упаковки
  (`forbiddenEntries`), архив — `7z t`.

Гейт расхождений: sha256 `NeonTranslatorDX.dll` **внутри архива** обязан
совпасть с `runtime/NeonTranslatorDX.dll`, а `payload.json` — называть ту же
версию, что `--version`. Проверка идёт после упаковки и повторяется в
`npm run package -- --reuse` (инцидент 2026-12-05: ручной архив вёз старую DLL).

Установка = распаковать в папку игры. Манифест создаёт **сам рантайм**
(`ModManifest.cs`) при первом запуске: перечисляет файлы папки мода и лоадер с
sha256. Поэтому менеджер и `--uninstall` работают и для ручного пути, без
скрипта. Обновление = распаковать новый архив поверх: рантайм увидит, что
sha256 самой DLL в манифесте устарел, и пересоберёт манифест. Удаление =
удалить `dwmapi.dll` и `mods/NeonTranslatorDX/` (атомарно по папке) либо
«Удалить» в менеджере. Vortex ставит тот же архив через FOMOD.

`dwmapi.dll` — неизбежный лоадер (DLL-hijack): антивирус может ругаться на
подмену системной DLL, это известный паттерн, исходники прокси открыты
(`.opencode/skills/build-translator/source/dwmapi_proxy.c`). В README архива это
написано честно.

## Обновление payload (каждый релиз)

1. Пересобрать артефакты: `npm run build` (C# DLL) и `npm run po2dat -- <lang>`,
   при необходимости `npm run l10n:build`.
2. `cd installer-ui && npm run payload -- --version <YYYY.MM.DD>` — папка
   `payload/` перезаписывается целиком (версия пакета — дата релиза, напр.
   `2026.12.01`; версия менеджера в `package.json`/`tauri.conf.json` —
   `2026.12.1`).
3. Проверить отчёт: число файлов, список языков (все 10), размер.
4. `npm run package -- --version <YYYY.MM.DD>` (из корня) — exe + единый пакет
   `NeonTranslatorDX-Full-v<V>.7z`. NSIS не собирается, `.sha256` в релиз не публикуем.
5. Прогнать тесты и E2E (ниже): обновление обязано пережить меньший пакет и
   повторный запуск.

`payload.json` фиксирует версию, языки и дату сборки; статус сравнивает его
версию с `payloadVersion` манифеста и показывает «доступно обновление».

## Тесты

```bash
cd installer-ui
cargo test                       # Rust: detect/status/install/update/uninstall/verify
cargo clippy --all-targets       # линт Rust (0 предупреждений)
npm test                         # vitest: reducer, локали, экран статуса, App
npm run build                    # tsc + vite (типы и StyleX)
npm run test:archive             # единый .7z: раскладка, payload.json, гейт DLL/версии
node --test scripts/make_icons.test.mts             # контейнер .ico, BMP-запись
node scripts/manual_e2e.mts      # распаковка → манифест рантайма → verify/update/uninstall
```

Rust-тесты `payload`: нормализация версии, проверка sha256, распаковка архива в кэш
(temp → rename, повторный прогон заменяет), отказ на архиве без payload,
офлайн-папка `payload/` побеждает сеть. `NTDX_SOLID_ARCHIVE=<путь> cargo test`
дополнительно проверяет реальный solid-архив релиза.

Rust-тесты `update_mod`: замена/добавление/удаление файла и сходимость
состояния, повторный прогон (0 записей), докат после «обрыва» (файл уже
скопирован, манифест старый), сохранение языка и фолбэк при удалённом словаре.
`status_mod`: нет мода, стоит и цел, изменён/нет файлов, битый манифест.

### Обратная связь

В футере менеджера — кнопка «Нашли ошибку? GitHub Issues»: открывает форму
`.github/ISSUE_TEMPLATE/bug_report.yml` в браузере. Открытие идёт через
Rust-команду `open_url`, которая разрешает только `https://github.com/Domovikx/`
и `https://domovikx.github.io/` — вебвью не может запустить произвольный URL.
Форма спрашивает язык, версию, где проблема, шаги и лог.

### E2E на живой игре

Безопасный автоматический прогон — `--selftest`: он работает во временной
«игре» и реальную установку не трогает.

```powershell
$MGR = "installer-ui\target\release\NeonTranslatorDXManager.exe"
& $MGR --selftest
```

Приёмка на живой игре выполняется вручную: `--install "<игра>"`, `--status`,
`--verify`, `--uninstall` и повторный `--status` (мод не установлен). Файлы игры
не должны измениться.

## Сертификата нет (неподписанный exe)

Подписи сейчас **нет**: exe портативный и неподписанный. Windows может показать
«Открыть файл — предупреждение системы безопасности» («Не удается проверить
издателя») → нажмите **«Запустить»**; в варианте SmartScreen — «Windows protected
your PC» → **More info → Run anyway**. Чтобы предупреждение не повторялось,
снимите галочку «Всегда спрашивать при открытии этого файла» или запускайте с
ярлыка: менеджер сам копирует себя в
`%LOCALAPPDATA%\NeonTranslatorDX\NeonTranslatorDX Manager.exe` (без метки
Mark-of-the-Web), и ярлык ведёт на копию. Админ-прав менеджер не просит
(манифест `asInvoker`, UAC нет) и ничего не ставит в систему.
Когда появится сертификат — подписывать **exe менеджера** (NSIS больше не нужен):

```powershell
signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 `
  /f certificate.pfx /p <пароль> `
  "target\release\NeonTranslatorDXManager.exe"
```

- Сертификат — OV/EV Code Signing; EV быстрее снимает SmartScreen, OV с
  накопленной репутацией тоже работает.
- Подпись не отменяет SmartScreen-предупреждение для нового издателя — это
  репутация, а не ошибка подписи.
- `dwmapi.dll` (прокси-лоадер) подписывать нечем и не нужно; антивирусы могут
  ругаться на DLL-hijack — ожидаемо, лечится README и отправкой false positive.
- Архив `.7z` не подписывается; публикуйте SHA-256 рядом с релизом.

## Что осталось

- **Подпись exe** (сертификат OV/EV) и проверка антивирусами — см. «Что
  подписывать». Без подписи SmartScreen предупреждает о новом издателе.
- Обновление «по кнопке» из сети (сейчас — новый exe + пак).
- `--migrate` со старых раскладок (`Managed/`, `NeonTranslator/`).
- Портативный режим (папка мода вне игры) — по отзывам.

Код менеджера — MIT, как и остальные инструменты репозитория (см. `LICENSE`).
