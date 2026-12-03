# BUG-0032 — Тело попапа пикапа снова английское: шаблон с `<b>` не совпадал

- **Статус:** FIXED (проверить в игре)
- **Серьёзность:** minor
- **Область:** Перевод / рантайм-шаблоны
- **Дата:** 2026-12-03
- **Версия/сборка:** мод 2026.12.02 (DLL от 2026-12-01 09:54), язык интерфейса ru
- **Окружение:** Windows 11, игра запущена владельцем (не перезапускалась)

## Что видно

Попап разблокировки пикапа: заголовок переведён, тело — нет.

```text
Пикап разблокирован!
[Bunny Bouncer - Nova] has been unlocked in your Gallery!
Do you want to view the pinup?
```

## Шаги

1. Играть на русском интерфейсе.
2. Разблокировать пин-ап (галерея).
3. Дождаться попапа «Пикап разблокирован!».

**Ожидалось:** заголовок и тело на языке интерфейса (так обещал BUG-0025).
**Фактически:** тело остаётся английским.

## Доказательства

- Скрин в чате, 2026-12-03 (в `attachments/` не копировался: игра не
  перезапускалась, окно не трогали).
- Дамп текущей сборки (`Assembly-CSharp.dll`, mtime 2026-11-25, #US-куча,
  прочитан без запуска игры 2026-12-03): тело собрано из литералов
  `<b>[` + имя + `]</b> has been unlocked in your Gallery! Do you want to view the pinup?`
  — **с тегами**, как и в BUG-0025.
- В исходниках шаблон есть, но тоже с тегами:
  `config/ui-language-page.mts` → `runtimeTemplates`:
  `<b>[{0}]</b> has been unlocked in your Gallery! Do you want to view the pinup?`
  (генерится в `.opencode/skills/build-translator/source/NeonPageData.g.cs`).
- На скрине текст без жирного — это не «игра отдаёт без тегов»: UI-путь
  плагина сам срезает разметку перед поиском перевода.

## Причина

`TranslatorPlugin.OnTextAssigned` (и другие UI-пути) ищут перевод по
`StripRichTags(value).Trim()`, то есть по ключу **без тегов**:
`[Bunny Bouncer - Nova] has been unlocked in your Gallery! Do you want to view the pinup?`

`TryKnownTemplate` → `MatchTemplate` сравнивал литералы **точно**
(`StartsWith`/`EndsWith`/`IndexOf`, Ordinal). Шаблон `<b>[{0}]</b> has been…`
начинается с `<b>[`, а ключ — с `[`; совпадения нет → фолбэк в словарь →
точного ключа там нет → английский.

Это рецидив BUG-0025, но причина другая: не «шаблона нет», а «шаблон с
rich-text разметкой не совпал с нормализованным ключом».

## Правка

- `.opencode/skills/build-translator/source/NeonTemplateCore.cs` — новый
  Unity-независимый матчер: точный проход, затем проход с `StripRichTags` с
  ОБЕИХ сторон; захваты очищаются от тегов; `Fill` подставляет имя в шаблон
  перевода (а не в исходный ключ). RGX разметки переехал сюда же.
- `.opencode/skills/build-translator/source/TranslatorPlugin.cs` —
  `MatchTemplate`/`FillTemplate`/`StripRichTags` делегируют в ядро; поведение
  остальных вызовов не менялось.
- `.opencode/skills/build-translator/scripts/build.mts` — `NeonTemplateCore.cs`
  в `SOURCE_FILES` (иначе DLL собиралась бы без него).
- `.opencode/skills/build-translator/tests/template_match.test.mts` — новый
  поведенческий тест: `NeonTemplateCore.cs` компилируется настоящим `csc.exe`
  и прогоняется по ВСЕМ `runtimeTemplates` (обе стороны: шаблон с тегами ↔
  ключ без тегов), плюс `<color=…>` и `{0}`/`{1}`, плюс подстановка имени в
  перевод для всех 10 языков.
- `config/ui-language-page.test.mts` — к тесту полноты добавлена сверка
  набора ключей: у каждой строки ровно все языки спека (пропуск колонки
  теперь падает, а не даёт английский в игре).
- Пересобрано штатной командой: `node .opencode/skills/build-translator/scripts/build.mts`
  → `runtime/NeonTranslatorDX.dll` (218.5 KB). В установку **не копировалось**
  (просьба владельца: проверка в игре позже), игра не перезапускалась.

## Что подставится в попап (все языки)

Имя «Bunny Bouncer - Nova» тоже переводится словарём (`patch_<lang>.dat`):
ru/zh/de/ja/ko/pl — свой перевод, es/pt/fr/it — оставлено английским.

| Язык | Тело попапа (разметка `<b>` снята для читаемости)                                                |
| ---- | ------------------------------------------------------------------------------------------------ |
| en   | [Bunny Bouncer - Nova] has been unlocked in your Gallery! Do you want to view the pinup?         |
| zh   | [兔女郎门童——诺瓦] 已在你的画廊中解锁！要看这张海报吗？                                          |
| ru   | [Зайка-вышибала — Нова] — разблокировано в вашей галерее! Хотите посмотреть пин-ап?              |
| es   | [Bunny Bouncer - Nova] se ha desbloqueado en tu galería. ¿Quieres ver el póster?                 |
| pt   | [Bunny Bouncer - Nova] foi desbloqueado na sua galeria. Quer ver o pôster?                       |
| de   | [Bunny-Türsteher - Nova] wurde in deiner Galerie freigeschaltet! Möchtest du das Pin-up ansehen? |
| ja   | [バニーバウンサー — ノヴァ] がギャラリーで解放されました！ピンナップを見ますか？                 |
| fr   | [Bunny Bouncer - Nova] a été débloqué dans votre galerie ! Voulez-vous voir le pin-up ?          |
| pl   | [Bramkarka-króliczek - Nova] zostało odblokowane w twojej galerii! Chcesz zobaczyć plakat?       |
| ko   | [버니 바운서 - 노바]이(가) 갤러리에서 잠금 해제되었습니다! 핀업을 보시겠어요?                    |
| it   | [Bunny Bouncer - Nova] è stato sbloccato nella tua galleria! Vuoi vedere il pin-up?              |

## Проверка

```bash
node --test .opencode/skills/build-translator/tests/*.test.mts config/ui-language-page.test.mts
# 40/40 pass, включая NeonTemplateCore (compiled C#) и контракт языков

npm run typecheck   # без ошибок
npx oxlint --fix + npx prettier --write по изменённым .mts
node .opencode/skills/build-translator/scripts/build.mts  # DLL собрана
```

Осталось проверить в игре (после команды владельца, без перезапуска сейчас):

- попап пикапа на ru: тело по-русски, имя «Зайка-вышибала — Нова», жирное не
  задвоено;
- выборочно 2–3 языка (zh/ja/de) на том же попапе;
- уведомления сцены/персонажа из BUG-0025 (`Unlocked … in the Scene Gallery`,
  `Character Gallery`) — они используют те же шаблоны и должны матчиться
  после правки.

## Что осталось (не расширял молча)

- `RuntimeLookup` (статичные `runtimeStrings`) по-прежнему сравнивает ключ
  точно, а UI-путь передаёт его без тегов. Единственная тегированная строка —
  `<color=red>(Available in future release)</color>` — останется английской,
  пока сравнение там не станет tag-insensitive. Это отдельный класс (не
  `runtimeTemplates`), в текущую правку не входит.
- Все 10 текущих `runtimeTemplates` после фикса матчатся; новых шаблонов не
  добавлял.

## Второй случай (2026-12-03): «Mistress and Zoey in a Gloryhole»

Тот же попап, другое имя пикапа: тело осталось английским
(`[Mistress and Zoey in a Gloryhole] has been unlocked in your Gallery! …`),
заголовок «Пикап разблокирован!» переведён.

Причина та же. Это **не новый баг** и не новый регресс: владелец видит старую
сборку — в установке лежит DLL от 2026-12-01 09:54, а исправленная собрана
2026-12-03 10:47 и в игру не копировалась (игру не перезапускаем по просьбе
владельца).

Проверка исправленного матчера на этом имени (харнесс из `NeonTemplateCore.cs`):

```text
match=True
out=<b>[Mistress and Zoey in a Gloryhole]</b> — разблокировано в вашей галерее! Хотите посмотреть пин-ап?
```

## Третий случай (2026-12-03): «Zoey drunk with Klaudia 2»

Снова тот же попап, имя `[Zoey drunk with Klaudia 2]` — тело английское.
Проверка харнессом на этом имени: матчер находит шаблон и подставляет перевод
(разметка `<b>` снимается для читаемости):

```text
match=True
out=<b>[Zoey drunk with Klaudia 2]</b> — разблокировано в вашей галерее! Хотите посмотреть пин-ап?
```

Состояние установки на момент скрина (обе части старые):

| Файл                   | В игре           | В репозитории    |
| ---------------------- | ---------------- | ---------------- |
| `NeonTranslatorDX.dll` | 2026-12-01 09:54 | 2026-12-03 10:47 |
| `patch_<lang>.dat`     | 2026-12-01 09:55 | 2026-12-03 11:12 |

Вывод: дефект уже исправлен в коде и артефактах; в игре он остаётся, пока не
разложены новые файлы и игра не перезапущена (ждём разрешения владельца).

## История

- 2026-12-03 — заведён (TRIAGED), отдан сабагенту.
- 2026-12-03 — причина подтверждена по #US-дампу (теги есть, плагин их
  срезает); общий tag-insensitive матчер, тесты, DLL пересобрана. FIXED
  (проверить в игре).
