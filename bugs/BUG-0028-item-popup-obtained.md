# BUG-0028 — «Neon Bliss obtained»: попап предмета остаётся английским

- **Статус:** FIXED (проверить в игре)
- **Серьёзность:** minor
- **Область:** Перевод / рантайм-сборка строк
- **Дата:** 2026-12-01
- **Версия/сборка:** игра build 26387111, мод `2026.12.01`
- **Окружение:** Windows 11, язык интерфейса ru

## Что видно

Попап полученного предмета: название переведено в словаре
(`Neon Bliss` → «Неоновое блаженство»), но уведомление целиком английское:
**«Neon Bliss obtained»**.

## Причина

`Assembly-CSharp.dll` (#US) рядом с `ItemPopupCanvas` содержит литерал
`" obtained"` — игра склеивает имя предмета и этот суффикс в рантайме. Цельной
строки нет в POT; правило шаблонов её не знало.

## Ресёрч аналогов

Тот же механизм — «имя + короткий суффикс/префикс»:

| Строка                                | В POT |
| ------------------------------------- | ----- |
| `{name} obtained`                     | нет   |
| `I need {requirement} to equip this!` | нет   |
| `{version} is now available to play!` | нет   |

Проверено, что не потеряны (в POT есть): `Are you sure you want to delete your
save?`, `You cannot overwrite a save called '`, `'! Create a new save!`,
`Create New Save File?`.

## Правка

- `config/ui-language-page.mts` — три шаблона в `runtimeTemplates`
  (`{0} obtained`, `I need {0} to equip this!`, `{0} is now available to play!`)
  на 11 языков.
- `TranslatorPlugin.cs` — шаблоны обрабатывает уже существующий
  `TryKnownTemplate`; имя предмета ищется в словаре.
- `config/ui-language-page.test.mts` — контракт шаблонов (теги, плейсхолдеры,
  число строк в C#).
- Сборка DLL 216 КБ, деплой.

## История

- 2026-12-01 — заведён по скрину «Neon Bliss obtained», исправлено.
