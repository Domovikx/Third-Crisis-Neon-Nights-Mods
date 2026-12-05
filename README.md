# Third Crisis: Neon Nights — локализация

> **18+ ONLY**
> Репозиторий содержит материалы (диалоги, UI, описания) из игры **Third Crisis: Neon Nights** —
> произведения для взрослых. Весь контент предназначен исключительно для лиц старше 18 лет.
> Администрация GitHub допускает такой контент в художественных и образовательных целях согласно
> [Acceptable Use Policies — Sexually Obscene Content](https://docs.github.com/en/site-policy/acceptable-use-policies/github-sexually-obscene-content).
>
> _If you are under 18, please leave this repository._

Инструменты для извлечения, перевода и рантайм-подмены текста игры
**Third Crisis: Neon Nights** (Anduo Games): дамп Unity-ассетов на Rust → POT/PO-хаб →
словари `.dat` → рантайм на C# (scan-and-replace через лоадер `dwmapi.dll`).

**Теги:** `Third Crisis Neon Nights` `русская локализация` `русификатор` `Russian translation`
`Anduo Games` `Unity 2022.3` `PlayMaker` `визуальная новелла` `киберпанк` `TypeScript` `Rust`
`dwmapi loader`

## Про игру

**Third Crisis: Neon Nights** — приквел к Third Crisis, действие через три года после мирового
кризиса. Киберпанк-метрополия Neon City, коррумпированное правительство GAG, наёмница Зои Мэдисон.
RPG / визуальная новелла на Unity 2022.3.62f3 (URP) со скриптингом PlayMaker FSM.

- Steam: https://store.steampowered.com/app/3400350/Third_Crisis_Neon_Nights/
- Itch.io: https://anduogames.itch.io/third-crisis-neon-nights

## Состояние

Репозиторий переехал из папки игры (старый `NeonTranslator` — **DEPRECATED**). Миграция
**Python → TS → TS + Rust** завершена: Python в проекте больше нет, а текстовый пайплайн
(дамп, POT/PO, `.dat`, QA) работает на Rust. Новый код — `.mts` или `.rs`.

Продукт — **текстовые переводы**: 10 переводов плюс английский оригинал, по 17 271 переводимой
строке на язык (0 пустых, 2026.12.01). Озвучка в продукт не входит: решение владельца
2026-11-26 (`tasks/2026-11-26-voiceover-shelved.md`); наработки лежат в `voice-refs/` и
`config/emotions.json`, в релиз не идут.

История переезда (архив, снимок 2026-11-21) — `docs/migration.md`; контракт POT —
`docs/pot-contract.md`, конфиги — `docs/config.md`; правила для агентов — `AGENTS.md`.

## Стек: TypeScript + Rust

Проект намеренно использует **оба языка** и показывает, где каждый силён.

- **TypeScript** — продукт и обвязка: PO-парсер и правила проверок, QA-очередь и HTML-отчёты,
  перевод, сборка, деплой, сайт, CLI.
- **Rust** — вычисления с плотными данными: декодер контейнеров Unity (свой LZ4/LZMA, единственная
  зависимость — `lzma-rs`), сборка дампа, POT/PO/`.dat` и вычислительное ядро QA перевода
  (2.6–3.7× быстрее TS и без упора в память на корпусах в сотни МБ).

Замер на реальной игре (163 ассета, 507 415 объектов, два прогона, `docs/rust-vs-ts.md`):

| Что              | TypeScript | Rust   | Разница  |
| ---------------- | ---------- | ------ | -------- |
| Байтовый уровень | 145.2 с    | 48.0 с | **3.0×** |
| Пиковая память   | 1306 МБ    | 483 МБ | **2.7×** |
| Весь пайплайн    | 119.3 с    | 57.5 с | **2.1×** |

Таблица — замер 2026-11-22 против TS-реализаций, которые **удалены 2026-11-24**: рабочая
версия осталась на Rust, а эталон заморожен в золотые фикстуры (`*/test_data/`,
`scripts/golden/`, `sha256` выходов). Паритет проверяется побайтово: дамп (149 файлов)
и POT (один `sha256`) обязаны совпасть со слепком.

Один рабочий путь: `npm run dump` (Rust-декодер + сборка на Rust).

## Рамки и языки

- **Только текст.** В пакет входят все 10 переводов и английский оригинал; выбор языка —
  в игре плашкой языка в правом нижнем углу, озвучка и графика остаются оригинальными.
- Оригинал — английский (`po/template.pot`), переводы — `po/<code>.po`. В POT 39 146 записей:
  17 271 переводимая строка, остальное — `#, skip` (имена ассетов и технический шум).
- Набор и порядок языков — `config/language-priority.mts` (источник; JSON рядом —
  генерируемый артефакт). Статистика Steam, окт. 2026:
  `en` (источник) → `zh` → `ru` → `es` → `pt` → `de` → `ja` → `fr` → `pl` → `ko` → `it`.
  Проверка соответствия: `node scripts/languages.mts --check`.
- Выбор языка в игре — собственная панель (штатный селектор разработчики скрыли).

## Пайплайн

```text
npm run dump ──→ tmp/dump/ (JSONL, вне гита)
        │
        ▼
npm run potgen -- --update ──→ po/template.pot (источник правды, 17 271 переводимая строка)
        │
        ▼
po/<lang>.po ──→ npm run po2dat ──→ runtime/patch_<lang>.dat (JSON-lines)
        │
        ▼
npm run deploy ──→ <игра>/dwmapi.dll + <игра>/mods/NeonTranslatorDX/
                   (DLL + patch + шрифты + active_lang.txt + манифест)
```

Рантайм читает **один** `patch_<lang>.dat`; переводы живут в памяти, бинарники игры не
модифицируются. Штатного переключателя языка в игре нет — встроен свой оверлей:
плашка языка в правом нижнем углу открывает панель.

## Быстрый старт

```bash
npm install
npm --prefix site install        # лендинг живёт отдельным пакетом
npm run check:game               # найти установку игры (или задать TCNN_GAME_DIR)
npm run check:langs              # языки в po/ совпадают с приоритетом
npm run po2dat -- ru             # po/ru.po -> runtime/patch_ru.dat
npm run build:site               # собрать лендинг (Vite + React, 11 языков; цифры — из po/)
npm run mod:install              # план установки в игру (dry-run)
npm test                         # тесты (node --test)
npm run verify                   # полный локальный гейт: типы, линт, формат, тесты, e2e
```

Для менеджера нужен отдельный `npm --prefix installer-ui install` (см. `installer-ui/README.md`).

Путь к игре: переменная `TCNN_GAME_DIR`, иначе автопоиск по Steam-библиотекам
(`scripts/game_dir.mts`). Репозиторий больше **не** живёт внутри папки игры.

## Сайт и установка

- **Сайт (GitHub Pages).** `site/` — Vite + React 19 + StyleX + i18next по FSD
  (`app > widgets > features > shared`, у каждого слайса `index.ts`, стили в
  `<Компонент>.styles.ts`). 11 языков с переключателем и флагами (`public/flags/`,
  circle-flags MIT), авто-определение по браузеру, мета-теги синхронизируются при
  смене языка. Цифры и порядок языков генерирует `scripts/site_data.mts` из
  `po/*.po` и `config/language-priority.json` (`site.generated.ts`) — руками не
  правятся. Команды: `npm --prefix site run dev`, `npm run build:site`,
  `npm run test:site` (Playwright: FSD-страж, структура, локали, переключатель).
  Публикация — workflow `pages` (собирает `site/dist`).
- **Менеджер (exe).** `installer-ui/` — `NeonTranslatorDX Manager` на Tauri 2
  (Rust + React 19 + StyleX): находит игру по Steam, показывает состояние мода и
  работает в **одном окне**: главная кнопка меняет смысл («Скачать пакет и
  установить» → «Установить» → «Обновить до X» → «Играть»), рядом «Удалить»,
  проверка файлов — ссылкой. Языки — статичный список всех 10 переводов; игра
  стартует на языке интерфейса (если он есть в пакете), иначе на оригинале,
  смена — плашкой языка в правом нижнем углу игры. Манифест `install-manifest.json`
  (sha256 + версия пакета) — общий с ручным `.7z` (там манифест создаёт рантайм при
  первом запуске), поэтому удаление одинаковое.
  **Менеджер — портативный exe (~6 МБ), без установщика**: никакого NSIS, UAC и
  записи в Program Files/реестр. Словари не вшиты: при первом «Установить»
  менеджер скачивает `payload-<V>.7z` (~5 МБ) с GitHub Releases, сверяет sha256 и
  распаковывает в `%LOCALAPPDATA%\NeonTranslatorDX\payload-<V>\`. Повторно пакет
  не качается; новая версия — новый пакет. Если рядом с exe лежит папка
  `payload/`, сеть не нужна (dev/офлайн). Иконка — гибрид `game-hybrid`: родная
  из игры для 48+ (`assets/icon-game.png`), отдельные 16/24/32 в
  `assets/icon-small/` (команда сборки — в `installer-ui/README.md`). Требования к
  окну — `docs/manager-requirements.md`, метрики игрового UI — `docs/ui-kit.md`.
  Сборка релиза — `npm run manager:portable`; `--verify/--status/--uninstall`
  работают офлайн. Ручной архив (`npm run manual`) — без `.exe/.cmd/.ps1`, FOMOD
  для Vortex. См. `installer-ui/README.md`.
- **CLI-план.** `installer/install.mts`: находит игру, сверяет язык с
  приоритетом, показывает план раскладки (`--apply` выполняет через `deploy.mts`;
  отдельной второй реализации копирования нет).

## Структура

- `.opencode/skills/` — самодостаточные скиллы пайплайна (дамп, POT/PO/DAT, перевод, QA,
  сборка, деплой); полный список и правила — `AGENTS.md`
- `po/` — `template.pot` и `<lang>.po`: источник правды по текстам
- `fonts/` — TTF и `typography.json` для латиницы, кириллицы и CJK
- `config/` — конфиги в `.mts` (источник) и JSON-артефакты для Rust/рантайма
- `runtime/` — артефакты сборки (DLL, `patch_*.dat`), в git не попадают
- `scripts/` — общие скрипты репозитория
- `tools/` — Rust-крейты (`rust-decoder`, `rust-qa`, `rust-l10n`, `rust-lint`)
- `installer/` — CLI-план установки; `installer-ui/` — менеджер (Tauri 2)
- `site/` — лендинг (Vite + React + StyleX)
- `docs/` — архитектура, контракты данных, дизайн менеджера
- `tasks/` — очередь задач; `bugs/` — журнал дефектов
- `voice-refs/` — архив рефов для отложенной озвучки (в продукт не входит)
- `tmp/` — временное (не коммитится)

## Технологии

- Unity 2022.3.62f3 (URP), .NET 4.x (Mono), IL2CPP не используется
- Фреймворк игры: ANToolkit; логика: PlayMaker FSM
- Addressables: 107 `.bundle` (LZ4HC)
- Рантайм: собственный `NeonTranslatorDX.dll` (scan-and-replace; Harmony вендорится)
  плюс лоадер `dwmapi.dll` (DLL-hijack, тот же класс решения, что BepInEx/doorstop,
  но без самого BepInEx)
- Пайплайн: TypeScript (`.mts`, Node 22+) + Rust (дамп, POT/PO/DAT, QA, линт);
  C# — только рантайм

## Требования

- Node.js 22+
- Rust stable (MSVC) — для Rust-инструментов
- .NET Framework SDK (`csc.exe`) — для сборки DLL
- MSVC Build Tools (`cl.exe`) — для сборки прокси `dwmapi.dll`
- 7-Zip — для сборки `.7z`
- Лицензионная копия игры

## Лицензия

- **Код инструментов** (сборка, экстрактор, дампер, рантайм, установщик) — [MIT](LICENSE).
  Лицензия покрывает **только код**: ассеты игры, тексты, персонажи и голоса ею
  не лицензируются.
- **Файлы перевода** (`po/*.po`, собранные `patch_*.dat`) —
  [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): свободно с указанием авторства,
  без коммерческого использования.
- **Фан-статус, голоса и порядок удаления** — [NOTICE-FANWORK.md](NOTICE-FANWORK.md)
  (русский и английский): некоммерческая фан-работа, голоса синтезированы ИИ,
  референс-аудио не распространяется, удаление по первому требованию.

Перевод — неофициальная фанатская работа, не связанная с разработчиками. Все права на игру
принадлежат [Anduo Games](https://store.steampowered.com/app/3400350/Third_Crisis_Neon_Nights/).
Для использования перевода нужна лицензионная копия игры.

## Где посмотреть

- **Сайт (опубликован):** https://domovikx.github.io/Third-Crisis-Neon-Nights-Mods/ — 11 языков
  (en + 10 переводов).
- **Релиз:** https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases/tag/v2026.12.05
  - `NeonTranslatorDXManager-2026.12.05.exe` — портативный менеджер (~6 МБ, без установщика);
  - `payload-2026.12.05.7z` (+ `.sha256`) — пак словарей (~5 МБ), скачивается менеджером;
  - `NeonTranslatorDX-v2026.12.05-manual.7z` — ручная установка без исполняемых файлов.
- **Неподписанный exe.** Сертификата нет. Windows может показать окно «Открыть
  файл — предупреждение системы безопасности» («Не удается проверить издателя») —
  нажмите **«Запустить»**. В варианте SmartScreen («Windows protected your PC») —
  **More info → Run anyway**. Чтобы окно не повторялось, снимите галочку «Всегда
  спрашивать при открытии этого файла» или держите exe в постоянной папке:
  менеджер копирует себя в `%LOCALAPPDATA%\NeonTranslatorDX\Manager.exe` и создаёт
  ярлык уже на копию. Админ-прав менеджер не просит (манифест `asInvoker`, UAC
  нет), пишет только в папку игры и `%LOCALAPPDATA%\NeonTranslatorDX\`.
- **Менеджер локально:** `cd installer-ui && npm install && npm run tauri dev`; портативный
  exe — `npm run manager:portable` из корня (`dist/NeonTranslatorDXManager-<V>.exe`).
  Браузерный мок без Tauri: `cd installer-ui && npm run dev`.
- **Рефы озвучки:** `voice-refs/` — архив подготовки (озвучка отложена, в релиз не входит).
