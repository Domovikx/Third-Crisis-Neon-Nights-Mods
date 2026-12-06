/**
 * package_manager.mts — портативный менеджер + единый пакет для релиза.
 *
 * 1. Собирает payload (`installer-ui/payload`, 26 файлов).
 * 2. Пакует `dist/NeonTranslatorDX-Full-v<V>.7z` (LZMA2 -mx=9 solid) + `.sha256`
 *    через `build_full_archive.mts` — тот же архив ставится и руками.
 *    Гейт: sha256 DLL внутри архива == `runtime/NeonTranslatorDX.dll`,
 *    `payload.json` в корне и называет ту же версию.
 * 3. Собирает exe БЕЗ установщика (`tauri build --no-bundle`), вшивая в него
 *    только имя ассета и sha256 пакета (сам payload не вшивается — exe ~6 МБ).
 * 4. Кладёт `dist/NeonTranslatorDX-Manager-v<V>.exe`, проверяет `--status` из
 *    временной папки (без payload и без сети) и отсутствие элевации.
 *
 *   npm run package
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
  find7z,
  parseArgs as parsePayloadArgs,
  todayVersion,
} from "./build_payload.mts";
import {
  DEFAULT_REFERENCE_DLL,
  buildFullArchive,
  fullArchiveName,
  sha256File,
  verifyArchive,
} from "./build_full_archive.mts";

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
  fullArchive: string;
  fullSha: string;
  fullBytes: number;
  version: string;
}

const USAGE = `Портативный менеджер NeonTranslatorDX + единый пакет

  npm run package
  node installer-ui/scripts/package_manager.mts [--version V] [--out <dir>]
       [--payload-dir <dir>] [--reuse] [--skip-build]

  --version      версия релиза YYYY.MM.DD (по умолчанию сегодня)
  --out          каталог вывода (по умолчанию dist/)
  --payload-dir  папка payload (по умолчанию installer-ui/payload)
  --reuse        не пересобирать payload и архив, взять существующие
  --skip-build   не запускать cargo/tauri (собрать только пакет)

Итог: NeonTranslatorDX-Manager-v<V>.exe + NeonTranslatorDX-Full-v<V>.7z + .sha256.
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

/** Публичное имя exe в релизе: `NeonTranslatorDX-Manager-v<V>.exe`. */
export function managerName(version: string): string {
  return `NeonTranslatorDX-Manager-v${version}.exe`;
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

  const fullArchive = join(out, fullArchiveName(args.version));
  let fullSha: string;
  let fullBytes: number;
  if (args.reuse && existsSync(fullArchive)) {
    // Переиспользование не отменяет гейт: архив обязан быть собран из того же
    // рантайма и называть ту же версию (иначе «Обновить» врёт).
    const sevenZip = find7z();
    if (!sevenZip) throw new Error("нужен 7-Zip (7z.exe) для проверки архива");
    verifyArchive({
      sevenZip,
      archive: fullArchive,
      version: args.version,
      dll: DEFAULT_REFERENCE_DLL,
    });
    fullSha = sha256File(fullArchive);
    fullBytes = readFileSync(fullArchive).byteLength;
    const sidecar = `${fullArchive}.sha256`;
    if (!existsSync(sidecar) || !readFileSync(sidecar, "utf8").startsWith(fullSha)) {
      writeFileSync(sidecar, `${fullSha}  ${fullArchiveName(args.version)}\n`, "utf8");
    }
    console.log(`==> пакет: переиспользую ${fullArchive}`);
  } else {
    const payload = buildPayload(
      parsePayloadArgs(["--version", args.version, "--out", args.payloadDir]),
    );
    console.log(`==> payload: ${payload.files} файлов, ${(payload.bytes / 1048576).toFixed(2)} MB`);
    const archive = buildFullArchive({
      version: args.version,
      payload: args.payloadDir,
      dll: DEFAULT_REFERENCE_DLL,
      out,
      reuse: true,
      help: false,
    });
    fullSha = archive.sha256;
    fullBytes = archive.archiveBytes;
    console.log(
      `==> пакет: ${archive.archive} (${(fullBytes / 1048576).toFixed(2)} MB, solid: ${archive.solid ? "да" : "нет"})`,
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
      TCNN_PAYLOAD_SHA256: fullSha,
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
    fullArchive,
    fullSha,
    fullBytes,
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
    console.log(`==> пакет: ${report.fullArchive}`);
    console.log(`    ${(report.fullBytes / 1048576).toFixed(2)} MB, sha256 ${report.fullSha}`);
    console.log("    NSIS не собирался; этот же .7z ставится руками.");
    return 0;
  } catch (error) {
    console.error(`ОШИБКА: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (import.meta.filename === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
