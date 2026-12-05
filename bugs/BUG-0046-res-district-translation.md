# BUG-0046 — «Res District» переводится по-разному, в ko — с ошибкой

- **Статус:** CLOSED (сборка 2026.12.04 проверена владельцем 2026-12-05)
- **Сериёзность:** cosmetic
- **Область:** Перевод / топонимы
- **Дата:** 2026-12-04
- **Версия/сборка:** мод 2026.12.04
- **Окружение:** Windows 11, язык интерфейса ru

## Что видно

В задаче: «Найди люк доступа «F04» снаружи, **в районе Рез**». Владелец: «что за
Рез? может опечатка или бага».

## Что проверил

Это не опечатка, а принятый в корпусе перевод «Res District» — но он
**несогласован между языками** и в одном языке просто неверен.

| Язык   | Полное имя («Res District»)   | Оценка                                                       |
| ------ | ----------------------------- | ------------------------------------------------------------ |
| ru     | «район Рез»                   | транслит, читается как опечатка                              |
| de     | «Wohnviertel» / «Res-Viertel» | описательно, но в двух формах                                |
| fr     | «quartier Résidentiel»        | описательно, ок                                              |
| pl     | «Dzielnica Rezydencjalna»     | описательно (вариантов — пять)                               |
| zh     | «住宅区»                      | описательно, ок                                              |
| **ko** | «레지스트 구역»               | **ошибка**: `레지스트` ≈ «registry/regist», не «residential» |
| es     | «Distrito Res»                | транслит                                                     |
| pt     | «Distrito Res»                | транслит                                                     |
| it     | «quartiere Res»               | транслит                                                     |
| ja     | «レス地区»                    | транслит                                                     |

Короткая форма «the Res» (2 строки: «I'm at the nail salon in the Res», «lots of
'em here in the Res») в ru тоже передана как «Рез», в ko — как «살림집» (жилой
дом), в it/fr — просто «в квартале» (имя потеряно).

## Диагноз: «Res» = Residential District

Подтверждено по дампу (`tmp/dump/*.jsonl`), это не догадка:

- ассет уровня: `Assets/AssetPacks/NeonNights/Levels/NeonCity/Zone_2_MiddleClass/Residential/LVLBG_ResDistrict.png`;
- сейв-ключи: `ResidentialDistrictKeys/...` (LeonaApartment, JaimeCall, Thief…);
- переход уровня: `NC_Z2_Residential_Subway`;
- в POT то же место называется полным именем: «Residential District»,
  «Neon City - Residential District», «…my place in the Res District of Sector 2».

Значит «Res» — разговорное сокращение «Residential District» (жилой район
Сектора 2), и переводить его надо **описательно**, а короткую форму — тем же
районом, без транслитерации-прозвища.

## Решение (принцип)

1. Полное имя «Res District» = описательное название района.
2. Короткая форма «the Res» = тот же район в естественной для языка форме
   (в ru — «Жилой район», в es/pt — «el Residencial» и т. д.).
3. Транслитерация «Рез / Res / レス / 레스» не используется.

| Язык | Полное имя               | Короткая форма «the Res»       |
| ---- | ------------------------ | ------------------------------ |
| ru   | `Жилой район`            | `Жилой район` (в Жилом районе) |
| de   | `Wohnviertel`            | `Wohnviertel`                  |
| es   | `Distrito Residencial`   | `el Residencial`               |
| pt   | `Distrito Residencial`   | `o Residencial`                |
| fr   | `quartier résidentiel`   | `quartier résidentiel`         |
| it   | `Quartiere Residenziale` | `Quartiere Residenziale`       |
| pl   | `Dzielnica Mieszkalna`   | `Dzielnica Mieszkalna`         |
| ja   | `住宅街`                 | `住宅街`                       |
| ko   | `주거 지역`              | `주거 지역`                    |
| zh   | `住宅区`                 | `住宅区`                       |

## Правки: было → стало

Короткая форма «the Res» (та самая, что читалась как опечатка):

| Язык | Было                                         | Стало                                                |
| ---- | -------------------------------------------- | ---------------------------------------------------- |
| ru   | «Я в ногтевом салоне в Рес.»                 | «Я в ногтевом салоне в Жилом районе.»                |
| de   | «Ich bin im Nagelstudio im Res.»             | «Ich bin im Nagelstudio im Wohnviertel.»             |
| es   | «…salón de uñas del Res.»                    | «…salón de uñas del Residencial.»                    |
| pt   | «…salão de unhas no Res.»                    | «…salão de unhas no Residencial.»                    |
| fr   | «…il y en a plein dans le Quartier.»         | «…il y en a plein dans le quartier résidentiel.»     |
| it   | «…un sacco qui nel quartiere.»               | «…un sacco qui nel Quartiere Residenziale.»          |
| pl   | «Jestem w salonie paznokci w Res.»           | «Jestem w salonie paznokci w Dzielnicy Mieszkalnej.» |
| ja   | «私、今ネイルサロンにいるのよ。» (имена нет) | «私、今住宅街のネイルサロンにいるのよ。»             |
| ko   | «난 지금 살림집에 있는 네일 살롱에 있어.»    | «난 지금 주거 지역에 있는 네일 살롱에 있어.»         |
| zh   | (уже «住宅区»)                               | без изменений                                        |

Полное имя: `в районе Рез` → `в Жилом районе` (ru), `Distretto Res` →
`Quartiere Residenziale` (it), `레지스트 구역` → `주거 지역` (ko, исправлена
смысловая ошибка «registry»), `District Res` → `District Residencial` и т. д.

Всего поправлено **224 строки** в 10 языках:

| Язык | Строк | в т.ч. Res District | Redlight | остальные топонимы |
| ---- | ----- | ------------------- | -------- | ------------------ |
| ru   | 21    | 6                   | 4        | 11                 |
| de   | 20    | 5                   | 8        | 7                  |
| es   | 19    | 6                   | 1        | 12                 |
| fr   | 14    | 5                   | 0        | 9                  |
| it   | 12    | 6                   | 1        | 5                  |
| ja   | 56    | 6                   | 35       | 15                 |
| ko   | 40    | 6                   | 25       | 9                  |
| pl   | 33    | 5                   | 18       | 10                 |
| pt   | 6     | 6                   | 0        | 0                  |
| zh   | 3     | 3                   | 0        | 0                  |

Res District — 54 строки из 60 возможных: в de/fr/pl одна-две строки уже были
описательными, в zh три уже были «住宅区».

## Рядом: соседние топонимы (нашёл разнобой — починил)

Проверены `Neon Rise`, `Neon City`, `Sector 1/2`, `Redlight District`,
`Residential District` по всем 10 языкам.

- **Neon Rise** — ru жил в четырёх формах: «Неоновый взлёт» (канон),
  «Неон-Райз», «Неон Rise», «Неоновое восхождение» → всё сведено к
  «Неоновый взлёт». de: «Neon-Himmel» → `Neon Rise`. es: «Ascensión Neón» →
  `Neon Rise`. fr: «Montée Néon» → `Neon Rise`. ja: «ニオン・ライズ» (описка),
  «ネオンライズ» → «ネオン・ライズ».
- **Neon City** — ru: «Неоновый город» → «Неон-Сити» (канон). de: «Neon-Stadt» →
  `Neon City`. es: латиница + «Ciudad Neon» без ударения → «Ciudad Neón».
  fr/it/pl: «Cité néon / Città Neon / Neonowe Miasto» → `Neon City`. ja:
  «ニューンシティ» → «ネオンシティ». zh: «霓虹市» → «霓虹城».
- **Residential District** (то же место, полное имя) — de: `Wohngebiet` и
  `WOHNBEZIRK` → `Wohnviertel`; es: `BARRIO RESIDENCIAL` → `Distrito
Residencial`; ja: «住宅地区 / 住宅地» → «住宅街»; ko: «주거 구역 / 주택가» →
  «주거 지역»; pl: `Dzielnica Mieszkaniowa` → `Dzielnica Mieszkalna`.
- **Redlight District** — ko был в четырёх формах; канон выбран **по частоте
  корпуса**: `레드라이트 지구` (53 вхождения в HEAD), к нему сведены
  `레드라이트 디스트릭트` / `레드라이트 지구의 아래층` / `하부`-варианты, а также
  старые `홍등가` (2) и `적색등 지구` (3) — итого 25 строк, включая
  «Lower/Upper» → «하층/상부 레드라이트 지구». Вариант `적신구` был отклонён на
  ревью как миноритарный (5 вхождений) и придуманный; в глоссарии он запрещён.
  de: `Rotlichtbezirk` → `Rotlichtviertel` (7). pl: «Czerwonych Latarni» →
  «Czerwonego Światła» (18), «Dolny Dzielnica» → «Dolna Dzielnica». ja:
  «ローライト地区» (описка) и «下赤信号地区» → «レッドライト地区»; «Lower/Upper»
  сведены к «下層/上層レッドライト地区» (см. ниже). ru: «Квартал красных
  фонарей» (UI-метка) → «Район красных фонарей», «Низкий Район» → «Нижний
  район».

### ja: Lower/Upper Redlight District (ревью)

Одна сущность писалась пятью способами. Сведено к единому виду:

- `下層レッドライト地区` — из `ローワー・レッドライト地区` (6), `レッドライト地区下層部`
  (большинство FSM-меток), `レッドライト地区の下層部`, `レッドライト地区の地下階層`,
  `レッドライト地区下層`, плюс разговорные `下層レッドで働いてる…` и `下の階の赤い場所…`
  (35 строк).
- `上層レッドライト地区` — из `アッパー・レッドライト地区`; короткая метка
  `Upper Redlight` → `上層レッドライト`, вход → `上層レッドライト入口`
  (в т. ч. исправлена ошибка `上側の赤信号入口` = «вход светофора»).
- Отдельная короткая метка `Lower District` (msgid без «Redlight») оставлена
  как `下層地区` — это другой ключ, не название района.
- **Sector 1/2** — встречается ровно в одной строке на язык, разнобоя нет.

## Что осталось (не топоним или вне рамок)

- Чисто регистровые варианты одного и того же названия (ru «Район красных
  фонарей» / «Район Красных Фонарей»; fr `Quartier rouge` / `quartier rouge`;
  pl `Dzielnica czerwonego światła` в метке) — это типографика, не смысл;
  отдельная задача, если владелец захочет единый регистр.
- de `Set to Residential` осталось непереведённым (класс «нет перевода»,
  не топоним).
- es/ja/ko/pl/pt «Nail Salon Clerk» имеют дубли msgid с разными спикерами и
  разными переводами (po2dat предупреждает `DUPE`) — это не топонимы.

## Проверки

- `npm run pot:check` — 0 ошибок, 21 предупреждение (все — rich-nesting POT,
  были до правки).
- `npm test` — 409 тестов, 409 pass (включая `po_completeness`, `rich_gate` на
  реальных `po/*.po`: текст `rich_translation` = `msgstr` — синхронизирован).
- `npm run typecheck` — чисто.
- `npm run po2dat` — пересобраны `runtime/patch_{ru,de,es,fr,it,ja,ko,pl,pt,zh}.dat`
  (17 374 строки каждый); в установку ничего не копировалось.
- Глоссарии: строки `Res District`, `the Res`, `Neon Rise`, `Neon City`,
  `Sector 1/2`, `Redlight District` добавлены в
  `.opencode/skills/translates/{lang}.md` (раздел консистентности); для ja
  добавлены отдельные строки `Lower Redlight District` / `Upper Redlight
District`; в ko зафиксирован частотный канон `레드라이트 지구`.

## Что проверить в игре

1. Та же задача: «Найди люк доступа «F04» снаружи, **в Жилом районе**».
2. Реплики про котиков: «Тут **в Жилом районе** их полно», «Ну, **в Жилом
   районе** ещё куча кошечек…».
3. Салон: «Я в ногтевом салоне **в Жилом районе**».
4. Метки карты/уровней: «Неон-Сити — Жилой район», «Район красных фонарей»,
   «Нижний район красных фонарей».
5. В ko: «주거 지역» (не «레지스트 구역»); красный район — «레드라이트 지구»
   (канон по частоте, не «적신구»).
6. В ja: «下層レッドライト地区» / «上層レッドライト地区» (не «ローワー»/«アッパー»).

## История

- 2026-12-04 — заведён по вопросу владельца, отдан сабагенту.
- 2026-12-04 — FIXED: «Res» подтверждён как Residential District; 221 строка
  в 10 языках; Res District, Neon Rise, Neon City, Residential District и
  Redlight District сведены к одному канону на язык; глоссарии обновлены;
  DAT пересобраны; тесты зелёные. Игра/установка не тронуты.
- 2026-12-04 — ревью: ko-канон Redlight откатан на частотный `레드라이트 지구`
  (`적신구` отклонён как миноритарный, 5 против 53); ja Lower/Upper сведены к
  `下層/上層レッドライト地区`; итог 224 строки, тесты и DAT перепрогнаны.
