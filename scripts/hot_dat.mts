/**
 * hot_dat.mts — собрать словарь языка ПРЯМО в установку, не трогая DLL.
 *
 * Зачем: игру с IL2CPP нельзя перезагрузить «на горячую» (managed-сборку не
 * выгрузить), но СЛОВАРЬ — это данные: плагин читает `patch_<lang>.dat` при
 * старте и по клавише **F8** перечитывает его в рантайме. Значит цикл правки
 * перевода такой: поправил po → `npm run hot ru` → в игре F8 → строки
 * обновились без перезапуска.
 *
 *   npm run hot            # ru (по умолчанию)
 *   npm run hot -- de      # другой язык
 *   npm run hot -- all     # все языки
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { findGameDir } from "./game_dir.mts";
import { l10nBinary } from "./text_cli.mts";
import { allLangs, SOURCE_LANG } from "./languages.mts";

const ROOT = resolve(import.meta.dirname, "..");
const bin = l10nBinary(ROOT);
if (!bin) {
  console.error("rust-l10n не собран — сначала: npm run l10n:build");
  process.exit(1);
}

const game = findGameDir();
if (!game) {
  console.error("не нашёл установку игры (Steam). Задайте TC_GAME_DIR.");
  process.exit(1);
}
const target = join(game, "mods", "NeonTranslatorDX");
if (!existsSync(target)) {
  console.error(`нет папки мода: ${target} — сначала установите мод (npm run deploy)`);
  process.exit(1);
}

const arg = process.argv[2] ?? "ru";
const langs = arg === "all" ? allLangs().filter((l) => l !== SOURCE_LANG) : [arg];

mkdirSync(join(ROOT, "runtime"), { recursive: true });
for (const lang of langs) {
  const staged = join(ROOT, "runtime", `patch_${lang}.dat`);
  const run = spawnSync(bin, ["po2dat", lang, "--root", ROOT, "--out", staged], {
    encoding: "utf8",
  });
  if (run.status !== 0) {
    console.error(`po2dat ${lang}: ${(run.stderr || "").trim() || `exit ${run.status}`}`);
    process.exit(1);
  }
  const out = join(target, `patch_${lang}.dat`);
  copyFileSync(staged, out);
  console.log(`+ ${lang}: ${out}`);
}
console.log("готово — в игре нажмите F8, словарь перечитается без перезапуска");
