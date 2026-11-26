/**
 * emotion_audit.mts — аудит оверлея тона (`config/emotions.json` или черновик).
 *
 * Проверяет ДАННЫЕ до того, как они попадут в POT (инвариант 16 в
 * `pot_invariants.mts` проверяет уже сам POT):
 *
 *   1. формат инструкции — английский, 2–6 слов, с заглавной, без кавычек и
 *      точки, не `none`, без кириллицы/CJK;
 *   2. покрытие — ключи = набор озвучки из POT (речь персонажей с оригинальным
 *      голосом + нарратив, без `#, skip`, стонов M0/M1 и UI-выборов);
 *   3. однородность — сколько тонов уникальны, топ-10 и доля повторов
 *      (сигнал шаблонного ответа модели).
 *
 * Порогов «в коде» нет (KISS): приёмка — числа в отчёте + решение владельца.
 *
 *   node scripts/emotion_audit.mts                      # config/emotions.json,
 *                                                       #   иначе черновик tmp
 *   node scripts/emotion_audit.mts tmp/emotions_tagged.json
 *   node scripts/emotion_audit.mts --pot po/template.pot --dump tmp/dump
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

import {
  choiceMsgids,
  DEFAULT_EMO,
  voicedEntries,
} from "../.opencode/skills/extract-text/scripts/emotion_tag.mts";

export const ROOT = resolve(import.meta.dirname, "..");

export interface Violation {
  msgid: string;
  rule: string;
  value: string;
}

/** Форматные нарушения тона (одна реализация правил на весь репозиторий). */
export function violationsOf(emotions: Record<string, string>): Violation[] {
  const out: Violation[] = [];
  for (const [msgid, raw] of Object.entries(emotions)) {
    const value = raw ?? "";
    const add = (rule: string): void => {
      out.push({ msgid, rule, value });
    };
    const text = value.trim();
    if (!text) add("empty");
    else if (/^none$/i.test(text)) add("none");
    else {
      if (/[\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF]/.test(text)) add("script");
      if (/["'«»]/.test(text)) add("quotes");
      if (text.endsWith(".")) add("period");
      const words = text.split(/\s+/).filter(Boolean).length;
      if (words < 2) add("too-short");
      if (words > 6) add("too-long");
      if (text !== text.charAt(0).toUpperCase() + text.slice(1)) add("capital");
      if (value === DEFAULT_EMO) add("fallback");
    }
  }
  return out;
}

interface CliOptions {
  path: string;
  pot: string;
  dump: string;
}

function parseCli(argv: string[]): CliOptions {
  const flag = (name: string): string | undefined => {
    const at = argv.findIndex((a) => a === name || a.startsWith(`${name}=`));
    if (at < 0) return undefined;
    const arg = argv[at];
    return arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : argv[at + 1];
  };
  const positional = argv.find((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
  const fallback = existsSync(join(ROOT, "config", "emotions.json"))
    ? join(ROOT, "config", "emotions.json")
    : join(ROOT, "tmp", "emotions_tagged.json");
  return {
    path: positional ?? fallback,
    pot: flag("--pot") ?? join(ROOT, "po", "template.pot"),
    dump: flag("--dump") ?? join(ROOT, "tmp", "dump"),
  };
}

export function readEmotions(path: string): Record<string, string> {
  const doc = JSON.parse(readFileSync(path, "utf8")) as { emotions?: Record<string, string> };
  if (!doc.emotions) throw new Error(`${path}: нет поля "emotions"`);
  return doc.emotions;
}

function run(opts: CliOptions): number {
  const emotions = readEmotions(opts.path);
  const keys = Object.keys(emotions);
  console.log(`оверлей: ${opts.path}`);
  console.log(`тонов: ${keys.length}`);

  const violations = violationsOf(emotions);
  if (violations.length) {
    console.log(`\nнарушения формата: ${violations.length}`);
    for (const v of violations.slice(0, 20)) {
      console.log(`  [${v.rule}] ${JSON.stringify(v.msgid).slice(0, 70)} -> ${v.value}`);
    }
    if (violations.length > 20) console.log(`  … ещё ${violations.length - 20}`);
  } else {
    console.log("нарушения формата: 0");
  }

  const potText = readFileSync(opts.pot, "utf8");
  const choices = choiceMsgids(opts.dump);
  const want = voicedEntries(potText)
    .filter((c) => !choices.has(c.msgid))
    .map((c) => c.msgid);
  const wantSet = new Set(want);
  const missing = want.filter((msgid) => !(msgid in emotions));
  const extra = keys.filter((msgid) => !wantSet.has(msgid));
  console.log(
    `\nпокрытие: ${keys.length - extra.length}/${wantSet.size}` +
      ` | нет тона: ${missing.length} | ключей вне набора: ${extra.length}`,
  );
  for (const msgid of missing.slice(0, 10))
    console.log(`  нет: ${JSON.stringify(msgid).slice(0, 80)}`);
  for (const msgid of extra.slice(0, 10))
    console.log(`  вне: ${JSON.stringify(msgid).slice(0, 80)}`);

  const counts = new Map<string, number>();
  for (const value of Object.values(emotions)) counts.set(value, (counts.get(value) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const once = top.filter(([, n]) => n === 1).length;
  console.log(
    `\nоднородность: уникальных ${top.length} (${((top.length / keys.length) * 100).toFixed(1)} %), ` +
      `один раз ${once} (${((once / top.length) * 100).toFixed(1)} % словаря)`,
  );
  console.log(
    `топ-10: ${top
      .slice(0, 10)
      .map(([v, n]) => `${n}× ${v}`)
      .join("; ")}`,
  );

  const failed = violations.length + missing.length + extra.length;
  console.log(`\nитог: ${failed ? `ЕСТЬ ПРОБЛЕМЫ (${failed})` : "чисто"}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exit(run(parseCli(process.argv.slice(2))));
  } catch (error) {
    console.error(`EMOTION_AUDIT ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
