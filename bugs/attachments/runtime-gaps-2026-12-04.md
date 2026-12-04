# Аудит строк, собираемых в рантайме — 2026-12-04

Повод: BUG-0047 (`1 / 4 Key pieces found`). Проверены два источника, откуда
игра берёт текст: PlayMaker-узлы дампа и строки формата в Managed-сборках.
Отчёт только диагностический: `config/ui-language-page.mts`, `po/*.po` и
рантайм не менялись.

## Как проверялось

- Дамп: `tmp/dump/*.jsonl` (148 файлов, 578 643 записи). Искались записи с
  `BuildString`, `ConvertIntToString`, `PMA_ShowNotification*`,
  `PMA_TextMeshProSetText`, `SetText`; литералы брались из окна после маркера,
  переменные FSM/пути/GUID/имена типов отброшены.
- Сборки: `Managed/Assembly-CSharp.dll` и игровые спутники
  (`Assembly-CSharp-firstpass.dll`, `ANToolkit.Utility.dll`, `PlayMaker.dll`).
  Куча `#US` читалась как UTF-16LE со сдвигами 0 и 1, отбирались строки с
  `{0}`/`{1}`; отладочные логи и код отфильтрованы.
- Покрытие: `po/template.pot` (живые, без `#, skip`, msgid),
  `config/ui-language-page.mts` → `runtimeTemplates` и `runtimeStrings`.

## Сводка

- Дамп: 11 кандидатов, 150 noise → covered 10, gap 1.
- Сборки: 13 кандидатов, 102 noise → covered 4, gap 9.
- Всего: 24 кандидата → **covered 14, gap 10, noise 252**.
- Top noise-причины: `single-token` 102, `debug-log` 43, `fsm-variable` 27,
  `no-letters` 25, `path` 19, `format-spec` 11, `markup-fragment` 6.

BUG-0047 проверен отдельно: аудит находит узел `level12.jsonl:13963`
(дубли `:14364` и `resources.jsonl:104262`), реконструирует
`{0} / {1} Key pieces found` и помечает его **covered / template-exact**.

## Группы по механизму

- **PlayMaker `BuildString`** (дамп): `Charges: {0}` (gap, Crush Blocker) и
  `{0} / {1} Key pieces found` (covered, BUG-0047).
- **PlayMaker `PMA_ShowNotification`** (дамп): 9 статических сообщений
  (`The Crush Blocker can ease horniness.`, `Hold Sprint to BOOST !` и др.) —
  они уже лежат в POT целиком, covered / pot-static.
- **C# `string.Format` / интерполяция** (куча `#US`): `Capacity`,
  `fragments found`, `Healing`, `Lvl`, стат-уведомления и консольные команды.

## P0 — реальный UI и уведомления

### 1. Счётчик найденных фрагментов пин-апов

```text
<b><color=yellow>{0}</color></b> <color=red>({1}/{2})</color> fragments found!
```

- Где: `Assembly-CSharp.dll` (рядом с `Collectible_Fragment_Pinup_10`), показ —
  при подборе коллекционного фрагмента пин-апа.
- Плейсхолдеры: `{0}` — имя фрагмента; `{1}` — найдено; `{2}` — всего.
- Почему gap: цельной строки нет ни в POT, ни в `runtimeTemplates`; цвет/имя
  подставляет C#.
- Предлагаемый `runtimeTemplate` (en): строка выше как есть.

### 2. Ёмкость карты памяти (текущая/максимум)

```text
Capacity: {0}/{1}
```

- Где: `Assembly-CSharp.dll`, блок `Picture Saved to Memory Card!` /
  `MEMORY CARD: MAXIMUM COUNT EXCEEDED!` — экран камеры и карт памяти.
- Плейсхолдеры: `{0}` — занято, `{1}` — максимум.
- Почему gap: в `runtimeStrings` есть только подпись `Capacity`; собранный
  счётчик ею не переводится (проверено: аудит специально сравнивает число `{n}`).

### 3. Ёмкость карты памяти в игровых единицах (`fB`)

```text
<color=green>Capacity: {0}fB</color>
```

- Где: `Assembly-CSharp.dll`, тот же блок камеры/карты памяти.
- Плейсхолдер: `{0}` — числовая ёмкость; `fB` — игровая единица, остаётся.
- Почему gap: та же причина, что у п. 2; цвет — часть шаблона (как у готовых
  шаблонов галереи).

### 4. Тултип предмета Crush Blocker (заряды)

```text
Charges: {0}
```

- Где: `tmp/dump/resources.jsonl:92148`, предмет `KeyItem_CrushBlocker_Logic`,
  FSM-состояние `Set tooltip` (`BuildString` → `Tooltip`).
- Плейсхолдер: `{0}` — `Charges` (`GetMasturbationCharges`), текущее число
  зарядов; цвет (`green`/`red`) ставится отдельным `SetStringValue`.
- Почему gap: в POT есть только литерал `>Charges:` с `#, skip`, то есть в
  словарь он не попадает; цельного `Charges: N` нет.

## P1 — редкий/боевой текст

### 5. Всплывающее число лечения

```text
<color=#00ff00>+{0} Healing</color>
```

- Где: `Assembly-CSharp.dll`, блок статов персонажа (`stat_hitpoints`,
  `Healing`).
- Плейсхолдер: `{0}` — величина лечения.
- Почему gap: слово `Healing` подставляется вместе с числом; отдельной строки
  в POT нет.

### 6. Всплывающая метка стата с уровнем

```text
<color=#{0}>({1}-Lvl {2})</color>
```

- Где: `Assembly-CSharp.dll`, блок экипировки/статов (рядом `Equipment`,
  `DurabilityDisplay`).
- Плейсхолдеры: `{0}` — hex-цвет (не переводится); `{1}` — имя стата;
  `{2}` — уровень. Имя стата рантайм переводит отдельно как имя.
- Почему gap: цельной строки нет; при этом `{0}` — чисто технический.

## P2 — сомнительное (похоже на консоль/лог)

Все четыре строки стоят в куче `#US` рядом с отладочными командами
(`noclipping`, `Added all items`, `Pose`, `expressions/`), поэтому в обычном
прохождении игрок их, скорее всего, не видит.

```text
{0}'s {1} value is now {2}!
{0}'s {1} max is now {2}!
Task: '{0}' has progressed to {1} progress!
Stat '{0}' has been set to {1}!
```

- `{0}` — персонаж/задача/ID стата; `{1}` — стат/прогресс; `{2}` — значение.
- Если владелец подтвердит, что это консольные команды, класс можно закрыть
  как `noise` (фильтр уже умеет отсекать `= {n}` и `Debug/Console`-контекст).

## Покрыто (не требует правок)

- **BUG-0047**: `{0} / {1} Key pieces found` — `template-exact`.
- `{0}: {1} remaining.` — покрыт шаблоном `Level: {0} remaining.` (literal).
- `Overall: {0} remaining.`, `Collect {0} more for reward!`,
  `This scene will be available in a future release ({0})!` — `template-exact`.
- 9 статических уведомлений PlayMaker (`The Crush Blocker can ease horniness.`,
  `Hold Sprint to BOOST !`, `Open your inventory to drink the cocktail!`,
  `Use the blocker in your inventory to avoid consequences.` и др.) — уже в POT,
  `pot-static`.
- `Capacity: {0}/{1}` **не** считается покрытым подписью `Capacity` (см. P0-2).

## Объём

- Реально на экран в обычной игре: **P0 — 4 строки** (фрагменты пин-апов,
  две ёмкости карты памяти, тултип Crush Blocker).
- P1 — 2 строки боевого/стат-текста (лечение, метка стата).
- P2 — 4 строки, вероятно консоль/лог: если подтвердится, это не игровой UI.

Итого к переводу: 6 игровых шаблонов (P0+P1), 4 — на подтверждение.

## Запуск и тест

```bash
node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts
node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts --json
node --test .opencode/skills/extract-text/tests/runtime_gap_audit.test.mts
```

Скрипт всегда завершается кодом 0 — это отчёт, а не гейт.
