# Steam-гайд TCNN: опубликованный текст

Статус: PUBLISHED (2026-12-03) —
<https://steamcommunity.com/sharedfiles/filedetails/?id=3849962976>.
В Steam ушла EN-версия: заголовок с полным перечнем языков и семь разделов —
What you get · **Languages** · Install · Switch language in game · Remove ·
FAQ · Links (в каждом, где уместно, — скриншот). Языки перечислены трижды:
в заголовке, в описании и отдельным разделом с нативными названиями (SEO:
Steam ищет по названию, описанию и тексту разделов).

После публикации Steam повесил баннер «работа ещё не прошла автоматическую
проверку контента» — гайд временно скрыт, пока робот не проверит внешние
ссылки (лендинг/GitHub/Boosty). Это нормальный первый проход, ждём.

RU-версия ниже остаётся заготовкой: для неё нужен отдельный гайд, если владелец
решит его сделать.

Скилл — `indie-ops/skills/steam-guide`, воронка — `indie-ops/docs/selling-posts.md`.

**Модель:** лендинг-фёрст. Гайд не пытается сам всё объяснить — он даёт ценность,
доказательство скриншотом и уводит на лендинг, где кнопки скачивания, языки и
поддержка. Донат-ссылок (Boosty/Patreon) в гайде НЕТ: всё, включая поддержку,
разруливает лендинг. Гайд не должен продавать донат раньше, чем человек дошёл
до страницы.

**App ID:** 3400350 · **Лендинг:** https://domovikx.github.io/Third-Crisis-Neon-Nights-Mods/
**Релизы:** https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases

## Скриншоты (SFW, 16:9)

1. Меню игры с русским переводом — `tmp/shots/landing/menu-ru.png` (кроп 16:9).
2. Панель языков по плашке в правом нижнем углу — `tmp/shots/landing/language-panel-ru.png`.
3. Менеджер, экран «Установить» — `tmp/shots/redesign/r5-install.png` / `rel-installed.png`.
4. Менеджер, экран «Играть / Удалить» — `tmp/shots/redesign/r6-live.png`.
5. Лендинг — `tmp/shots/redesign/live-landing.png`.

---

## EN (основная версия)

**Заголовок:** Full translation — 10 languages, one-click install (free)

**Body:**

> This is a free fan translation of Third Crisis: Neon Nights. Ten languages,
> the whole text, no paywall: install, play, remove without leftovers.
>
> **Download and quick start:** https://domovikx.github.io/Third-Crisis-Neon-Nights-Mods/
>
> Everything is on the landing page: the manager, the full package, language
> list and FAQ. Steam shows English; the translation lives next to the game and
> does not touch Steam files, saves or achievements.
>
> **Install (two ways)**
>
> 1. Download the portable manager (~6 MB, no installer, no admin rights) and
>    run it. Windows may warn about an unsigned program: in the “Security
>    Warning — Open file” window press **Run**; if SmartScreen appears instead,
>    press **More info → Run anyway**. The warning may appear once — untick
>    “Always ask before opening this file”, or launch the manager from the
>    shortcut it creates (the manager copies itself to your profile, and the
>    shortcut points there). The manager finds the game in Steam itself; the
>    first Install downloads the full package (~5 MB), then installs it.
> 2. No .exe: download the same full package (7z) and unpack it into the game
>    folder. Same result, nothing to run.
>
> **Switch language in game**
>
> Click the language chip in the bottom-right corner of the game and pick a
> language in the panel. The game restarts with the new text. On the first
> launch the game starts in the manager's interface language (the manager
> follows your system language); if you installed the 7z by hand, it starts in
> Russian (`ru`) — change it with the same chip. The full pack with all ten
> translations is downloaded once on the first install and kept in
> `%LOCALAPPDATA%\NeonTranslatorDX`, so later installs are offline.
>
> **Remove**
>
> Press Remove in the manager. The game returns to English; saves, achievements
> and Steam files stay untouched. Manual install: delete `mods/NeonTranslatorDX/`
> and `dwmapi.dll` in the game folder.
>
> **FAQ**
>
> - Antivirus flags `dwmapi.dll` — it is the mod loader that makes the game read
>   the translation; it makes no network calls. The source code is public.
> - Save files and achievements are not touched.
> - Steam updated the game? Open the manager and press Check again — it will
>   report what is missing and restore it.
> - Translation does not appear: make sure the game is the Steam version and the
>   patch is installed into the folder with `Third Crisis Neon Nights.exe`.
>
> **Links**
>
> - Manager (direct .exe, current v2026.12.06):
>   https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases/download/v2026.12.06/NeonTranslatorDX-Manager-v2026.12.06.exe
> - Landing and downloads (always the latest version):
>   https://domovikx.github.io/Third-Crisis-Neon-Nights-Mods/
> - Releases: https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases
> - Source code: https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods
>
> Fan translation, not affiliated with Anduo Games. A purchased copy of the game
> is required. 18+.

---

## RU (вторая версия, если владелец захочет отдельный гайд)

**Заголовок:** Полный перевод — 10 языков, установка в один клик (бесплатно)

> Бесплатный фанатский перевод Third Crisis: Neon Nights: весь текст, десять
> языков, без платного доступа. Поставил, поиграл, удалил без следов.
>
> **Скачать и начать:** https://domovikx.github.io/Third-Crisis-Neon-Nights-Mods/
>
> На лендинге — менеджер, полный пакет, список языков и FAQ. Steam остаётся на
> английском: перевод лежит рядом с игрой и не трогает файлы Steam, сохранения
> и достижения.
>
> **Установка (два способа)**
>
> 1. Скачайте портативный менеджер (~6 МБ, без установщика и без прав
>    администратора) и запустите. Windows может предупредить о неподписанной
>    программе: в окне «Открыть файл — предупреждение системы безопасности»
>    нажмите **«Запустить»**; если вместо него SmartScreen — **«Подробнее» →
>    «Выполнить в любом случае»**. Предупреждение может появиться один раз —
>    снимите «Всегда спрашивать при открытии этого файла» или запускайте
>    менеджер с ярлыка, который он создаёт (менеджер копирует себя в профиль,
>    и ярлык ведёт туда). Менеджер сам найдёт игру в Steam; при первом
>    «Установить» он скачает полный пакет (~5 МБ) и поставит его.
> 2. Без .exe: скачайте тот же полный пакет (7z) и распакуйте в папку игры.
>    Результат тот же, запускать ничего не нужно.
>
> **Как включить язык**
>
> В игре нажмите плашку языка в правом нижнем углу и выберите язык в панели.
> Игра перезапустится с новым текстом. При первом запуске игра стартует на
> языке интерфейса менеджера (менеджер берёт язык системы); если ставили 7z
> вручную — на русском (`ru`), сменить можно той же плашкой. Полный пакет со
> всеми десятью переводами скачивается один раз при установке и лежит в
> `%LOCALAPPDATA%\NeonTranslatorDX`, дальше установка идёт без сети.
>
> **Удаление**
>
> Кнопка «Удалить» в менеджере: игра вернётся к английскому, сохранения,
> достижения и файлы Steam останутся на месте. При ручной установке удалите
> папку `mods/NeonTranslatorDX/` и `dwmapi.dll` в папке игры.
>
> **FAQ**
>
> - Антивирус ругается на `dwmapi.dll` — это загрузчик мода, он подхватывает
>   перевод и не ходит в сеть; исходный код открыт.
> - Сохранения и достижения не затрагиваются.
> - Steam обновил игру? Откройте менеджер и нажмите «Проверить снова» — он
>   покажет, чего не хватает, и вернёт файлы.
> - Перевод не появился: проверьте, что игра из Steam и патч стоит в папке с
>   `Third Crisis Neon Nights.exe`.
>
> **Ссылки**
>
> - Менеджер (прямой .exe, текущая v2026.12.06):
>   https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases/download/v2026.12.06/NeonTranslatorDX-Manager-v2026.12.06.exe
> - Лендинг и скачивание (всегда последняя версия):
>   https://domovikx.github.io/Third-Crisis-Neon-Nights-Mods/
> - Релизы: https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases
> - Исходный код: https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods
>
> Фанатский перевод, не связан с Anduo Games. Нужна купленная копия игры. 18+.

---

## Что сделать после ревью

1. Создать гайд (`steamcommunity.com/sharedfiles/editguide/?appid=3400350`),
   язык EN, видимость Public, 5 скриншотов.
2. Проверить на живой странице без логина: ссылки, картинки, первый экран.
3. Вписать URL в `installer-ui/src/App.tsx` → `STEAM_GUIDE_URL` (кнопка в
   подвале включится) и в лендинг.
4. Обновить `tasks/2026-12-02-steam-guide.md` (статус DONE + ссылка).
