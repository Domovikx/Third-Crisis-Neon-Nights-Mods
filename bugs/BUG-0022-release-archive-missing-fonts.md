# BUG-0022 — В релизном архиве нет Rubik и лицензий шрифтов

- **Статус:** FIXED (архив пересобран)
- **Серьёзность:** blocker (для чистой установки)
- **Область:** Релиз / упаковка
- **Дата:** 2026-11-29

## Симптом

Аудит архива `dist/NeonTranslatorDX-v2026.11.29-manual.7z`: в
`mods/NeonTranslatorDX/fonts/` лежат только Noto*-шрифты и `typography.json`,
лицензий нет.

## Причина

`installer-ui/scripts/build_payload.mts` держал СВОЙ список шрифтов
(`PAYLOAD_FONTS = [RobotoCondensed-Regular, NotoSansSC/JP/KR/Marks]`), который
разошёлся с тем, что реально грузит рантайм (`NeonFonts.CreateFace("lat")` →
`fonts/Rubik-Regular.ttf`). Лицензии паковальщик не копировал вовсе.

Последствие: чистая установка из архива не собирает латинское лицо; русский
текст (язык по умолчанию) падает в игровой шрифт без кириллицы.

## Лечение

- `PAYLOAD_FONTS` теперь выводится из единого источника —
  `MAIN_FONT` + `CJK_FONTS` модуля деплоя (DRY);
- добавлены `PAYLOAD_LICENSES` (`LICENSE-OFL-Rubik`, `-Noto`, `-NotoSans`) —
  требование `docs/fonts.md` и OFL/Apache;
- payload и архив пересобраны: 26 файлов, в `fonts/` есть `Rubik-Regular.ttf`
  и все три лицензии.
