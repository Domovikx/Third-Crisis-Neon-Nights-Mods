/**
 * package_manager.mts — портативный менеджер + пак словарей для релиза.
 *
 * 1. Собирает payload (`installer-ui/payload`, 26 файлов) — как раньше.
 * 2. Пакует `dist/payload-<V>.7z` (LZMA2 -mx=9 solid) + `.sha256`.
 * 3. Собирает exe БЕЗ установщика (`tauri build --no-bundle`), вшивая в него
 *    только имя ассета и sha256 пакета (сам payload не вшивается — exe ~5 МБ).
 * 4. Кладёт `dist/NeonTranslatorDXManager-<V>.exe`, проверяет `--status` из
 *    временной папки (без payload и без сети) и отсутствие элевации.
 *
 *   npm run manager:portable
 *   node installer-ui/scripts/package_manager.mts [--version V] [--out dist]
 *        [--payload-dir <dir>] [--reuse] [--skip-build]
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

import {
  DEFAULT_OUT as DEFAULT_PAYLOAD,
  buildPayload,
  parseArgs as parsePayloadArgs,
  todayVersion,
} from "./build_payload.mts";
import { buildPayloadArchive, sha256File } from "./build_payload_archive.mts";

export const REPO_ROOT = resolve(import.meta.dirname, "../..");
export const INSTALLER_DIR = resolve(import.meta.dirname, "..");
export const MANAGER_EXE = join(INSTALLER_DIR, "target", "release", "NeonTranslatorDXManager.exe");

export interface ManagerArgs {
  version: string;
  out: string;
  payloadDir: string;
  reuse: boolean;
  skipBuild: boolean;
  help: boolean;
}

export interface ManagerReport {
  exe: string;
  exeBytes: number;
  payloadArchive: string;
  payloadSha: string;
  payloadBytes: number;
  version: string;
}

const USAGE = `Портативный менеджер NeonTranslatorDX + пак словарей

  npm run manager:portable
  node installer-ui/scripts/package_manager.mts [--version V] [--out <dir>]
       [--payload-dir <dir>] [--reuse] [--skip-build]

  --version      версия релиза YYYY.MM.DD (по умолчанию сегодня)
  --out          каталог вывода (по умолчанию dist/)
  --payload-dir  папка payload (по умолчанию installer-ui/payload)
  --reuse        не пересобирать payload и архив, взять существующие
  --skip-build   не запускать cargo/tauri (собрать только пакет)

Итог: NeonTranslatorDXManager-<V>.exe + payload-<V>.7z + .sha256.
NSIS не собирается: exe портативный, без установки и без админ-прав.
`;

export function parseArgs(argv: string[]): ManagerArgs {
  const args: ManagerArgs = {
    version: todayVersion(),
    out: join(REPO_ROOT, "dist"),
    payloadDir: DEFAULT_PAYLOAD,
    reuse: false,
    skipBuild: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--reuse") args.reuse = true;
    else if (arg === "--skip-build") args.skipBuild = true;
    else if (arg === "--version") args.version = argv[++i] ?? "";
    else if (arg.startsWith("--version=")) args.version = arg.slice("--version=".length);
    else if (arg === "--out") args.out = resolve(argv[++i] ?? "");
    else if (arg.startsWith("--out=")) args.out = resolve(arg.slice("--out=".length));
    else if (arg === "--payload-dir") args.payloadDir = resolve(argv[++i] ?? "");
    else if (arg.startsWith("--payload-dir="))
      args.payloadDir = resolve(arg.slice("--payload-dir=".length));
    else throw new Error(`неизвестная опция: ${arg}`);
  }
  if (!args.version) throw new Error("--version без значения");
  return args;
}

/** `2026.12.05` → `2026.12.5` (semver Cargo/Tauri: без ведущих нулей). */
export function toSemver(version: string): string {
  return version
    .split(".")
    .map((part, index) => (index === 0 ? part : String(Number(part))))
    .join(".");
}

export function managerName(version: string): string {
  return `NeonTranslatorDXManager-${version}.exe`;
}

function run(command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv): string {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    windowsHide: true,
  });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")}: ${out.trim() || `код ${result.status}`}`);
  }
  return out;
}

/** В exe не должно быть манифеста с элевацией (мы всегда asInvoker). */
export function findElevationMarkers(bytes: Buffer): string[] {
  const markers = ["requireAdministrator", "highestAvailable"];
  return markers.filter((marker) => bytes.includes(Buffer.from(marker, "utf8")));
}

/** Собранный exe стартует из папки без payload: `--status` не ходит в сеть. */
function smokeStatus(exe: string): string {
  const work = join(INSTALLER_DIR, "tmp", "portable-smoke");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  try {
    const result = spawnSync(exe, ["--status", work], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 60_000,
    });
    const out = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
    if (result.status !== 2 && result.status !== 0) {
      throw new Error(`--status из пустой папки: код ${result.status}: ${out}`);
    }
    if (!/установлен:/.test(out)) {
      throw new Error(`--status не ответил: ${out || "пустой вывод"}`);
    }
    return out;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function packageManager(args: ManagerArgs): ManagerReport {
  const out = args.out;
  mkdirSync(out, { recursive: true });

  const payloadArchive = join(out, `payload-${args.version}.7z`);
  let payloadSha: string;
  let payloadBytes: number;
  if (args.reuse && existsSync(payloadArchive)) {
    payloadSha = sha256File(payloadArchive);
    payloadBytes = readFileSync(payloadArchive).byteLength;
    const sidecar = `${payloadArchive}.sha256`;
    if (!existsSync(sidecar)) {
      writeFileSync(sidecar, `${payloadSha}  payload-${args.version}.7z\n`, "utf8");
    }
    console.log(`==> пакет: переиспользую ${payloadArchive}`);
  } else {
    const payload = buildPayload(
      parsePayloadArgs(["--version", args.version, "--out", args.payloadDir]),
    );
    console.log(`==> payload: ${payload.files} файлов, ${(payload.bytes / 1048576).toFixed(2)} MB`);
    const archive = buildPayloadArchive({
      version: args.version,
      payload: args.payloadDir,
      out,
      help: false,
    });
    payloadSha = archive.sha256;
    payloadBytes = archive.archiveBytes;
    console.log(
      `==> пакет: ${archive.archive} (${(payloadBytes / 1048576).toFixed(2)} MB, solid: ${archive.solid ? "да" : "нет"})`,
    );
  }

  const exe = join(out, managerName(args.version));
  if (args.skipBuild) {
    if (existsSync(MANAGER_EXE)) {
      writeFileSync(exe, readFileSync(MANAGER_EXE));
    }
    console.log("==> сборка exe пропущена (--skip-build)");
  } else {
    const tauri = join(INSTALLER_DIR, "node_modules", "@tauri-apps", "cli", "tauri.js");
    if (!existsSync(tauri))
      throw new Error(`нет Tauri CLI: ${tauri} (npm --prefix installer-ui install)`);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      TCNN_PAYLOAD_VERSION: args.version,
      TCNN_PAYLOAD_SHA256: payloadSha,
    };
    delete env.TCNN_PAYLOAD_BASE_URL;
    console.log(`==> сборка exe (версия ${args.version}, ${toSemver(args.version)})`);
    run(process.execPath, [tauri, "build", "--no-bundle"], INSTALLER_DIR, env);
    writeFileSync(exe, readFileSync(MANAGER_EXE));
  }

  if (!existsSync(exe)) {
    throw new Error(`exe не собран: ${exe}`);
  }

  const bytes = readFileSync(exe);
  const elev = findElevationMarkers(bytes);
  if (elev.length) {
    throw new Error(`в exe найден манифест элевации: ${elev.join(", ")}`);
  }
  if (bytes.byteLength > 15 * 1024 * 1024) {
    throw new Error(
      `exe ${(bytes.byteLength / 1048576).toFixed(1)} MB — похоже, payload вшит (ожидалось ~5 MB)`,
    );
  }
  const status = smokeStatus(exe);
  console.log(`==> проверка exe: ${status}`);

  return {
    exe,
    exeBytes: bytes.byteLength,
    payloadArchive,
    payloadSha,
    payloadBytes,
    version: args.version,
  };
}

function main(argv: string[]): number {
  let args: ManagerArgs;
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
    const report = packageManager(args);
    console.log(`==> exe: ${report.exe}`);
    console.log(`    ${(report.exeBytes / 1048576).toFixed(2)} MB, элевации нет`);
    console.log(`==> пакет: ${report.payloadArchive}`);
    console.log(
      `    ${(report.payloadBytes / 1048576).toFixed(2)} MB, sha256 ${report.payloadSha}`,
    );
    console.log("    NSIS не собирался; ручной .7z — отдельной командой npm run release.");
    return 0;
  } catch (error) {
    console.error(`ОШИБКА: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (import.meta.filename === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
