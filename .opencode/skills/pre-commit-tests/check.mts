#!/usr/bin/env node
/**
 * check.mts — страж перед коммитом: какие тесты относятся к изменённым файлам,
 * есть ли они вообще, и не упали ли.
 *
 *   node .opencode/skills/pre-commit-tests/check.mts            # staged, иначе рабочее дерево
 *   node .opencode/skills/pre-commit-tests/check.mts --all      # весь npm test
 *   node .opencode/skills/pre-commit-tests/check.mts --strict   # «нет теста» = падение
 *
 * Правила (файл → тест) держим тут же, рядом с описанием: см. SKILL.md.
 * Скрипт детерминированный: git + node --test, без сети и без модели.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const ROOT = resolve(import.meta.dirname, "../../..");
const args = new Set(process.argv.slice(2));
const STRICT = args.has("--strict");
const ALL = args.has("--all");

export type Plan = {
  file: string;
  tests: string[];
  note?: string;
  /** true — тестов нет и это ожидаемо (документация, сгенерированные файлы). */
  exempt?: boolean;
};

/** Явные пары «файл → тесты», когда тест лежит не рядом с исходником. */
export const EXTRA_MAP: Record<string, string[]> = {
  "scripts/ui_preview.mts": [".opencode/skills/build-translator/tests/lang_page.test.mts"],
};

/** Файлы, для которых тесты не нужны (доки, сгенерированное, бинарники). */
export const EXEMPT = [
  /\.md$/i,
  /^bugs\//,
  /^docs\//,
  /^tasks\//,
  /\.g\.cs$/,
  /^config\/ui-language-page\.json$/,
  /^patches\/[^/]+\/(audio|catalog|fonts)\//,
  /^dist\//,
  /^tmp\//,
  /^vendor\//,
  /\.(png|jpg|jpeg|webp|gif|svg|7z|zip|dll|exe|ttf|otf|wav|mp3|opus|dat)$/i,
];

function git(...gitArgs: string[]): string {
  return execFileSync("git", gitArgs, { cwd: ROOT, encoding: "utf8" }).trim();
}

function stagedFiles(): string[] {
  const staged = git("diff", "--cached", "--name-only", "--diff-filter=ACMR");
  if (staged) return staged.split("\n").filter(Boolean);
  return worktreeFiles();
}

function worktreeFiles(): string[] {
  const tracked = git("diff", "--name-only", "--diff-filter=ACMR", "HEAD");
  const untracked = git("ls-files", "--others", "--exclude-standard");
  return [...tracked.split("\n"), ...untracked.split("\n")].map((s) => s.trim()).filter(Boolean);
}

function listTests(dir: string): string[] {
  if (!existsSync(join(ROOT, dir))) return [];
  return readdirSync(join(ROOT, dir))
    .filter((f) => f.endsWith(".test.mts") || f.endsWith(".test.ts"))
    .map((f) => `${dir}/${f}`);
}

/** Какие тесты покрывают файл. */
export function testsFor(file: string): Plan {
  const f = file.replace(/\\/g, "/");

  if (EXEMPT.some((re) => re.test(f))) return { file: f, tests: [], exempt: true };

  const extra = EXTRA_MAP[f];
  if (extra)
    return { file: f, tests: extra.filter((p) => existsSync(join(ROOT, p))), note: "явная пара" };

  // Сам тест изменили — прогоняем его.
  if (/\.test\.(mts|ts)$/.test(f)) return { file: f, tests: [f] };

  // scripts/foo.mts → scripts/foo.test.mts
  let m = /^scripts\/(.+)\.(mts|ts)$/.exec(f);
  if (m) {
    const t = [`scripts/${m[1]}.test.mts`, `scripts/${m[1]}.test.ts`].filter((p) =>
      existsSync(join(ROOT, p)),
    );
    return {
      file: f,
      tests: t,
      note: t.length ? undefined : "в scripts/ нет теста с таким именем",
    };
  }

  // config/foo.mts → config/foo.test.mts
  m = /^config\/(.+)\.(mts|ts)$/.exec(f);
  if (m) {
    const t = [`config/${m[1]}.test.mts`, `config/${m[1]}.test.ts`].filter((p) =>
      existsSync(join(ROOT, p)),
    );
    return { file: f, tests: t, note: t.length ? undefined : "в config/ нет теста с таким именем" };
  }

  // .opencode/skills/<skill>/scripts/foo.mts → <skill>/tests/foo.test.mts
  m = /^(\.opencode\/skills\/[^/]+)\/scripts\/(.+)\.(mts|ts)$/.exec(f);
  if (m) {
    const candidates = [
      `${m[1]}/tests/${m[2]}.test.mts`,
      `${m[1]}/scripts/${m[2]}.test.mts`,
    ].filter((p) => existsSync(join(ROOT, p)));
    return {
      file: f,
      tests: candidates,
      note: candidates.length ? undefined : "в скилле нет теста с таким именем",
    };
  }

  // C#-исходники скилла: Unity не поднять, стерегут текстовые регресс-гарды.
  m = /^(\.opencode\/skills\/[^/]+)\/source\/.+\.cs$/.exec(f);
  if (m) {
    const tests = listTests(`${m[1]}/tests`);
    return {
      file: f,
      tests,
      note: tests.length
        ? "C# без Unity: прогоняю текстовые регресс-гарды скилла"
        : "C# без Unity: тестов в скилле нет — добавь регресс-гард",
    };
  }

  // Всё остальное внутри скилла — гоняем тесты скилла.
  m = /^(\.opencode\/skills\/[^/]+)\//.exec(f);
  if (m) {
    const tests = listTests(`${m[1]}/tests`);
    return { file: f, tests, note: tests.length ? "тесты скилла" : "у скилла нет тестов" };
  }

  if (/^site\//.test(f))
    return { file: f, tests: [], note: "сайт: npm run test:site (и e2e отдельно)" };
  if (/^installer-ui\//.test(f))
    return { file: f, tests: [], note: "инсталлятор: npm run test:installer" };
  if (/^patches\//.test(f))
    return { file: f, tests: [], note: "патчи: pytest в patches/ai-voice-pack" };

  if (f === "package.json" || f === "package-lock.json")
    return { file: f, tests: [], exempt: true };

  return { file: f, tests: [], note: "правила для этого пути нет" };
}

function runTest(file: string): { ok: boolean; out: string } {
  try {
    execFileSync(process.execPath, ["--test", file], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: "pipe",
      timeout: 10 * 60 * 1000,
    });
    return { ok: true, out: "" };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    return {
      ok: false,
      out: `${err.stdout ?? ""}${err.stderr ?? ""}${err.message ?? ""}`.slice(-4000),
    };
  }
}

function main(): number {
  const files = ALL ? [] : stagedFiles();
  if (ALL) {
    // Весь набор: берём из package.json script "test" ровно то, что гоняет CI.
    const pkg = JSON.parse(
      execFileSync(
        process.execPath,
        ["-e", "process.stdout.write(require('fs').readFileSync('package.json','utf8'))"],
        {
          cwd: ROOT,
          encoding: "utf8",
        },
      ),
    ) as { scripts?: Record<string, string> };
    const cmd = pkg.scripts?.test ?? "";
    console.log(`npm test → ${cmd.slice(0, 120)}…`);
    try {
      execFileSync(cmd, { cwd: ROOT, shell: true, stdio: "inherit" });
      return 0;
    } catch {
      return 1;
    }
  }

  if (files.length === 0) {
    console.log("Нет изменений — проверять нечего.");
    return 0;
  }

  const plans = files.map(testsFor);
  const uniqueTests = [...new Set(plans.flatMap((p) => p.tests))];
  const warnings = plans.filter((p) => !p.exempt && p.tests.length === 0);

  console.log(`Изменено файлов: ${files.length}`);
  for (const p of plans) {
    const mark = p.exempt ? "·" : p.tests.length ? "✓" : "⚠";
    console.log(`${mark} ${p.file}${p.note ? ` — ${p.note}` : ""}`);
  }

  let failed = 0;
  if (uniqueTests.length) {
    console.log(`\nПрогон ${uniqueTests.length} тестовых файлов:`);
    for (const t of uniqueTests) {
      const res = runTest(t);
      console.log(`${res.ok ? "ok  " : "FAIL"} ${t}`);
      if (!res.ok) {
        failed++;
        console.log(res.out);
      }
    }
  }

  console.log(
    `\nИтог: изменено ${files.length}, тестов ${uniqueTests.length}, падений ${failed}, без тестов ${warnings.length}`,
  );
  if (failed > 0) return 1;
  if (STRICT && warnings.length > 0) {
    console.log("--strict: изменения без тестов считаются ошибкой.");
    return 1;
  }
  if (warnings.length)
    console.log(
      "Подсказка: если это новая логика — добавь тест (--strict сделает это обязательным).",
    );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}
