# BUG-0062 — Копия менеджера в профиле наследует Mark-of-the-Web

- **Статус:** FIXED
- **Серьёзность:** major
- **Приоритет:** P1
- **Область:** Менеджер / запуск
- **Дата:** 2026-12-07
- **Версия/сборка:** 2026.12.06

## Что видно

Менеджер копирует себя в `%LOCALAPPDATA%\NeonTranslatorDX\Manager.exe`, но копия
сохраняет поток `Zone.Identifier` (MotW) от скачанного exe. Значит ярлык из
профиля **снова** может показать «Открыть файл — предупреждение безопасности»,
хотя текст в UI намекает, что копия решает проблему.

## Доказательства

- Прогон 2026-12-07: `Get-Item -Stream *` на `%LOCALAPPDATA%\NeonTranslatorDX\Manager.exe` показывает `Zone.Identifier`.
- Отчёт тестировщика, P1.

## План

1. При само-копировании удалять ADS: `DeleteFileW(path + ":Zone.Identifier")`
   (или `Remove-Item -Stream`), игнорируя ошибку.
2. Текст: «предупреждение может появиться один раз — снимите «Всегда спрашивать»
   или запускайте с ярлыка».
3. Тест: копия не имеет `Zone.Identifier` (Windows-тест).

## История

- 2026-12-07 — заведён по финальному прогону.
- 2026-12-07 — исправлено:
  - `installer-ui/core/src/fsutil.rs` — `strip_motw(path)`: `fs::remove_file`
    на `<path>:Zone.Identifier` (внутри — `DeleteFileW`), ошибки игнорируются
    (нет потока/нет прав не валят запуск). Вне Windows — no-op.
  - `installer-ui/src-tauri/src/lib.rs` — `install_manager_copy` снимает MotW
    после `copy_atomic`, а также при актуальной копии и при запуске из копии
    (лечит уже сохранённые копии прошлых сборок).
  - UI: `managerCopyPrompt` (11 языков) — «предупреждение может появиться ещё
    раз — снимите «Всегда спрашивать» или запускайте с ярлыка», показывается
    под строкой «Менеджер сохранён».
  - Тесты: `fsutil::tests::copy_inherits_motw_and_strip_removes_it` (копия
    наследует ADS — баг воспроизведён; после `strip_motw` потока нет),
    `strip_motw_without_stream_is_noop`, `manager_copy_name_is_human_readable`.
  - Живой прогон из temp с источником, помеченным `Zone.Identifier`: копия
    создана, `Get-Item -Stream *` на копии показывает только `:$DATA`.
