/**
 * version_audit.mts — сверка версий во всех местах, которые правит релиз.
 *
 * Зачем: версия живёт в нескольких файлах и в трёх внешних местах (GitHub
 * release, руководство Steam, посты). Забыть одно — обычное дело (2026-12-03
 * забыли версию на лендинге). Скрипт показывает все источники разом и падает,
 * если внутренние версии расходятся.
 *
 * CLI:
 *   node scripts/version_audit.mts            # таблица + проверка
 *   node scripts/version_audit.mts --expect 2026.12.03   # сверить с ожидаемой
 *   node scripts/version_audit.mts --json
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

const REPO = resolve(import.meta.dirname, "..");

export interface VersionSource {
  /** Человеческое имя места. */
  where: string;
  /** Файл относительно корня (для отчёта). */
  file: string;
  /** Найденная версия или null. */
  value: string | null;
  /** Обязана совпадать с версией релиза? */
  strict: boolean;
  /** Что это и почему важно. */
  note: string;
}

const read = (rel: string): string | null => {
  const path = join(REPO, rel);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
};

const firstMatch = (text: string | null, re: RegExp): string | null => {
  if (!text) return null;
  const m = text.match(re);
  return m ? m[1] : null;
};

/** Версия пакета менеджера: 2026.12.2 (без ведущего нуля в дне). */
const managerVersion = (v: string | null): string | null => v;

export function collect(): VersionSource[] {
  const pkg = JSON.parse(read("installer-ui/package.json") ?? "{}") as { version?: string };
  const tauri = read("installer-ui/src-tauri/tauri.conf.json");
  const cargo = read("installer-ui/src-tauri/Cargo.toml");
  const siteData = read("scripts/site_data.mts");
  const readme = read("README.md");

  return [
    {
      where: "Лендинг (site.generated.ts)",
      file: "scripts/site_data.mts",
      value: firstMatch(siteData, /SITE_VERSION\s*=\s*"([^"]+)"/),
      strict: false,
      note: "версия, которую видит посетитель сайта; генерится в site.generated.ts",
    },
    {
      where: "Менеджер (подвал «v…»)",
      file: "installer-ui/package.json",
      value: managerVersion(pkg.version ?? null),
      strict: true,
      note: "APP_VERSION в UI = package.json",
    },
    {
      where: "Установщик (Tauri)",
      file: "installer-ui/src-tauri/tauri.conf.json",
      value: firstMatch(tauri, /"version"\s*:\s*"([^"]+)"/),
      strict: true,
      note: "метаданные exe/NSIS; должен совпадать с package.json",
    },
    {
      where: "Rust-крейт установщика",
      file: "installer-ui/src-tauri/Cargo.toml",
      value: firstMatch(cargo, /^version\s*=\s*"([^"]+)"/m),
      strict: true,
      note: "часто отстаёт: Cargo.toml правят отдельно",
    },
    {
      where: "README (раздел «Релиз»)",
      file: "README.md",
      value: firstMatch(readme, /releases\/tag\/v(\d{4}\.\d{2}\.\d{2})/),
      strict: false,
      note: "ссылка на релиз + имена ассетов в README",
    },
  ];
}

/** Дата релиза в формате пакета: YYYY.MM.DD. */
export function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/** Что лежит в dist/. */
export function distArtifacts(): string[] {
  const dir = join(REPO, "dist");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.(exe|7z|zip)$/i.test(f))
    .sort();
}

/** Нормализация версии: 2026.12.4 ≡ 2026.12.04 (semver без ведущих нулей). */
export function normalize(v: string | null): string | null {
  if (!v) return null;
  return v
    .split(".")
    .map((part) => (/^\d+$/.test(part) ? String(Number(part)) : part))
    .join(".");
}

/** Проверка: внутренние версии не расходятся. Возвращает список проблем. */
export function problems(sources: VersionSource[]): string[] {
  const out: string[] = [];
  const strict = sources.filter((s) => s.strict && s.value);
  const values = [...new Set(strict.map((s) => normalize(s.value) as string))];
  if (values.length > 1) {
    out.push(
      `расхождение версий менеджера: ${strict.map((s) => `${s.file}=${s.value}`).join(", ")}`,
    );
  }
  const missing = sources.filter((s) => !s.value);
  for (const s of missing) out.push(`не найдена версия: ${s.where} (${s.file})`);
  return out;
}

/** Расхождения с ожидаемой версией — включая лендинг и README.
 *  Раньше их пропускали (`strict: false`), из-за чего 2026-12-03 на сайте
 *  осталась старая версия при новых ассетах. */
export function expectProblems(sources: VersionSource[], expected: string): string[] {
  return sources
    .filter((s) => s.value && normalize(s.value) !== normalize(expected))
    .map((s) => `${s.file}: ${s.value} ≠ ${expected}`);
}

if (true) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const expectIdx = args.indexOf("--expect");
  const expected = expectIdx >= 0 ? args[expectIdx + 1] : null;

  const sources = collect();
  const issues = problems(sources);
  const artifacts = distArtifacts();

  if (json) {
    console.log(JSON.stringify({ sources, issues, artifacts }, null, 2));
  } else {
    console.log(`Сегодня: ${today()}${expected ? ` | ожидаемая версия: ${expected}` : ""}\n`);
    for (const s of sources) {
      const mark = s.strict ? "!" : " ";
      console.log(`${mark} ${s.where.padEnd(30)} ${String(s.value ?? "—").padEnd(12)} ${s.file}`);
      console.log(`    ${s.note}`);
    }
    console.log("\ndist/:");
    if (artifacts.length === 0) console.log("  (пусто — релиз ещё не собран)");
    for (const a of artifacts) console.log(`  ${a}`);
    if (expected) issues.push(...expectProblems(sources, expected));
    console.log("");
    if (issues.length === 0) console.log("Версии согласованы.");
    else {
      console.log(`ПРОБЛЕМЫ (${issues.length}):`);
      for (const i of issues) console.log(`  - ${i}`);
      process.exit(1);
    }
  }
}
