# CLI-план установки

`install.mts` — тонкая обёртка над деплоем: находит игру, сверяет язык с
приоритетом и показывает точный план раскладки. Вся логика копирования живёт в
`.opencode/skills/deploy-translator/scripts/deploy.mts` — второй реализации нет.

```bash
node installer/install.mts                          # план для ru (dry-run)
node installer/install.mts --lang de                # другой язык
node installer/install.mts --game "D:/Games/Third Crisis Neon Nights"
node installer/install.mts --lang en                # native-режим (без словаря)
node installer/install.mts --apply                  # выполнить установку
```

## Что делает

- Ищет установку игры: `TCNN_GAME_DIR` → Steam-библиотеки → проверка маркеров
  (`*.exe`, `Managed/Assembly-CSharp.dll`).
- Сверяет язык с `config/language-priority.mts` (JSON рядом — артефакт; нельзя
  поставить язык вне приоритета).
- Строит план: что откуда куда копируется, чего не хватает.
- Возвращает код 1, если не хватает обязательных артефактов (DLL, шрифт, словарь).
- С `--apply` выполняет тот же план через `executeDeploy`.

## GUI

Менеджер для игрока — `NeonTranslatorDX Manager` в `installer-ui/` (Tauri 2:
React 19 + StyleX; Rust-команды `status/install/update/uninstall/verify`; ручной
`.7z` с тем же манифестом). Сборка, payload и подпись — `installer-ui/README.md`.

## Раскладка установки (контракт)

- `dwmapi.dll` (прокси/лоадер) → корень игры — единственный файл вне папки мода
- `runtime/NeonTranslatorDX.dll` → `<игра>/mods/NeonTranslatorDX/`
- `runtime/patch_<lang>.dat` → `<игра>/mods/NeonTranslatorDX/` (кроме `en`)
- `fonts/*.ttf` + `fonts/typography.json` → `<игра>/mods/NeonTranslatorDX/fonts/`
- `mods/NeonTranslatorDX/active_lang.txt` → генерируется (код языка)
- `mods/NeonTranslatorDX/install-manifest.json` → генерируется (файл, размер, sha256)
