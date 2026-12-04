# pl — особенности перевода на польский (EN→PL, adult visual novel)

Статус DRAFT — наполняет переводчик (обязательно носитель), правит только
этот файл. Общее ядро (механика, copy-through, теги, залго, ревью) — в
`core.md`, здесь только польская специфика зеркалом секций `ru.md` 1–9.

<!-- PROMPT-START -->

Polish specifics:

- Address: ty with lovers/friends, pan/pani with strangers/officials. Intimate switch to ty is a closeness marker.
- 7 cases: decline proper names and addressee nouns. Addressee gender from the speaker tag; feminine past forms for women.
- Moans/SFX adapted to Polish phonetics, never transliterated (full table below in section 3). Caps stay caps.
- Register matched to scene (levels below in section 5). Diacritics mandatory: ą ć ę ł ń ó ś ź ż.
- Typography: quotes „...".

<!-- PROMPT-END -->

### 1. Род и падежи

TODO: 7 падежей для адресата и имён, женские формы прошедшего времени,
обход рода при неизвестном.

### 2. Обращение: ty / pan/pani

- Любовники, близкие, друзья → ty
- Незнакомцы, официоз → pan/pani
- Переход pan/pani→ty в интиме → маркер сближения

### 3. Стоны и SFX (адаптировать под польскую фонетику, не транслитерировать)

TODO: полная таблица с носителем. Черновик:

- `Ah!` → `Ach!`
- `Oh!` → `Oj!`
- `Mmm` → `Mhm`
- `Fuck!` (междометие) → `Cholera! / Kurwa!` (только жёсткий контекст)
- Капслок сохранять, дефисы для слогов, звёздочки сохранять.

### 4. God и мольбы

TODO: что естественно в экстазе по-польски.

### 5. Уровни лексики

TODO: три уровня с примерами. Клинические термины — только намеренно.

### 6. Словарь частей тела и действий

TODO: синонимические ряды с пометками уровня. Не повторять один термин
3+ строки подряд.

### 7. Естественность — никаких калек с английского

TODO: типичные кальки EN→PL и замены.

### 8. Типографика

- Кавычки `„..."`, диакритика обязательна: ą ć ę ł ń ó ś ź ż.

### 9. Консистентность (глоссарий, решает переводчик)

| Оригинал               | Перевод                        | Примечание                    |
| ---------------------- | ------------------------------ | ----------------------------- |
| `Zoey`                 | `Zoey`                         | женский                       |
| `Sarah`                | `Sara`                         | женский                       |
| `Max`                  | `Max`                          | **женский!**                  |
| `Nova`                 | `Nova`                         | женский                       |
| `Jay`                  | `Jay`                          | мужской                       |
| `Res District`         | `Dzielnica Mieszkalna`         | не «Rezydencjalna» / не «Res» |
| `the Res`              | `Dzielnica Mieszkalna`         | тот же район                  |
| `Residential District` | `Dzielnica Mieszkalna`         |                               |
| `Neon Rise`            | `Neon Rise`                    | латиницей                     |
| `Neon City`            | `Neon City`                    | латиницей                     |
| `Sector 1`/`Sector 2`  | `Sektor 1`/`Sektor 2`          |                               |
| `Redlight District`    | `Dzielnica Czerwonego Światła` | не «Czerwonych Latarni»       |

Одинаковые английские фразы в разных файлах — одинаково. Контекст 3–5 строк.
