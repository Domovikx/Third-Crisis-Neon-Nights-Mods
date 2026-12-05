# BUG-0045 — Ключи с мусорным хвостом: «The Cougar's Denp», «An Arousing Taskz»

- **Статус:** CLOSED (сборка 2026.12.04 проверена владельцем 2026-12-05)
- **Серьёзность:** minor
- **Область:** Перевод / экстрактор (сырые строки)
- **Дата:** 2026-12-04
- **Версия/сборка:** мод 2026.12.04
- **Окружение:** Windows 11, язык интерфейса ru

## Что видно

Названия задач и локаций остаются английскими, хотя перевод в словаре есть:

- заголовок задачи «An Arousing Task» (цель под ним переведена);
- название локации «The Cougar's Den» (в списке и в шапке; описание переведено).

## Причина (подтверждена байтами)

Unity хранит строку как `int32 length` + ровно `length` байт UTF-8, без
терминатора. Сканер `rawscan::scan_raw_strings` собирал печатные байты подряд и
захватывал **младший байт длины следующей строки**, если он печатный:

```text
resources.assets @ 89305840:
  10 00 00 00 | "The Cougar's Den" (16) | 70 00 00 00 | "I need to wait…" (112)
                                           ^^ 0x70 = 'p' — это длина (112), не текст

resources.assets @ 90403376:
  10 00 00 00 | "An Arousing Task" (16) | 7A 00 00 00 | "This guy needs…" (122)
                                           ^^ 0x7A = 'z' — это длина (122), не текст
```

В POT уезжали `An Arousing Taskz` и `The Cougar's Denp`, а игра ищет чистый текст
(`An Arousing Task`, `The Cougar's Den`) — ключ не совпадал.

## Что изменил

- `tools/rust-decoder/src/rawscan.rs`:
  - `string_prefix_len()` читает `int32` за 4 байта до начала run'а;
  - `collect_run()` собирает run с пределом в **сырых** байтах (типографская
    пунктуация занимает 3 raw-байта, но 1–3 в `buf` — границу считаем по raw);
  - если `0 < prefix < run_len` и хвост ≤ 4 байта, строка обрезается ровно до
    `prefix` сырых байт; `i` перескакивает полный конец run'а (служебные байты
    следующего поля не порождают новых строк);
  - `MAX_PREFIX_LEN = 65 536` — защита от случайного `int` в бинарных данных.
- Регресс-тесты на реальных раскладках: `The Cougar's Den`+`0x70`, `An Arousing
Task`+`0x7A`, float-хвост (`_ScaleRatioA` + `0f f?`), типографский апостроф,
  «ложный префикс» (999 999 — не режем).
- Пересобраны дамп (`tmp/dump`), `po/template.pot`, 10 `po/*.po`, `runtime/patch_*.dat`.
- Переводы перенесены на чистые ключи (не просто `po:update`: он не ретаргетит
  по префиксу): 480 переносов (48 на язык) + 1 870 добитых пустых `msgstr`
  (174 хеша/GUID/имени методов — identity, как было раньше; 13 человеческих
  слов — перевод).
- `A Moment in Time` переведён заново во всех 10 языках: старый перевод
  («Момент в таймере», «Ein Moment im Timer»…) переводил мусорную `r` как часть
  слова `Timer`.
- Обновлены золотые слепки: `pot-golden.json` (полный POT) и
  `assemble-golden-full.json`; маленькие золотые не менялись.
- В установку ничего не копировал, коммитов нет.

## Аудит: сколько ещё таких ключей

Полный список — `attachments/BUG-0045-trailing-keys.tsv` (795 строк,
`status / oldSkip / newSkip / tail / old / new`).

- **Сырой уровень:** 3 367 объектов, 2 798 уникальных raw-строк с хвостом
  (2 230 новых чистых вариантов). Мусор — не только буквы длины: у
  `_ScaleRatioA` хвост `fff?` — это float следующего поля.
- **POT:** затронуто **795** ключей: 609 `CHANGED` + 186 `DROPPED`.
  Из них 721 были `#, skip`; после чистки 220 skip-ключей стали переводимыми
  (поэтому POT не-skip: 17 227 → 17 388).
- **Переводимых (были в po):** 69 changed + 7 dropped.
  Список 69 — `attachments/BUG-0045-translatable-changed.txt`.
- 7 выпавших: `egv`, `jffff`, `mdt`, `pyd` (бинарный мусор, переводы были
  тождественные/ошибочные) и `0.4 … - Accept!`, `Calliach_1_Intro_1_Intro#`,
  `IsCancelBind*` — чистые варианты теперь `#, skip` (state-label / identifier /
  reviewed), переводить их не нужно.

### 69 переводимых ключей (было → стало)

```text
"It's not a toy, mom!!" That sorta vibe.X → ... That sorta vibe.
2 more tentacles dig into Zoeys Ass.; → ... Ass.
A Moment in Timer → A Moment in Time
An Arousing Taskz → An Arousing Task
Another tentacle7 → Another tentacle
Ask for Upstairs- → Ask for Upstairs
Backroom Cleanup( → Backroom Cleanup
bearcore" → bearcore
Begins rubbing her pussy" → Begins rubbing her pussy
CG 1 - fingering cum" → CG 1 - fingering cum
Close to cumming= → Close to cumming
Cypher waitsT → Cypher waits
Denying that her boobs are too small ... fumbling around7 → ... around
Did Nova grope Zoey?5 → Did Nova grope Zoey?
Did Nova grope Zoey?9 → Did Nova grope Zoey?
Did rat out?) → Did rat out?
Did we talk to the lady?! → Did we talk to the lady?
Effort of thrusting rosies boobs0 → ... boobs
Eheh... With every lie you tell yourself, it consumes you more. → (retarget ctxt)
Evil? → Evil
Flustered. Hot milf.B → Flustered. Hot milf.
Flustered. Hot milf.o → Flustered. Hot milf.
Girls' Night Outs → Girls' Night Out
Glowing Hole 201 Peeking 3 Horny' → ... Horny
Half of her is trying to answer with "no", the other half is trying to stop her.; → ... her.
Handjob Down2 → Handjob Down
He begins to grope Zoeys breasts, → He begins to grope Zoeys breasts
HVDComicSerifPro SDFFg → HVDComicSerifPro SDF
I wish that were me.) → I wish that were me.
Insecure, maybe even whispering?# → ... whispering?
Interactable" → Interactable
Like you're talking to your cat.? → ... your cat.
Limb EffectsZ → Limb Effects
Looking for or found Salon Backroom?w → ... Backroom?
Man cums between her thighs with the cum squirting on her thighs3 → ... thighs
Not enjoying the word "sweeties", only using it because Klaudia used it.# → ... used it.
NotoSerifSC UI Black Outline::A → NotoSerifSC UI Black Outline
Obedient CitizenC → Obedient Citizen
Orbitron Superbold Whiter → Orbitron Superbold White
Panic and trauma setting in.p → ... setting in.
Pay 50fBT → Pay 50fB
Play Dialogue before Klaudia Interaction+ → ... Interaction
Play-Regular SDFBg → Play-Regular SDF
Realizing she's a bunny herself.9 → ... herself.
Restore after lightsT → Restore after lights
Sarahs Nightlifea → Sarahs Nightlife
Sentinel Type - BigNoodleToo SDF With ShadowY → ... With Shadow
Snapping out of her horny tranceK → ... trance
Someone's noticed you talking on the phone, ... talking to Zoey.A → ... Zoey.
Starting to get distraught over the idea of losing your cat.F → ... your cat.
Stumbling over her own wordsY → ... words
Suitcase Bad End] → Suitcase Bad End
Taken by surprise ... makes her feel good.' → ... feel good.
Tentacle thrusts into her pussy.' → ... pussy.
The "What?!" is not a question, ... Calling out Zoeyk → ... Zoey
The Cougar's Denp → The Cougar's Den
The lewd gas has taken her over.. → ... over.
Trying so hard to remain quiet ... orgasm.= → ... orgasm.
Trying to think of the blocker but overwhelmed with the lewd gasC → ... gas
vibrator still going- → vibrator still going
vibrator still going) → vibrator still going
Wait a frame6 → Wait a frame
Warm EmbraceI → Warm Embrace
while making out# → while making out
Whispers into Zoeys ear.B → Whispers into Zoeys ear.
Yeah, you got me real good. Now about my pay... → (retarget ctxt)
you just watched someone die because you couldn't save them." → ... them.
You're disappointed.C → You're disappointed.
Zero" → Zero
```

## Побочные следствия (проверить)

- Часть «ремарок» PlayMaker после чистки стала обычной репликой: например
  `Annoyed./` → `Annoyed.` теперь занимает слот реплики, а настоящая строка
  `Yeah, you got me real good. Now about my pay...` осталась в POT как `ui`
  (перевод есть). Игроку она переводится по голому тексту.
- `vibrator still going-`/`)` и `Flustered. Hot milf.B`/`.o` после чистки стали
  одинаковыми и схлопнулись в `dialogues` (дедуп): −1–2 дубля, не потеря текста.
- Корейский `Nine` = `구`, а не `아홉`: глифа `홉` (U+D649) нет в
  `fonts/NotoSansKR.ttf` — `font_coverage` поймал бы тофу.
- Несколько технических переводов остались машинно-кривыми (fontname
  `Play-Regular SDF`, `Orbitron…`), но это не игровой текст.

## Тесты

- `cargo test --manifest-path tools/rust-decoder/Cargo.toml` — 48 + 5, 0 fail.
- `cargo test --manifest-path tools/rust-l10n/Cargo.toml` — 23 + 4, 0 fail.
- `npm run pot:check` — 0 ошибок, 21 предупреждение (старые rich-nesting).
- `po_completeness` — 10/10 языков, 0 без перевода; BUG-0033/0039/0040-ключи ок.
- `npm test` — 409 тестов, 0 fail; `npm run typecheck` — чисто.
- `npm run test:assemble` — ok; `TCNN_FULL_GOLDEN=1` — 149/149 хэшей ok.
- `npm run test:dump` — 11 ok; `font_coverage` — ok.
- `npm run po2dat` — все 10 `runtime/patch_*.dat`, старых ключей с хвостом нет.

## Проверка в игре

1. Панель задач: заголовок «Задача, вызывающая возбуждение».
2. Локация «Логово Кугуара» — в списке и в шапке.
3. Выборочно: «Мгновение во времени», «Оплати 50fB», «Девичники» — должны
   быть переведены, без хвостовых букв/знаков.
4. Реплика с `Annoyed.` («Halloween» у Каллиаха) — настоящая строка должна
   показываться переведённой.

## Не наш случай

`MENU_CHIP BEAR G10-7` в шапке скриншота — отладочный идентификатор чипа
(как `GO:`/`BEFORE:`/`AFTER:`), игроку не показывается; не переводим.

## История

- 2026-12-04 — заведён, отдан сабагенту.
- 2026-12-04 — FIXED: подтверждено байтами, починена граница строки, дамп/POT/po/DAT
  пересобраны, тесты зелёные.
