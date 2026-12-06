/**
 * build_full_archive.mts — ЕДИНЫЙ пакет релиза NeonTranslatorDX.
 *
 * Один `.7z` годится и менеджеру, и ручной установке:
 *
 *   dwmapi.dll
 *   payload.json                       описание пакета (версия/языки) для менеджера
 *   mods/NeonTranslatorDX/…            DLL, шрифты, все 10 словарей
 *   mods/NeonTranslatorDX/active_lang.txt   стартовый язык ручной установки (ru)
 *   README-INSTALL.md                  инструкция (версия подставлена)
 *   fomod/info.xml, fomod/ModuleConfig.xml  для Vortex
 *
 * Менеджер скачивает этот же файл, распаковывает в
 * `%LOCALAPPDATA%\NeonTranslatorDX\payload-<V>\` и ставит из него: в игру
 * копируются только `dwmapi.dll` и `mods/NeonTranslatorDX/`, остальное
 * (`payload.json`, README, fomod) остаётся в кэше.
 *
 * Гейт расхождений (инцидент 2026-12-05: ручной архив вёз старую DLL):
 * `NeonTranslatorDX.dll` ВНУТРИ архива обязан совпадать по sha256 с
 * `runtime/NeonTranslatorDX.dll`, а `payload.json` — лежать в корне и называть
 * ту же версию, что `--version`. Проверка идёт после упаковки, по содержимому
 * архива, а не по staging-папке.
 *
 *   npm run package:archive -- --version YYYY.MM.DD
 *   node installer-ui/scripts/build_full_archive.mts [--version V] [--out dist]
 *        [--payload <dir>] [--dll <ref>] [--reuse]
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import process from "node:process";

import {
  DEFAULT_OUT as DEFAULT_PAYLOAD,
  LOADER,
  MOD_REL,
  PAYLOAD_INFO,
  RUNTIME_DLL,
  buildPayload,
  countFiles,
  find7z,
  parseArgs as parsePayloadArgs,
  todayVersion,
} from "./build_payload.mts";

export const REPO_ROOT = resolve(import.meta.dirname, "../..");

/** Ссылка для гейта DLL по умолчанию: собранный рантайм репозитория. */
export const DEFAULT_REFERENCE_DLL = join(REPO_ROOT, "runtime", RUNTIME_DLL);

/**
 * Типы, которые Nexus считает исполняемыми и отправляет в карантин.
 * В пакете их быть не должно ни одного (проверяется до упаковки).
 */
export const FORBIDDEN_EXTENSIONS = [
  ".exe",
  ".cmd",
  ".bat",
  ".com",
  ".ps1",
  ".psm1",
  ".vbs",
  ".vbe",
  ".js",
  ".jse",
  ".wsf",
  ".wsh",
  ".msi",
  ".scr",
];

export interface FullArchiveArgs {
  version: string;
  out: string;
  payload: string;
  /** Эталонная DLL для гейта расхождений. */
  dll: string;
  reuse: boolean;
  help: boolean;
}

export interface FullArchiveReport {
  archive: string;
  sha256: string;
  version: string;
  files: number;
  bytes: number;
  archiveBytes: number;
  solid: boolean;
  entries: string[];
  /** sha256 DLL внутри архива (== эталон). */
  dllSha256: string;
}

export function parseArgs(argv: string[]): FullArchiveArgs {
  const args: FullArchiveArgs = {
    version: todayVersion(),
    out: join(REPO_ROOT, "dist"),
    payload: DEFAULT_PAYLOAD,
    dll: DEFAULT_REFERENCE_DLL,
    reuse: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--reuse") args.reuse = true;
    else if (arg === "--version") args.version = argv[++i] ?? args.version;
    else if (arg.startsWith("--version=")) args.version = arg.slice("--version=".length);
    else if (arg === "--out") args.out = resolve(argv[++i] ?? "");
    else if (arg.startsWith("--out=")) args.out = resolve(arg.slice("--out=".length));
    else if (arg === "--payload") args.payload = resolve(argv[++i] ?? "");
    else if (arg.startsWith("--payload=")) args.payload = resolve(arg.slice("--payload=".length));
    else if (arg === "--dll") args.dll = resolve(argv[++i] ?? "");
    else if (arg.startsWith("--dll=")) args.dll = resolve(arg.slice("--dll=".length));
    else throw new Error(`неизвестная опция: ${arg}`);
  }
  if (!args.version) throw new Error("--version без значения");
  return args;
}

const USAGE = `Единый пакет NeonTranslatorDX (для менеджера и ручной установки)

  node installer-ui/scripts/build_full_archive.mts [--version V] [--out dist]
       [--payload <dir>] [--dll <эталон>] [--reuse]

  --version  версия пакета YYYY.MM.DD (по умолчанию сегодня)
  --out      каталог вывода (по умолчанию dist/)
  --payload  готовая папка payload (по умолчанию installer-ui/payload)
  --dll      эталон для гейта: sha256 DLL в архиве должен совпасть
             (по умолчанию runtime/NeonTranslatorDX.dll)
  --reuse    не пересобирать payload, взять существующий

Итог: NeonTranslatorDX-Full-v<V>.7z, LZMA2 -mx=9 solid, 7z t.
Хэш никуда рядом не пишем: он вшивается в менеджер при сборке exe и
проверяется по option_env!; публиковать .sha256 в релиз не нужно.
`;

export function fullArchiveName(version: string): string {
  return `NeonTranslatorDX-Full-v${version}.7z`;
}

export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** `Solid = +` из `7z l -slt` (для отчёта и теста). */
export function parseSolidListing(text: string): boolean {
  return /^Solid = \+/m.test(text);
}

function run(sevenZip: string, args: string[], cwd?: string): string {
  const result = spawnSync(sevenZip, args, { cwd, encoding: "utf8", windowsHide: true });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0) throw new Error(`7z ${args[0]}: ${out.trim()}`);
  return out;
}

/** info.xml FOMOD: только метаданные, без кода. */
export function fomodInfo(version: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<fomod>
  <Name>NeonTranslatorDX - Third Crisis: Neon Nights translation</Name>
  <Author>DomovikXus</Author>
  <Version MachineVersion="${version}">${version}</Version>
  <Description>Text translation for 10 languages, fonts and the loader. No executable files.</Description>
</fomod>
`;
}

/** ModuleConfig.xml FOMOD: та же раскладка, что при ручной распаковке. */
export function fomodModule(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<config xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://qconsulting.ca/fo3/ModConfig5.0.xsd">
  <moduleName>NeonTranslatorDX</moduleName>
  <requiredInstallFiles>
    <file source="dwmapi.dll"/>
    <folder source="mods/NeonTranslatorDX" destination="mods/NeonTranslatorDX"/>
  </requiredInstallFiles>
</config>
`;
}

/**
 * README для игрока — ОДИН файл на репозиторий (`README-INSTALL.md` в корне),
 * а не третья копия текста. Версия подставляется при упаковке.
 */
export function installReadme(version: string): string {
  const templatePath = join(REPO_ROOT, "README-INSTALL.md");
  const template = readFileSync(templatePath, "utf8");
  if (!template.includes("{{VERSION}}")) {
    throw new Error(`${templatePath}: нет плейсхолдера {{VERSION}}`);
  }
  return template.replaceAll("{{VERSION}}", version);
}

/** Файлы архива, которые обязаны быть на месте до упаковки. */
export function expectedEntries(langs: string[]): string[] {
  return [
    "dwmapi.dll",
    PAYLOAD_INFO,
    "README-INSTALL.md",
    "fomod/info.xml",
    "fomod/ModuleConfig.xml",
    `mods/NeonTranslatorDX/${RUNTIME_DLL}`,
    "mods/NeonTranslatorDX/active_lang.txt",
    ...langs.map((lang) => `mods/NeonTranslatorDX/patch_${lang}.dat`),
  ];
}

/** Записи архива, которые Nexus отправит в карантин (пусто — чисто). */
export function forbiddenEntries(files: string[]): string[] {
  return files.filter((file) => FORBIDDEN_EXTENSIONS.includes(extname(file).toLowerCase()));
}

/**
 * Исполняемые файлы, лежащие в каталоге релиза рядом с архивами. Легальный
 * артефакт менеджера — `NeonTranslatorDX-Manager-v<V>.exe`; всё остальное
 * (.ps1/.cmd/чужой exe/старый NSIS-установщик) — повод остановиться.
 */
export function isManagerArtifact(name: string): boolean {
  return /^NeonTranslatorDX-Manager-v\d{4}\.\d{2}\.\d{2}\.exe$/.test(name);
}

export function forbiddenDistEntries(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter(
      (name) =>
        !isManagerArtifact(name) && FORBIDDEN_EXTENSIONS.includes(extname(name).toLowerCase()),
    );
}

interface VerifyArgs {
  sevenZip: string;
  archive: string;
  version: string;
  /** Эталонная DLL (абсолютный путь). */
  dll: string;
}

/**
 * Гейт расхождений: читает содержимое ГОТОВОГО архива и сверяет
 * `payload.json` (наличие + версия) и sha256 DLL с эталоном. Бросит, если
 * архив собран не из того рантайма (инцидент 2026-12-05).
 */
export function verifyArchive({ sevenZip, archive, version, dll }: VerifyArgs): string {
  if (!existsSync(archive)) throw new Error(`нет архива: ${archive}`);
  if (!existsSync(dll)) {
    throw new Error(`нет эталонной DLL для гейта: ${dll} (соберите рантайм: npm run build)`);
  }
  const verifyDir = join(REPO_ROOT, "installer-ui", "tmp", "full-verify");
  rmSync(verifyDir, { recursive: true, force: true });
  mkdirSync(verifyDir, { recursive: true });
  try {
    run(sevenZip, [
      "x",
      archive,
      `-o${verifyDir}`,
      "-y",
      PAYLOAD_INFO,
      `${MOD_REL}/${RUNTIME_DLL}`,
    ]);
    const infoPath = join(verifyDir, PAYLOAD_INFO);
    if (!existsSync(infoPath)) throw new Error(`в архиве нет ${PAYLOAD_INFO} в корне`);
    let info: { version?: string };
    try {
      info = JSON.parse(readFileSync(infoPath, "utf8")) as { version?: string };
    } catch {
      throw new Error(`в архиве битый ${PAYLOAD_INFO}`);
    }
    if (info.version !== version) {
      throw new Error(
        `${PAYLOAD_INFO} в архиве называет версию ${info.version ?? "—"}, а имя/сборка — ${version}`,
      );
    }
    const extracted = join(verifyDir, "mods", "NeonTranslatorDX", RUNTIME_DLL);
    if (!existsSync(extracted)) throw new Error(`в архиве нет ${MOD_REL}/${RUNTIME_DLL}`);
    const archiveSha = sha256File(extracted);
    const referenceSha = sha256File(dll);
    if (archiveSha !== referenceSha) {
      throw new Error(
        `DLL в архиве не совпала с эталоном: ${archiveSha} != ${referenceSha} (${dll}) — ` +
          "архив собран из устаревшего рантайма",
      );
    }
    return archiveSha;
  } finally {
    rmSync(verifyDir, { recursive: true, force: true });
  }
}

/** Собрать `NeonTranslatorDX-Full-v<V>.7z` + `.sha256` и проверить архив. */
export function buildFullArchive(args: FullArchiveArgs): FullArchiveReport {
  const payload = args.payload;
  if (!args.reuse) {
    buildPayload(parsePayloadArgs(["--version", args.version, "--out", payload]));
  }
  if (!existsSync(join(payload, LOADER))) throw new Error(`payload не собран: ${payload}`);
  if (!existsSync(join(payload, MOD_REL))) throw new Error(`в payload нет ${MOD_REL}`);
  if (!existsSync(join(payload, PAYLOAD_INFO))) throw new Error(`в payload нет ${PAYLOAD_INFO}`);

  const sevenZip = find7z();
  if (!sevenZip) throw new Error("нужен 7-Zip (7z.exe) для сборки архива");

  const stage = join(REPO_ROOT, "installer-ui", "tmp", "full-stage");
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });

  // Раскладка ручной установки: payload как есть (лоадер, mods/, payload.json).
  cpSync(payload, stage, { recursive: true });
  // Стартовый язык — файл данных, не скрипт: без него ручная установка
  // стартовала бы на английском (рантайм по умолчанию берёт "en").
  writeFileSync(join(stage, MOD_REL, "active_lang.txt"), "ru", "utf8");
  writeFileSync(join(stage, "README-INSTALL.md"), installReadme(args.version), "utf8");
  mkdirSync(join(stage, "fomod"), { recursive: true });
  writeFileSync(join(stage, "fomod", "info.xml"), fomodInfo(args.version), "utf8");
  writeFileSync(join(stage, "fomod", "ModuleConfig.xml"), fomodModule(), "utf8");

  // Контракт раскладки и «Nexus-clean» — до упаковки, а не после.
  const langs = readdirSync(join(stage, MOD_REL))
    .filter((name) => /^patch_[a-z]{2}\.dat$/.test(name))
    .map((name) => name.slice("patch_".length, -".dat".length));
  for (const rel of expectedEntries(langs)) {
    if (!existsSync(join(stage, ...rel.split("/")))) {
      throw new Error(`в архиве нет ${rel}`);
    }
  }
  const { files, bytes, entries } = countFiles(stage);
  const forbidden = forbiddenEntries(entries);
  if (forbidden.length) {
    throw new Error(`в архиве исполняемые файлы: ${forbidden.join(", ")}`);
  }

  mkdirSync(args.out, { recursive: true });
  const archive = join(args.out, fullArchiveName(args.version));
  rmSync(archive, { force: true });
  rmSync(`${archive}.sha256`, { force: true });

  // `-ms=on` — solid: все файлы одним блоком (лучше жмёт одинаковые словари).
  run(sevenZip, ["a", "-t7z", "-mx=9", "-m0=lzma2", "-ms=on", archive, "*"], stage);
  // `7z t` — полная проверка CRC сразу после сборки.
  run(sevenZip, ["t", archive]);

  const dllSha256 = verifyArchive({
    sevenZip,
    archive,
    version: args.version,
    dll: args.dll,
  });
  const solid = parseSolidListing(run(sevenZip, ["l", "-slt", archive]));

  // Хэш никуда рядом не пишем: он вшивается в менеджер при сборке exe
  // (TCNN_PAYLOAD_SHA256) и проверяется по option_env!. Публиковать
  // .sha256 в релиз — инфо-шум для игрока (решение владельца 2026-12-06).
  const sha256 = sha256File(archive);

  rmSync(stage, { recursive: true, force: true });
  return {
    archive,
    sha256,
    version: args.version,
    files,
    bytes,
    archiveBytes: statSync(archive).size,
    solid,
    entries,
    dllSha256,
  };
}

function main(argv: string[]): number {
  let args: FullArchiveArgs;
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
    const report = buildFullArchive(args);
    const stray = forbiddenDistEntries(args.out);
    if (stray.length) {
      throw new Error(
        `в ${args.out} лежат исполняемые файлы: ${stray.join(", ")} — уберите их, ` +
          "релиз должен быть без .exe/.cmd/.ps1 (кроме exe менеджера)",
      );
    }
    console.log(`==> пакет: ${report.archive}`);
    console.log(
      `    ${report.files} файлов, ${(report.bytes / 1048576).toFixed(2)} MB -> ${(report.archiveBytes / 1048576).toFixed(2)} MB (solid: ${report.solid ? "да" : "нет"})`,
    );
    console.log(`    sha256: ${report.sha256}`);
    console.log(`    DLL в архиве: ${report.dllSha256} (совпала с эталоном)`);
    console.log(`    sha256: ${report.sha256}`);
    return 0;
  } catch (error) {
    console.error(`ОШИБКА: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (import.meta.filename === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
