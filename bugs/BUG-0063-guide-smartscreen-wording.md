# BUG-0063 — Гайд описывает не то окно предупреждения Windows

- **Статус:** FIXED
- **Серьёзность:** major
- **Приоритет:** P1
- **Область:** Steam-гайд / тексты
- **Дата:** 2026-12-07

## Что видно

В разделе Install: «Windows may warn … **More info → Run anyway**». На практике
Windows 11 показывает **«Открыть файл — предупреждение системы безопасности»**,
«Не удается проверить издателя», кнопки **«Запустить» / «Отмена»**, без
«Подробнее». Лендинг и менеджер уже переписаны на оба варианта, гайд — нет.

## Доказательства

- Скрин `tmp/e2e/user-journey-3/…`; отчёт 2026-12-07.
- `docs/steam-guide-draft.md`, живой гайд (раздел Install).

## План

1. Заменить формулировку: «нажмите **Запустить** (Run); если вместо него
   SmartScreen — **More info → Run anyway**», плюс совет снять «Всегда
   спрашивать» / запускать с ярлыка.
2. Синхронизировать `docs/steam-guide-draft.md` и живой гайд (API разделов).

## История

- 2026-12-07 — заведён по финальному прогону.
- 2026-12-07 — исправлено в `docs/steam-guide-draft.md` (EN + RU, раздел
  Install): «press **Run**; if SmartScreen appears instead, press **More info
  → Run anyway**», плюс «The warning may appear once more — untick “Always ask
  before opening this file”, or launch the manager from the shortcut it
  creates». Формулировка совпадает с `securitySmartScreen` менеджера и лендинга
  (один смысл, три поверхности). Живой Steam-гайд обновляет владелец.
