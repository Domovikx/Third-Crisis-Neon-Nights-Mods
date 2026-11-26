# [2026-11-26] Менеджер: вернуть воспроизводимость тестов и приёмки

Статус: READY.

## Проблема

E2E менеджера на живой игре **был** и записан в README (install → status →
verify 20/20 → uninstall → diff 0/0/0, 2026.11.26). Но сейчас он
**невоспроизводим**:

- `cargo test` падает: `resource path '..\payload' doesn't exist` (payload —
  сборочный артефакт, в git его нет);
- `installer-ui npm test` (vitest) не запускается — нет `node_modules`;
- exe менеджера и `dist/` не собраны;
- скрипты приёмки (`tmp/clean_room.mts`, `tmp/e2e_game.ps1`) лежали в `tmp/`
  и стёрты — нарушение правила «инструмент живёт в репозитории».

## Что сделать

1. **Зависимости:** `cd installer-ui && npm ci` (проверить, что vitest ставится
   и тесты идут).
2. **Payload как фикстура для тестов:** `cargo test` не должен требовать
   собранного `payload/`. Варианты: (а) build.rs при отсутствии `payload`
   подставляет минимальную фикстуру из `src-tauri/tests/fixtures/payload/`,
   (б) тесты запускаются с `PAYLOAD_DIR`, указывающим на фикстуру. Выбрать
   более простой (KISS), покрыть тестом, что фикстура валидна.
3. **Сборка артефактов:** `npm run build` (runtime DLL), `npm run po:update` +
   `po2dat` для всех языков, `npm run build:proxy` (dwmapi), `npm run payload`,
   `cargo build --release`.
4. **Приёмка CLI:** `NeonTranslatorDXManager.exe --selftest` (временная «игра»),
   затем `--install/--status/--verify/--uninstall` на временной копии папки.
5. **Приёмка на живой игре** (после задачи E2E): snapshot → install →
   status/verify → uninstall → snapshot → diff. Скрипты **перенести в
   `installer-ui/scripts/`** (`clean_room.mts`, `e2e_game.ps1`), а не в `tmp`.
6. **README:** обновить раздел тестов — какие команды нужны с нуля, что
   является артефактом, что фикстурой.

## Приёмка

- [ ] С чистого клона `npm run test:installer` зелёный без ручной сборки payload
- [ ] `installer-ui npm test` (vitest) зелёный
- [ ] `--selftest` и CLI-приёмка записаны с выводом
- [ ] Приёмка на живой игре повторена, результаты в этом файле
- [ ] Скрипты приёмки лежат в репозитории, `tmp` — только логи/скриншоты

## Вне рамок

- Подпись exe сертификатом (отдельная задача, нужен сертификат).
- Публикация в Nexus/Boosty.
