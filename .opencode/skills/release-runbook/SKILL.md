---
name: release-runbook
description: >-
  Чек-лист выпуска TCNN (NeonTranslatorDX): какие версии и в каких местах
  обновлять, как собрать пейлоад/менеджер/ручной архив, обновить лендинг и
  руководство Steam, опубликовать GitHub-релиз. Включает аудит версий
  (`scripts/version_audit.mts`), который ловит расхождения до публикации.
  Use when: «собираем релиз», «новая версия», «обнови версию», «что где
  обновить при релизе», после крупной пачки фиксов.
---

# release-runbook — выпуск новой версии

**Зачем.** Версия живёт в пяти файлах и трёх внешних местах. Забыть одно —
норма (2026-12-03 забыли версию на лендинге, а Cargo.toml отставал на релиз).
Скилл фиксирует список мест и даёт машинную проверку.

## Версия — одна: дата релиза `YYYY.MM.DD`

Решение владельца 2026-12-04: **никаких `YYYY.MM.N`**, версия пакета и менеджера —
одна дата (`2026.12.04`). Где это технически невозможно — semver:

- `installer-ui/package.json`, `tauri.conf.json`, `Cargo.toml` — **`2026.12.4`**
  (semver запрещает ведущий ноль в числовом идентификаторе; день без нуля);
- имена артефактов, `payload.json`, тег релиза, лендинг — **`2026.12.04`**.

`scripts/version_audit.mts` сравнивает версии с нормализацией (`2026.12.4` ≡
`2026.12.04`), поэтому расхождением это не считается.

## Карта каналов

Полный список внешних мест (лендинг, GitHub Release, README, Steam-руководство
и обсуждение, Nexus, Boosty, Patreon) — что там живёт, что обновляется само,
что руками и как проверить: **`docs/channels.md`**. При релизе сверяйся с его
чек-листом, а не с памятью.

## Места, где версия обязана обновиться

| #   | Место                              | Файл                                                      | Обязательно совпадает       |
| --- | ---------------------------------- | --------------------------------------------------------- | --------------------------- |
| 1   | Лендинг (то, что видит посетитель) | `scripts/site_data.mts` → `SITE_VERSION`                  | с пакетом                   |
| 2   | Подвал менеджера `v…`              | `installer-ui/package.json` → `version`                   | с менеджером                |
| 3   | Метаданные приложения              | `installer-ui/src-tauri/tauri.conf.json` → `version`      | с менеджером                |
| 4   | Rust-крейт менеджера               | `installer-ui/src-tauri/Cargo.toml` → `[package] version` | с менеджером                |
| 5   | README, раздел «Релиз»             | `README.md` (ссылка на тег + имена ассетов)               | с пакетом                   |
| 6   | GitHub Release                     | тег `v<пакет>`, заметки EN, три ассета                    | с пакетом                   |
| 7   | Руководство Steam                  | заголовок `[0.5.8+] …` и «game 0.5.8» в описании          | с **версией игры**, не мода |
| 8   | Nexus (если публикуем)             | версия файла на странице мода                             | с пакетом                   |
| 9   | Посты Boosty/Patreon               | «вышел <версия>» в тексте                                 | с пакетом                   |

Проверка внутренних (1–5): `node scripts/version_audit.mts --expect <версия>` —
падает на расхождениях. Без `--expect` просто печатает таблицу и `dist/`.

## Порядок выпуска

0. **Аудит до всего**

   ```bash
   node scripts/version_audit.mts --expect YYYY.MM.DD
   ```

   Расхождения 1–5 чинить здесь, а не после сборки.

0.5 **Аудиты потеряшек** (решение владельца 2026-12-04: ловить оптом, а не по
одному скрину). Все три — не блокирующие, но их цифры идут в релиз:

```bash
node .opencode/skills/extract-text/scripts/untranslated_audit.mts   # msgstr == msgid
node .opencode/skills/extract-text/scripts/names_audit.mts          # латиница в именах
node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts    # строки, собранные в рантайме
```

`runtime_gap_audit` — тот, что закрывает класс CLASS-1
(`bugs/BUG-CLASS-runtime-strings.md`): PlayMaker `BuildString` в дампе и
`{0}`-форматы в `Assembly-CSharp.dll`, которых нет ни в POT, ни в
`runtimeTemplates`. Новые `gap` → строки в таблицу класса → **один коммит на
батч**, не по кейсу.

1. **Поднять версии** (одна дата `YYYY.MM.DD`; в semver-файлах день без нуля
   — `YYYY.MM.D`): `installer-ui/package.json`, `tauri.conf.json`,
   `Cargo.toml`, `scripts/site_data.mts`, README.

2. **Тесты и данные** — обязательно до сборки:

   ```bash
   npm test && npm run typecheck && npm run pot:check
   ```

3. **Пейлоад** (DLL + 10 `patch_*.dat` + шрифты):

   ```bash
   npm run payload
   ```

4. **Портативный менеджер + единый пакет** (NSIS не собираем):

   ```bash
   npm run package -- --version YYYY.MM.DD
   ```

   Итог: `dist/NeonTranslatorDX-Manager-v<V>.exe` (~6 МБ, без установщика) и
   `dist/NeonTranslatorDX-Full-v<V>.7z` (~4.9 МБ, solid `-mx=9`
   -m0=lzma2`). Один архив ставится и менеджером, и руками.
Проверка после сборки автоматическая: `--status`из временной папки (без
payload и сети), отсутствие`requireAdministrator`в exe и гейт расхождений
(sha256 DLL внутри архива ==`runtime/NeonTranslatorDX.dll`, `payload.json`
   в корне называет ту же версию).

5. **Лендинг**:

   ```bash
   npm run build:site          # regen site.generated.ts + сборка
   npm run test:site           # e2e, если менялись тексты
   ```

   Коммит + пуш → GitHub Pages пересобирается сам.

6. **Проверка ассетов**: `sha256` и размеры, `7z t` (внутри сборки уже
   прогоняется), что в архиве нет `.exe/.cmd/.ps1` (Nexus-чистота).
   `sha256` архива обязан совпадать с тем, что вшит в exe (`TCNN_PAYLOAD_SHA256`)
   пакетом.

7. **Публикация релиза**: тег `vYYYY.MM.DD`, заметки на английском, ссылка на
   лендинг, ровно три ассета: `NeonTranslatorDX-Manager-v<V>.exe`,
   `NeonTranslatorDX-Full-v<V>.7z` (без `.sha256`: хэш вшит в exe).
   После публикации — обновить README (п. 5).

8. **Внешние места**: руководство Steam (версия игры!), Nexus, Boosty/Patreon.

## Приёмка

- `node scripts/version_audit.mts --expect YYYY.MM.DD` — зелёный.
- Лендинг показывает новую версию (`site.generated.ts` → `SITE_VERSION`).
- В менеджере подвал `vYYYY.MM.D`.
- Exe ~6 МБ, без NSIS/элевации; `NeonTranslatorDX-Full-v<V>.7z` ~4.9 МБ,
  sha256 сходится, DLL внутри архива == `runtime/NeonTranslatorDX.dll`.
- В архиве 10 языков + шрифты, запускается установка/удаление.
- Руководство Steam: заголовок с версией игры, ссылка на лендинг живая.

## Кайдзен

Нашёл новое место, где живёт версия, или шаг, который забывается, — строка в
`MAP.md` и, если можно, в `scripts/version_audit.mts` (чтобы проверялось
машинно, а не памятью).
