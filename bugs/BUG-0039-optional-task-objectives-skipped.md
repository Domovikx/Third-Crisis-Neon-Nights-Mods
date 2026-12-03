# BUG-0039 — Задачи «(Optional) …» не переводятся: экстрактор считает их stage-direction

- **Статус:** FIXED (проверить в игре — нужен перезапуск)
- **Серьёзность:** major
- **Область:** Перевод / экстрактор (skip-правила)
- **Дата:** 2026-12-03
- **Версия/сборка:** мод 2026.12.03
- **Окружение:** Windows 11, язык интерфейса ru

## Что видно

В панели задач пункты с префиксом «(Optional)» остаются английскими:

```text
(Optional) Use a Slutbox to distract the Enforcers
(Optional) Wait for the Enforcers to leave
```

Соседние пункты переведены.

## Шаги

1. Открыть задачи арки «Девичник» (маникюрный салон).
2. Посмотреть необязательные цели.

**Ожидалось:** «(Необязательно) Использовать Slutbox, чтобы отвлечь силовиков» и т.п.
**Фактически:** английский текст.

## Второй скрин (2026-12-03)

Та же арка, другой статус задач: `(Optional) Use a Slutbox…` — провалена (жёлтый
крестик), `(Optional) Wait for the Enforcers to leave` — выполнена (галочка),
«Войти в маникюрный салон» — переведена. Т.е. дефект не зависит от статуса
задачи: строка просто отсутствует в po.

## Аудит соседних skip-причин (2026-12-03)

Проверил **все** `#, skip` в `msgctxt "ui"` с ≥4 словами — где ещё может теряться
настоящий текст:

| Причина       | Строк | Что это на самом деле                                                         |
| ------------- | ----- | ----------------------------------------------------------------------------- |
| `snake-case`  | 1 118 | внутренние имена сцен/FSM (`0.3 - Enforcer Groping - …_line`)                 |
| `identifier`  | 1 089 | идентификаторы (`ApartmentIntro_4_Sarah_Masturbate_WalkIn`)                   |
| `reviewed`    | 255   | просмотрено и осознанно пропущено: ремарки (`(ZOEY SLAPS HIS FACE HARD)`), ID |
| `state-label` | 230   | метки состояний (`… - Approaching - 1`)                                       |
| `code-ref`    | 189   | типы/методы (`ANToolkit.Audio.PlaySound, Assembly-CSharp`)                    |
| `save-key`    | 78    | ключи сохранений (`Chapter3_Keys/…`)                                          |
| `fsm-label`   | 4     | метки FSM                                                                     |
| `tokens`      | 2     | технические токены                                                            |

Вывод: **единственная реальная потеря в этой группе — те 5 задач `(Optional)`**,
остальное — технический мусор. Других «спрятанных» UI-строк аудит не выявил.

Независимый пересчёт по итоговому `tmp/pot-skip.jsonl` (только `msgctxt "ui"`,
фильтр «≥4 слова и похоже на фразу»): в `reviewed` остаётся один всекапсовый
режиссёрский комментарий `(ZOEY SLAPS HIS FACE HARD)`, в `fsm-label` —
`FSM Cypher ManaFactory Machine`/`Fsm will not respond to Event:`, в
`state-label` — 149 меток вида `0.3 - NailSalon - Backroom - … - 1`. Настоящих
реплик/подписей нет. Единственный спорный кандидат — `tokens`-строка
`Beanie (Dark) {Rivets} {Furry}` (имя варианта одежды с фигурными пометками):
рядом в po уже живут скобочные варианты (`Beanie (Dark) (Rivets}`,
`Beanie (Dark) (Damaged) (Furry) (Pins)`), и они переводятся, но гарантии, что
фигурная форма не показывается в гардеробе, нет. Правку правила `tokens` в
BUG-0039 не тащим (риск затащить в перевод форматные литералы); если на экране
появится имя с фигурными скобками — завести отдельную карточку.

## Доказательства

- Скрин в чате, 2026-12-03 (два: обычный статус и «провалена/выполнена»).
- До правки в `po/template.pot` строки **были**, но помечены скипом
  (строки 9968–9983; после правки — 9951–9971, уже без skip):

```text
#. src: raw:MonoBehaviour
#. skip: stage-direction
#, skip
msgctxt "ui"
msgid "(Optional) Use a Slutbox to distract the Enforcers"
```

- В `po/<lang>.po` их не было вовсе → перевод невозможен.
- В дампе строки присутствуют:
  `tmp/dump/resources.jsonl:92757` (`Intro_NailSalon.Hack_The_Slutbox`),
  `:92760` (`Intro_NailSalon.Wait_For_Guards`),
  `:92858` (`Cypher_1_Intro.Show_Boobs`),
  `:92861` (`Cypher_1_Intro.Take_Max_Pic`),
  `:92862` (`Cypher_1_Intro.Take_Picture`).

## Причина

Правило `stage-direction` — это не «строка начинается с `(`», а фиксированный
список префиксов авторских ремарок в
`tools/rust-l10n/src/inventory.rs::is_stage_direction`
(`as in `, `e.g.`, `note:`, `n.b.`, `todo`, `fixme`, `(cut)`, `(optional)`);
skip-условие `stageDirection` в `pot_skip.rs` лишь вызывает её. В списке
оказался `(optional)` — и он ловил **префикс `(Optional)`** у задач панели
целей. Всего таких задач **5**:

- `(Optional) Ask a friend for a picture of their boobs.`
- `(Optional) Show the dealer your boobs.`
- `(Optional) Take a picture of the andro woman's boobs.`
- `(Optional) Use a Slutbox to distract the Enforcers`
- `(Optional) Wait for the Enforcers to leave`

Плюс два настоящих мусорных скипа в той же группе (`TODO: DO SOMETHING
SMARTER HERE`, `as in acknowleging its about sex...`) — их скип оправдан.

## Исправление (FIXED, 2026-12-03)

Правило не удалено — сужено: `(optional)` перестало быть «слепым» префиксом.
Ремаркой считается только сам маркер без содержательного хвоста (`(optional)`,
`(optional)...`), а `(Optional) <текст>` — задача игрока.

- `tools/rust-l10n/src/inventory.rs::is_stage_direction` — `(optional)` вынесен
  из общего списка: если после маркера есть буквы, строка НЕ ремарка. Остальные
  префиксы (`as in`, `note:`, `todo`, `(cut)` …) не тронуты.
- `.opencode/skills/extract-text/scripts/inventory.mts` — тот же порт (его зовёт
  `pot_invariants`, паритет TS ↔ Rust обязателен).
- `tools/rust-l10n/tests/pot_skip.rs` — регресс
  `задача_optional_не_считается_ремаркой`: 5 задач не скипаются; `(cut) …`,
  `note: …`, `TODO: …`, `as in …`, голое `(optional)` — скипаются; скобки без
  маркера (`(She sighs.)`) — текст игрока.
- `.opencode/skills/extract-text/tests/inventory.test.mts` — тот же набор на TS.

Перегенерация: `npm run potgen -- --update` → `npm run po:update` для 10 языков.
Слепок `.opencode/skills/extract-text/test_data/pot-golden.json` переснят
(байты/хэш; число записей не изменилось — 39 065).

### Что появилось в po (10/10 языков, msgstr непустой)

- `(Optional) Ask a friend for a picture of their boobs.` —
  «(Необязательно) Попросить подругу прислать фото её груди.»
- `(Optional) Show the dealer your boobs.` —
  «(Необязательно) Показать дилеру свою грудь.»
- `(Optional) Take a picture of the andro woman's boobs.` —
  «(Необязательно) Сфотографировать грудь женщины-андроида.»
- `(Optional) Use a Slutbox to distract the Enforcers` —
  «(Необязательно) Использовать Slutbox, чтобы отвлечь силовиков.»
- `(Optional) Wait for the Enforcers to leave` —
  «(Необязательно) Дождаться, пока силовики уйдут.»

Термины — из того же квеста: `Enforcers` → существующие формы языка
(`силовики`, `Vollstrecker`, `agentes de la ley`, `執行官`, `집행관`,
`Egzekutorzy`, `执法者`…), `andro woman` — как в `Give the battery to the andro
woman.`, `Slutbox` — латиницей везде (бренд), маркер — `(Необязательно)` /
`(Opcional)` / `(Facultatif)` / `(Facoltativo)` / `(Optional)` / `（任意）` /
`(선택)` / `(Opcjonalne)` / `（可选）`.

## Проверка

- `stage-direction`: 7 → **2** (остались только `TODO: DO SOMETHING SMARTER HERE` и `as in acknowleging…`).
- Остальные skip-причины — как до правки; всего помечено 21 864 вместо 21 869 (те же 5 строк).
- `npm run pot:check` — 0 ошибок, 21 предупреждение (старые rich-nesting).
- `npm test` — 396/396; `npm run typecheck` — чисто.
- `cargo test --manifest-path tools/rust-l10n/Cargo.toml` — 0 падений; `cargo fmt --check` — чисто.
- prettier и oxlint по изменённым файлам — чисто.
- `po`: все 10 файлов содержат 5 ключей, `msgstr` непустой, `fuzzy` нет.

## Что осталось проверить в игре

1. Перезапустить игру (POT/po попадают в `.dat` при сборке; без перезапуска
   старый `.dat`).
2. Арка «Девичник» (маникюрный салон): задачи `(Optional) Use a Slutbox…` и
   `(Optional) Wait for the Enforcers to leave` — по-русски, и в обычном
   статусе, и после провала/выполнения.
3. `Cypher_1_Intro` (андро-женщина/дилер): три `(Optional)`-цели
   (показать грудь дилеру, попросить фото у подруги, сфотографировать андро
   женщину) — по-русски.

## История

- 2026-12-03 — заведён, отдан сабагенту.
- 2026-12-03 — второй скрин (провалена/выполнена) и аудит соседних skip-причин
  добавлены владельцем; подтверждено, что дело не в статусе задачи.
- 2026-12-03 — правило сужено (Rust + TS), регресс-тесты, POT/po перегенерированы,
  5 строк переведены на 10 языков; слепок POT переснят. Статус → FIXED.
