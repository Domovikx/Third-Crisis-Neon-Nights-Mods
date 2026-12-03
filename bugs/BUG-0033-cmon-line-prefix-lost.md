# BUG-0033 — Реплики без перевода: дамп теряет голову фразы на типографском апострофе

- **Статус:** FIXED (код + пайплайн; проверка в игре — после доставки DAT владельцем)
- **Серьёзность:** major
- **Область:** Перевод / дамп (склейка фрагментов)
- **Дата:** 2026-12-03
- **Версия/сборка:** мод 2026.12.02 (DLL 2026-12-01), язык интерфейса ru
- **Окружение:** Windows 11, игра запущена владельцем (не перезапускалась)

## Что видно

Сюжетные реплики остаются английскими, хотя имя спикера переведено:

```text
Зои
(C'mon Zoey. You don't need a picture of that…)
```

```text
Зайчик
...I'm keeping the tip, right?
```

## Причина (не гипотеза, проверено по байтам ассетов)

Игра хранит реплику ОДНОЙ строкой, но автор набрал часть строк «умными»
кавычками и типографским многоточием:

- `sharedassets3` path 1512: `(C` + `U+2019` + `mon Zoey. … </color>` + `U+2026` + ` )`
- `sharedassets4` path 1191: `U+2026` + `I` + `U+2019` + `m keeping the tip, right?`

`rawscan::scan_raw_strings` собирал только печатный ASCII (32..=126), поэтому
`’` и `…` рвали строку на куски: голова `(C` / `I` / `Don` / `Let` отбрасывалась
порогом (≥3 символа, ≥2 буквы) или уезжала в отдельный фрагмент, который
сборка диалогов считала не речью. В POT попадал обрезанный ключ (`mon Zoey…`,
`m keeping the tip…`), перевод привязывался к нему, а рантайм искал полную
строку игры → промах, английский текст.

Склейка BUG-0002 (`You` + `re late` → `You're late`) этот случай не ловила:
она клеит ХВОСТ после апострофа, а здесь терялась ГОЛОВА.

## Правка

1. `tools/rust-decoder/src/rawscan.rs` — типографская пунктуация стала ЧАСТЬЮ
   текстового run: `’‘‚‛` → `'` (рантайм делает то же в `NormalizeQuotes`),
   `“”` → `"`, `…` сохраняется как `…` (рантайм его НЕ нормализует — ключ
   обязан совпасть с текстом игры). Теперь реплика извлекается целиком, и
   голова, и хвост (`… )`).
2. `tools/rust-l10n/src/pot_skip.rs` — `isFsmLabel` резал `t[..3]` по байтам и
   падал на ключе, начинающемся с `…` (найдено при первом же `potgen`).
3. Превентивные тесты:
   - `tools/rust-decoder/src/rawscan.rs` — unit-тесты на реальных байтах пары
     `(C’mon…` и `…I’m keeping…` (+ кривые кавычки).
   - `.opencode/skills/extract-text/tests/fragment_heads.test.mts` — детектор
     «потерянной головы» (`^(s|t|re|ve|ll|d|m|mon)\s`, текст >12) на фикстурах
     реальных записей (до/после фикса) + прогон по всему `tmp/dump` локально
     (в CI — фикстура). Ложные `T'was / D'aww / M-mhm / S-sorry` проверены
     отдельным тестом — не ловятся.
   - `.opencode/skills/extract-text/tests/po_completeness.test.mts` — гейт
     полноты: каждая `#. src: dialog` запись POT, не помеченная `#, skip`,
     обязана иметь непустой `msgstr` во всех 10 языках; два ключа BUG-0033
     закреплены явно.
   - Фикстуры: `.opencode/skills/extract-text/test_data/fragment-heads/`
     (`fixed.jsonl` — 12 реальных записей после фикса, `broken.jsonl` — 5
     записей до фикса).
4. Перегенерировано штатным путём: `npm run dump` → `npm run potgen -- --update`
   → `npm run po:update` для 10 языков. Обновлены золотые слепки, которые
   зависят от содержимого: `test_data/pot-golden.json`,
   `assemble-golden-full.json`, `assemble-golden-small/level2.jsonl`
   (последний был устаревшим ещё с `180d1e9`: старый слепок считал FSM-метку
   `Show inspection` репликой со спикером `FINISHED`; текущий выход сборки —
   корректная реплика `Inspect.`).
5. Переводы: `po:update` перенёс существующие переводы; 62 новых ключа на язык
   переведены по скиллу `translate-local` (index-translate-9b), четыре строки
   поправлены руками по смыслу (`keeping the tip` ≠ «оставляю чаевые»,
   `flat` = квартира, а не «плоскость»; форма `(C’mon…)` в de/zh).
6. Побочные артефакты, всплывшие из-за починки, сняты: из
   `config/voice-characters.mts` удалён спикер `Athletic` — он появлялся только
   из разреза `She seems very… Athletic`; в zh две новые строки переформулированы
   без глифов `U+7275/U+80DE` (иначе тофу в шрифте корпуса).

## Восстановленные головы (13 из аудита: 13/13)

POT/po — «да» = полный ключ есть в `po/template.pot` и `msgstr` непустой во всех
10 языках (`po_completeness.test.mts`).

| #   | Где                | Было (обрезано)                                | Стало (полная строка)                                                                                                                                                 | POT/po    |
| --- | ------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 1   | resources:90981    | `s not here to fight anymore…`                 | `She's not here to fight anymore. She's here to feel. Watch closely.`                                                                                                 | да, 10/10 |
| 2   | resources:90981    | `s still pieces of her in there…`              | `There's still pieces of her in there. Shaky little thoughts, clinging to who she used to be. And for the right price-.. You get to break them.`                      | да, 10/10 |
| 3   | resources:90981    | `re not just buying a whore…`                  | `You're not just buying a whore. You're buying a process. A project. A pleasure toy with memories of pride still flickering under her skin… until you burn them out.` | да, 10/10 |
| 4   | sharedassets3:1512 | `mon Zoey. You don't need a picture of that`   | `(C'mon Zoey. You don't need a picture of that… )`                                                                                                                    | да, 10/10 |
| 5   | sharedassets3:1596 | `t even start. You can't even speak straight…` | `Don't even start. You can't even speak straight. Clients aren't paying for a sloshed mess who can't even have a decent conversation.`                                | да, 10/10 |
| 6   | sharedassets3:1631 | `t fuck it up. Remember, gray case…`           | `Don't fuck it up. Remember, gray case with a purple display. I've received a picture of it, sending it now.`                                                         | да, 10/10 |
| 7   | sharedassets3:1633 | `s see what he`                                | `(Let's see what he's up to.)`                                                                                                                                        | да, 10/10 |
| 8   | sharedassets4:1178 | `t you see I'm getting a`                      | `Can't you see I'm getting a… tip?`                                                                                                                                   | да, 10/10 |
| 9   | sharedassets4:1186 | `re cute, but I'm busy right now.`             | `You're cute, but I'm busy right now.`                                                                                                                                | да, 10/10 |
| 10  | sharedassets4:1191 | `m keeping the tip, right?`                    | `…I'm keeping the tip, right?`                                                                                                                                        | да, 10/10 |
| 11  | sharedassets5:2144 | `s got to do with something called Peitho…`    | `It's got to do with something called Peitho. Does that name ring any bells?`                                                                                         | да, 10/10 |
| 12  | sharedassets5:2147 | `t mention it. It's just a flat, after all.`   | `Don't mention it. It's just a flat, after all.`                                                                                                                      | да, 10/10 |
| 13  | sharedassets5:2148 | `ll cook for me someday.`                      | `You'll cook for me someday.`                                                                                                                                         | да, 10/10 |

Сверх аудита тем же фиксом восстановлены ещё строки с `…`/`’` (например
`(I'm just… Researching her dance moves. )`,
`(Pictures don't capture how… Rhythmic these are. )`). Итого дельта POT:
95 записей добавлено (62 новых msgid), 175 снято — почти все снятые были
обрезанными двойниками восстановленных фраз.

### Полнота по языкам (62 новых ключа)

| Язык | Непустых новых msgstr |
| ---- | --------------------- |
| ru   | 62/62                 |
| de   | 62/62                 |
| es   | 62/62                 |
| fr   | 62/62                 |
| it   | 62/62                 |
| ja   | 62/62                 |
| ko   | 62/62                 |
| pl   | 62/62                 |
| pt   | 62/62                 |
| zh   | 62/62                 |

## Тесты

- `cargo test --release` (rust-decoder, rust-l10n) — зелёные, включая
  `типографский_апостроф_не_рвёт_реплику` и `метка_fsm_не_падает_на_многоточии`.
- `node --test .opencode/skills/extract-text/tests/*.test.mts` +
  `scripts/{text_parity,pot_invariants,fragment_repair,rich_roundtrip,rich_gate,text_golden}.test.mts`
  — 224/224.
- `npm test` — 395/395.
- `npm run typecheck` — чисто.
- `npm run pot:check` — 0 ошибок (21 предупреждение pre-existing по rich-nesting).
- `node scripts/pot_invariants.mts po/template.pot --dump tmp/dump` — 0 ошибок.
- `npm run test:assemble` + `TCNN_FULL_GOLDEN=1` — зелёные (слепки обновлены).
- `npm run test:e2e`, `npm run check:langs`, `npm run rt:gate -- --allow-review`
  — зелёные.

## Что осталось проверить в игре

- Игру НЕ перезапускали и в установку ничего не копировали (просьба владельца).
  В репозитории DAT пересобраны (`runtime/patch_*.dat`), но в игру не доставлены.
- После штатного деплоя/перезапуска проверить две реплики: Зои
  `(C'mon Zoey. You don't need a picture of that… )` и Зайчик
  `…I'm keeping the tip, right?` — обе должны быть на русском.
- Отдельно убедиться, что рантайм матчит ключи с `…` (U+2026) — ключ собран
  ровно из строки игры, но живая проверка ещё не делалась.

## История

- 2026-12-03 — заведён (TRIAGED), отдан сабагенту.
- 2026-12-03 — причина найдена по байтам ассетов (U+2019/U+2026), фикс в
  rawscan, 13/13 голов восстановлены, POT/po перегенерированы и переведены на
  10 языков, добавлены два превентивных теста; FIXED (код), ждёт проверки в игре.
