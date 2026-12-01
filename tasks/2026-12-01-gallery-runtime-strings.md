# [2026-12-01] Рантайм-уведомления галереи: шаблоны вместо английского

Статус: FIXED (ждёт проверки в игре). Связано: `bugs/BUG-0025-gallery-notice-runtime-untranslated.md`,
`bugs/BUG-0020-photo-saved-phrase-untranslated.md` (тот же класс).

## Проблема

Игра собирает уведомления галереи в C# из литералов и имён:

```text
<b>[{pinup}]</b> has been unlocked in your Gallery! Do you want to view the pinup?
Unlocked <b>{scene}</b> in the Scene Gallery!
<color=green>Unlocked</color> <b>{item}</color></b> for viewing in the Character Gallery!
<color=green>Unlocked</color> <b><color=yellow>{item}</color></b> for <b>{char}</color></b> in the Character Gallery!
You beat {challenge} and unlocked the pinup!
This scene will be available in a future release ({n})!
```

Цельных строк нет в POT (в словаре только заголовок `Pinup Unlocked!` и имена),
`TryRuntimeTemplate` этих шаблонов не знает → текст остаётся английским.

## Что сделать

1. Научить `TryRuntimeTemplate` (или отдельный матчер) четырём шаблонам
   галереи: фиксированные куски — из словаря, динамическое имя — сначала
   словарём, иначе как есть, rich-теги сохранить.
2. `runtimeStrings`: `<color=red>(Available in future release)</color>`,
   `Are you sure you want to overwrite this save?` (если подтвердится показ).
3. Проверить в игре остальные кандидаты из карточки (`Collect {0} more…`,
   `Task: … progressed…`, `fuckbucks…`) и заводить шаблон только для реально
   показываемых — без универсального «переведи по скобкам».
4. Тесты: матчер (имя в словаре / имени нет / rich-теги / ложные срабатывания),
   затем E2E: попап пикапа, уведомление сцены, уведомление персонажа.

## Приёмка

- [x] Шаблоны и правила реализованы, тесты контракта зелёные
- [ ] Попап пикапа полностью на языке интерфейса (скрин)
- [ ] Уведомления сцены и персонажа — тоже
- [ ] `Pinup Unlocked!` и имя пикапа не задвоены и не потеряны
- [ ] Тесты матчера зелёные, E2E в игре записан в карточку

## Вне рамок

- Общий перевод произвольных C#-интерполяций; UI-строки, которые уже есть в POT.
