# BUG-0064 — Мелкие расхождения текстов гайда и ручного пути

- **Статус:** FIXED
- **Серьёзность:** minor
- **Приоритет:** P2
- **Область:** Steam-гайд / ручной архив
- **Дата:** 2026-12-07

## Что видно (из прогона 2026-12-07)

1. Гайд: «All ten translations install at once — **nothing extra to download**»,
   хотя при первой установке менеджер качает пак 4,7 МБ. Лучше: «пак со всеми
   языками скачивается один раз при установке».
2. Гайд: «The first launch uses your **Steam interface language**» — на деле
   менеджер берёт язык своего UI, а ручной архив всегда стартует с `ru`.
3. Ручной путь оставляет в корне игры `README-INSTALL.md`, `payload.json`,
   `fomod/`; README говорит «можно удалить», но не все дочитают.
4. Гайд не даёт прямой ссылки на exe — только лендинг/GitHub.
5. Менеджер в профиле называется просто `Manager` в диспетчере задач.
6. Удаление убирает `user-config.json` — в UI об этом не сказано.
7. При установке CJK-плитки языков на секунду пустые (шрифты ещё не
   зарегистрированы).

## План

- П.1–2, 4 — правки текстов гайда (+ `docs/steam-guide-draft.md`).
- П.3 — уточнить README-INSTALL: «эти три файла служебные, удаляются сразу
  после распаковки»; либо сложить `payload.json` в папку мода (решить).
- П.5 — при копировании задать имя процесса/окна «NeonTranslatorDX Manager».
- П.6 — короткая строка в UI: «настройки менеджера будут удалены».
- П.7 — предзагрузка шрифтов до отрисовки списка языков (косметика).

## История

- 2026-12-07 — заведён по финальному прогону.
- 2026-12-07 — исправлено:
  - П.1 (пак): `docs/steam-guide-draft.md` — «The full pack with all ten
    translations is downloaded once on the first install» (EN + RU); в UI
    `langsIncluded` — «полный пакет скачивается один раз при установке» вместо
    «скачивать отдельно ничего не нужно».
  - П.2 (язык): гайд — «On the first launch the game starts in the manager's
    interface language (the manager follows your system language); if you
    installed the 7z by hand, it starts in Russian (`ru`)».
  - П.3 (служебные файлы): `README-INSTALL.md` — «Эти три файла —
    `README-INSTALL.md`, `payload.json`, `fomod/` — служебные: после
    распаковки их можно удалить» (сразу после шагов установки).
  - П.4 (прямой exe): гайд, раздел Links — ссылка
    `…/releases/download/v2026.12.06/NeonTranslatorDX-Manager-v2026.12.06.exe`
    - оговорка, что лендинг всегда даёт последнюю версию.
  - П.5 (имя процесса): копия в профиле — `NeonTranslatorDX Manager.exe`
    (`MANAGER_COPY_NAME` в `lib.rs`); старая `Manager.exe` удаляется, если не
    запущена. `Get-Process` на запущенной копии: `ProcessName`,
    `MainWindowTitle`, `Description` — все «NeonTranslatorDX Manager».
  - П.6 (настройки): UI `uninstallSettingsNote` (11 языков) под действиями —
    «Настройки менеджера хранятся вместе с модом и будут удалены вместе с ним».
  - П.7 (CJK-плитки): базовый `--font-text` получил фолбэки Microsoft
    YaHei / Yu Gothic UI / Malgun Gothic / Noto; чипы и пункты переключателя
    несут `lang`, `chipLanguage`/`item` вычисляют `var(--font-text)` на месте;
    в `index.html` — невидимый прогревающий узел с 中文 日本語 한국어 (без сети и
    без роста времени старта).
  - Тесты: `screens.test.tsx` — совет про повторное предупреждение и строка про
    настройки при удалении.
