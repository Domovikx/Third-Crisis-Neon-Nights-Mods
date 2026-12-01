# BUG-0025 — Уведомления галереи остаются английскими (пикап, сцены, персонажи)

- **Статус:** FIXED (проверить в игре)
- **Серьёзность:** minor
- **Область:** Перевод / рантайм-сборка строк
- **Дата:** 2026-12-01
- **Версия/сборка:** игра build 26387111, мод `2026.12.01`
- **Окружение:** Windows 11, язык интерфейса ru

## Что видно

Попап разблокировки пикапа: заголовок «Пикап разблокирован!» переведён, а тело
остаётся английским:

```text
[Rosies Special] has been unlocked in your Gallery!
Do you want to view the pinup?
```

## Шаги

1. Получить/разблокировать пин-ап (галерея).
2. Дождаться попапа «Пикап разблокирован!».

**Ожидалось:** и заголовок, и тело на языке интерфейса.
**Фактически:** заголовок по-русски, тело по-английски.

## Доказательства

- Скрин в чате, 2026-12-01 (в `attachments/` не сохранён — взят из сообщения).
- Строки игры из `Assembly-CSharp.dll` (#US heap), вокруг одного места:

```text
Yes
No
Pinup Unlocked!
<b>[
]</b> has been unlocked in your Gallery! Do you want to view the pinup?
```

- В `po/template.pot` заголовок есть (`msgid "Pinup Unlocked!"`), а тела и его
  фрагментов нет — проверено точным поиском (`msgid "<b>["`, `msgid "]</b> has
been unlocked…"` → 0 совпадений).

## Причина

Тело собирается в C# из кусков: `"<b>["` + имя пикапа + `"]</b> has been
unlocked in your Gallery! Do you want to view the pinup?"`.

1. Цельной строки не существует ни в дампе, ни в POT, поэтому словарь её не
   содержит.
2. `TryRuntimeTemplate` в рантайме такой шаблон не знает → точного совпадения
   нет, текст остаётся английским.
3. Имя внутри (`Rosies Special`) тоже не переводится, хотя в словаре оно есть
   (`msgid "Rosies Special"` → «Особое блюдо Розы»).

Это тот же класс, что BUG-0020 («Picture Saved to Memory Card!»): уведомление
собирается в рантайме, и правило его не поймало. Отличие: там был один
статичный ключ, здесь — шаблон с динамическим именем.

## Ресёрч: похожие аналоги

Источник — литералы `Assembly-CSharp.dll` (#US heap, 3 325 строк), сверка с
`po/template.pot` по точному `msgid`. Ниже — строки, которых в POT нет.

### Галерея (тот же код, высокая уверенность)

| Строка (как собирает игра)                                                                                                                 | В POT |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| `<b>[` + имя + `]</b> has been unlocked in your Gallery! Do you want to view the pinup?`                                                   | нет   |
| `Unlocked <b>` + имя + `</b> in the Scene Gallery!`                                                                                        | нет   |
| `<color=green>Unlocked</color> <b>` + имя + `</color></b> for viewing in the Character Gallery!`                                           | нет   |
| `<color=green>Unlocked</color> <b><color=yellow>` + предмет + `</color></b> for <b>` + персонаж + `</color></b> in the Character Gallery!` | нет   |
| `This scene will be available in a future release ({0})!`                                                                                  | нет   |
| `<color=red>(Available in future release)</color>`                                                                                         | нет   |
| `You beat ` + имя + ` and unlocked the pinup!`                                                                                             | нет   |
| ` ` + имя + ` to unlock pinup.`                                                                                                            | нет   |

Отдельно: `(Available in future release)` без тегов в `runtimeStrings` есть, но
игра рисует вариант с `<color=red>…</color>` — точного ключа нет.

### Прочие рантайм-уведомления (найдены в #US, в игре не проверялись)

| Строка                                                                           | В POT |
| -------------------------------------------------------------------------------- | ----- |
| `Collect {0} more for reward!`                                                   | нет   |
| `Task: '{0}' has progressed to {1} progress!`                                    | нет   |
| `Are you sure you want to overwrite this save?`                                  | нет   |
| `<b><color=yellow>{0}</color></b> <color=red>({1}/{2})</color> fragments found!` | нет   |
| `I don't have the <color=money>fuckbucks</color> to make those color changes!`   | нет   |
| `<color=red>This item isn't usable until a future release! ({0})`                | нет   |

Проверено, что аналогами **не** являются (в POT есть, переведутся при точном
совпадении): `Reward unlocked!`, `Overall: All found!`, `New Patreon Version!`,
`Play latest version`, `This item isn't usable in the free version!`.

## План правки

1. Добавить в `TryRuntimeTemplate` шаблоны галереи: фиксированные части
   переводить из словаря, имя — сначала искать в словаре (`Rosies Special` →
   «Особое блюдо Розы»), иначе оставлять как есть.
2. Статичные ключи (`Are you sure you want to overwrite this save?`,
   `<color=red>(Available in future release)</color>`) — в `runtimeStrings`.
3. Для `{0}`-строк (`Collect {0} more for reward!`, `Task: …`) — отдельные
   шаблоны только там, где подтвердится показ в игре; не делать общий
   «переведи что-нибудь по фигурным скобкам».
4. Тесты: юнит на матчер шаблонов (имя в словаре / имени нет / rich-теги),
   затем E2E в игре на попапе пикапа.

## Правка

- `config/ui-language-page.mts` — `runtimeTemplates` (7 шаблонов: пикап, сцена,
  два уведомления галереи персонажей, победа над челленджем, подсказка, «будущее
  обновление») и две статичные строки в `runtimeStrings` (тегированный
  `(Available in future release)`, вопрос о перезаписи сохранения).
- `scripts/ui_preview.mts` — генерирует `RuntimeTemplateRows` для C#.
- `TranslatorPlugin.cs` — `TryKnownTemplate`/`MatchTemplate`/`FillTemplate`:
  литералы сверяются точно, `{0}`/`{1}` подставляются; имя ищется в словаре
  (`Rosies Special` → «Особое блюдо Розы»), не нашлось — остаётся как есть.
- `config/ui-language-page.test.mts` — контракт шаблонов: все языки, наборы
  плейсхолдеров, rich-теги как в en, число строк в сгенерированном C#, гарды на
  матчер.
- Проверка: DLL собрана (214 КБ), задеплоена. В игре попап ещё не пойман —
  ждёт ручной проверки.

## История

- 2026-12-01 — заведён; ресёрч аналогов по #US-строкам `Assembly-CSharp.dll`
  выполнен, план зафиксирован.
