/**
 * build_payload_archive.mts — пакет словарей отдельным ассетом релиза.
 *
 * Exe менеджера — портативный и маленький (~5 МБ), payload не вшивается.
 * Пакет (`installer-ui/payload/**`, 26 файлов) упаковывается в
 * `payload-<V>.7z` с максимальным сжатием (LZMA2, `-mx=9`, solid) и
 * публикуется рядом с `payload-<V>.7z.sha256`. Менеджер скачивает его при
 * первом «Установить» и проверяет sha256.
 *
 *   node installer-ui/scripts/build_payload_archive.mts [--version V] [--payload dir] [--out dist]
 *
 * Архив содержит содержимое payload БЕЗ корневой папки: `dwmapi.dll`,
 * `payload.json`, `mods/NeonTranslatorDX/…` — ровно то, что кладётся в игру.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import process from "node:process";

import {
  DEFAULT_OUT as DEFAULT_PAYLOAD,
  countFiles,
  find7z,
  todayVersion,
} from "./build_payload.mts";

export const REPO_ROOT = resolve(import.meta.dirname, "../..");

export interface PayloadArchiveArgs {
  version: string;
  payload: string;
  out: string;
  help: boolean;
}

export interface PayloadArchiveReport {
  archive: string;
  sha256Path: string;
  sha256: string;
  version: string;
  files: number;
  bytes: number;
  archiveBytes: number;
  solid: boolean;
}

const USAGE = `Пакет словарей для портативного менеджера

  node installer-ui/scripts/build_payload_archive.mts [--version V] [--payload <dir>] [--out <dir>]

  --version  версия пакета YYYY.MM.DD (по умолчанию сегодня)
  --payload  папка payload (по умолчанию installer-ui/payload)
  --out      каталог вывода (по умолчанию dist/)
  --help     эта справка

Итог: payload-<V>.7z (+ .sha256), LZMA2 -mx=9 solid, проверка 7z t.
`;

export function parseArgs(argv: string[]): PayloadArchiveArgs {
  const args: PayloadArchiveArgs = {
    version: todayVersion(),
    payload: DEFAULT_PAYLOAD,
    out: join(REPO_ROOT, "dist"),
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--version") args.version = argv[++i] ?? "";
    else if (arg.startsWith("--version=")) args.version = arg.slice("--version=".length);
    else if (arg === "--payload") args.payload = resolve(argv[++i] ?? "");
    else if (arg.startsWith("--payload=")) args.payload = resolve(arg.slice("--payload=".length));
    else if (arg === "--out") args.out = resolve(argv[++i] ?? "");
    else if (arg.startsWith("--out=")) args.out = resolve(arg.slice("--out=".length));
    else throw new Error(`неизвестная опция: ${arg}`);
  }
  if (!args.version) throw new Error("--version без значения");
  return args;
}

export function archiveName(version: string): string {
  return `payload-${version}.7z`;
}

export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** `Solid = +` из `7z l -slt` (для отчёта и теста). */
export function parseSolidListing(text: string): boolean {
  return /^Solid = \+/m.test(text);
}

function run(sevenZip: string, args: string[], cwd: string): string {
  const result = spawnSync(sevenZip, args, { cwd, encoding: "utf8", windowsHide: true });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0) throw new Error(`7z ${args[0]}: ${out.trim()}`);
  return out;
}

/** Собрать `payload-<V>.7z` + `.sha256` и проверить архив. */
export function buildPayloadArchive(args: PayloadArchiveArgs): PayloadArchiveReport {
  const sevenZip = find7z();
  if (!sevenZip) throw new Error("нужен 7-Zip (7z.exe)");
  if (!existsSync(args.payload)) throw new Error(`нет папки payload: ${args.payload}`);

  const info = countFiles(args.payload);
  if (!info.files) throw new Error(`payload пуст: ${args.payload}`);

  mkdirSync(args.out, { recursive: true });
  const archive = join(args.out, archiveName(args.version));
  rmSync(archive, { force: true });
  rmSync(`${archive}.sha256`, { force: true });

  // `-ms=on` — solid: все файлы одним блоком (лучше жмёт одинаковые словари).
  run(sevenZip, ["a", "-t7z", "-mx=9", "-m0=lzma2", "-ms=on", archive, "*"], args.payload);
  // `7z t` — полная проверка CRC сразу после сборки.
  run(sevenZip, ["t", archive], args.out);

  const listing = run(sevenZip, ["l", "-slt", archive], args.out);
  const solid = parseSolidListing(listing);
  const sha256 = sha256File(archive);
  const sha256Path = `${archive}.sha256`;
  writeFileSync(sha256Path, `${sha256}  ${basename(archive)}\n`, "utf8");

  return {
    archive,
    sha256Path,
    sha256,
    version: args.version,
    files: info.files,
    bytes: info.bytes,
    archiveBytes: readFileSync(archive).byteLength,
    solid,
  };
}

function main(argv: string[]): number {
  let args: PayloadArchiveArgs;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    return 1;
  }
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  try {
    const report = buildPayloadArchive(args);
    console.log(`==> пакет: ${report.archive}`);
    console.log(
      `    ${report.files} файлов, ${(report.bytes / 1048576).toFixed(2)} MB -> ${(report.archiveBytes / 1048576).toFixed(2)} MB (solid: ${report.solid ? "да" : "нет"})`,
    );
    console.log(`    sha256: ${report.sha256}`);
    console.log(`    подпись: ${report.sha256Path}`);
    return 0;
  } catch (error) {
    console.error(`ОШИБКА: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (import.meta.filename === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
