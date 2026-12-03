/**
 * names_audit.mts — НЕБЛОКИРУЮЩИЙ аудит: латинские имена в переводах ru/ja/ko/zh.
 *
 * Зачем: имя в переводе — ключ к персонажу. Если в одной строке `简`, в другой
 * `Jan`, а в третьей `ジャン`, игрок видит разных людей. Механический канон
 * (`scripts/name_canon.mts`, `config/name-canon.mts`) ловит ЗАПРЕЩЁННЫЕ формы,
 * но не «латиницу вместо перевода» — этот скрипт печатает такие кандидаты.
 *
 * Правила:
 *   - языки латиницы (es/pt/de/fr/it/pl) не проверяются: там имя латиницей —
 *     норма (источник — `config/language-priority.mts`);
 *   - строка `msgctxt "speaker-name"` пропускается: её проверяет `name_canon`;
 *   - `#, skip` пропускается: строка не попадает в `.dat`;
 *   - `msgid`, где имя — часть идентификатора (`AskKlaudiaAboutNova`,
 *     `Novas Secret`), не считается «именем в речи»;
 *   - технические подписи (FSM/ассеты/отладочные действия: `Jaime Arm FSM`,
 *     `Pinup_0.2_...`, `disable Jan interactions`) по умолчанию скрыты —
 *     они не показываются игроку; `--include-technical` покажет и их.
 *
 * Скрипт НЕ правит данные и всегда завершается кодом 0 на находках —
 * это отчёт для человека перед релизом, а не гейт.
 *
 *   node .opencode/skills/extract-text/scripts/names_audit.mts
 *   node .opencode/skills/extract-text/scripts/names_audit.mts --json
 *   node .opencode/skills/extract-text/scripts/names_audit.mts --include-technical
 *   node .opencode/skills/extract-text/scripts/names_audit.mts --langs zh,ja --out tmp/names.md
 *
 * Повод: BUG-0042 (`bugs/BUG-0042-names-latin-leftovers.md`).
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

import { NAME_CANON } from "../../../../config/name-canon.mts";
import { parsePo, type PoEntry } from "./po_file.mts";

/** Языки с нелатинской письменностью: здесь латиница в имени — дефект. */
export const AUDIT_LANGS = ["ru", "ja", "ko", "zh"] as const;
export type AuditLang = (typeof AUDIT_LANGS)[number];

/**
 * Имена вне `config/name-canon.mts`: канон заводится под `speaker-name`/варианты,
 * а этим персонажам отдельной строки имени в игре нет (или её ещё не свели).
 * Список — из BUG-0042; расширять вместе с корпусом, а не «на всякий случай».
 */
export const EXTRA_NAMES = ["Nova", "Cypher", "Jan", "Alda", "Dala", "Felicia"] as const;

/** Все имена, которые аудит ищет в переводе (канон + список BUG-0042). */
export const AUDIT_NAMES: readonly string[] = [
  ...new Set([...Object.keys(NAME_CANON.canon), ...Object.keys(NAME_CANON.extra), ...EXTRA_NAMES]),
];

/** Регэксп имени по границам латиницы: `Lio` не ловит `Lion`, `Nova` — `Novas`. */
export function nameRx(name: string): RegExp {
  return new RegExp(`(?<![A-Za-z'])${name}(?![A-Za-z'])`, "u");
}

/**
 * Почему `msgid` — техническая подпись (или null, если это речь/UI).
 *
 * Список узкий и явный: сюда попадают только классы, которые игра не рисует
 * как текст (FSM-состояния, имена ассетов, отладочные действия). Обычная
 * строка с персонажем (`Walk in on Klaudia Scolding`) сюда НЕ попадает.
 */
export function technicalReason(msgid: string): string | null {
  if (/^Pinup[_ ]\d/i.test(msgid)) return "ассет пин-апа";
  if (/(?:^|[\s_-])(?:FSM|Inspection|Preset|Thighs|Bark)(?:$|[\s_\d-])/i.test(msgid))
    return "FSM/ассет";
  if (/\b(?:Arm|Leg|Crotch|Head) (?:Dialogue|FSM|Inspection)\b/i.test(msgid))
    return "часть тела/FSM";
  if (/^(?:disable|enable|deactivate|activate|also|toggle|set|add|remove)\b/i.test(msgid))
    return "отладочное действие";
  // Идентификаторы задач PlayMaker (`Novas Secret.EatNovaOut`) сюда НЕ входят:
  // их msgstr — заголовок задания, который игрок видит (BUG-0042).
  return null;
}

/** Каноническая форма имени для языка (если канон её знает). */
export function canonForm(name: string, lang: AuditLang): string | null {
  const forms =
    (NAME_CANON.canon as Record<string, Record<string, string>>)[name] ??
    (NAME_CANON.extra as Record<string, Record<string, string>>)[name];
  return forms?.[lang] ?? null;
}

export interface NameHit {
  lang: AuditLang;
  msgctxt: string;
  src: string;
  msgid: string;
  msgstr: string;
  /** Латинские имена, оставшиеся в переводе. */
  names: string[];
  /** Канон по каждому имени (null — канона нет). */
  canon: Record<string, string | null>;
  /** Причина «техническая подпись» (null — речь/UI). */
  technical: string | null;
}

export interface NamesAudit {
  langs: AuditLang[];
  checked: number;
  skippedTechnical: number;
  hits: NameHit[];
}

const srcOf = (e: PoEntry): string => e.comments.find((c) => c.startsWith("src: "))?.slice(5) ?? "";

/** Собрать кандидатов по одному PO-файлу. */
export function auditEntries(
  entries: PoEntry[],
  lang: AuditLang,
): { checked: number; hits: NameHit[] } {
  const hits: NameHit[] = [];
  let checked = 0;
  for (const e of entries) {
    if (!e.msgstr || e.flags.includes("skip")) continue;
    if (e.msgctxt === "speaker-name") continue;
    checked += 1;
    const names = AUDIT_NAMES.filter((n) => nameRx(n).test(e.msgstr));
    if (!names.length) continue;
    const canon: Record<string, string | null> = {};
    for (const n of names) canon[n] = canonForm(n, lang);
    hits.push({
      lang,
      msgctxt: e.msgctxt,
      src: srcOf(e),
      msgid: e.msgid,
      msgstr: e.msgstr,
      names,
      canon,
      technical: technicalReason(e.msgid),
    });
  }
  return { checked, hits };
}

/** Прогон по всем языкам аудита (файлы `po/<lang>.po`). */
export function auditPoDir(poDir: string, langs: readonly AuditLang[] = AUDIT_LANGS): NamesAudit {
  const hits: NameHit[] = [];
  let checked = 0;
  for (const lang of langs) {
    const parsed = auditEntries(parsePo(readFileSync(resolve(poDir, `${lang}.po`), "utf8")), lang);
    checked += parsed.checked;
    hits.push(...parsed.hits);
  }
  return {
    langs: [...langs],
    checked,
    skippedTechnical: hits.filter((h) => h.technical).length,
    hits,
  };
}

/** Текстовый отчёт (детерминированный: язык → порядок файла). */
export function renderAudit(report: NamesAudit, includeTechnical = false): string {
  const visible = report.hits.filter((h) => includeTechnical || !h.technical);
  const hidden = report.hits.length - visible.length;
  const lines = [
    "# Аудит имён: латиница в переводах",
    "",
    `Языки: ${report.langs.join(", ")}; проверено записей: ${report.checked}.`,
    `Кандидатов: ${visible.length}` +
      (hidden ? ` (ещё технических подписей скрыто: ${hidden}, см. --include-technical).` : "."),
    "",
  ];
  if (!visible.length) {
    lines.push("Латинских имён в речи/UI не найдено.");
    return lines.join("\n");
  }
  for (const lang of report.langs) {
    const list = visible.filter((h) => h.lang === lang);
    if (!list.length) continue;
    lines.push(`## ${lang} — ${list.length}`, "");
    for (const h of list) {
      const canon = h.names
        .map((n) => (h.canon[n] ? `${n} → ${h.canon[n]}` : `${n} (канона нет)`))
        .join(", ");
      const where = h.technical ? ` · техническое: ${h.technical}` : "";
      lines.push(`- [${h.msgctxt}${h.src ? `, src: ${h.src}` : ""}] ${JSON.stringify(h.msgid)}`);
      lines.push(`  → ${h.msgstr}`);
      lines.push(`  имя: ${canon}${where}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

const USAGE = `Usage: node names_audit.mts [--po-dir <dir>] [--langs ru,ja,ko,zh]
       [--include-technical] [--json] [--out <path>]

  --po-dir <dir>        каталог с po (по умолчанию po)
  --langs <csv>         языки с нелатинской письменностью (по умолчанию ru,ja,ko,zh)
  --include-technical   показать и технические подписи (FSM/ассеты)
  --json                вывести NamesAudit как JSON
  --out <path>          записать отчёт в файл (атомарно; по умолчанию stdout)`;

interface Cli {
  poDir: string;
  langs: AuditLang[];
  includeTechnical: boolean;
  json: boolean;
  out: string | null;
}

function parseArgs(argv: string[]): Cli {
  const cli: Cli = {
    poDir: "po",
    langs: [...AUDIT_LANGS],
    includeTechnical: false,
    json: false,
    out: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") cli.json = true;
    else if (arg === "--include-technical") cli.includeTechnical = true;
    else if (arg === "--po-dir" || arg === "--langs" || arg === "--out") {
      const value = argv[++i];
      if (value === undefined) throw new Error(`нет значения для ${arg}`);
      if (arg === "--po-dir") cli.poDir = resolve(value);
      else if (arg === "--out") cli.out = resolve(value);
      else cli.langs = parseLangs(value);
    } else if (arg.startsWith("--po-dir=")) cli.poDir = resolve(arg.slice(9));
    else if (arg.startsWith("--langs=")) cli.langs = parseLangs(arg.slice(8));
    else if (arg.startsWith("--out=")) cli.out = resolve(arg.slice(6));
    else throw new Error(`неизвестный аргумент: ${arg}`);
  }
  return cli;
}

/** `zh,ja` → проверенные коды; чужой язык — ошибка, а не молчание. */
function parseLangs(csv: string): AuditLang[] {
  const out: AuditLang[] = [];
  for (const raw of csv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (!(AUDIT_LANGS as readonly string[]).includes(raw))
      throw new Error(`язык «${raw}» не проверяется аудитом имён (${AUDIT_LANGS.join(", ")})`);
    out.push(raw as AuditLang);
  }
  if (!out.length) throw new Error("--langs пуст");
  return out;
}

function main(argv: string[]): number {
  let cli: Cli;
  try {
    cli = parseArgs(argv);
  } catch (err) {
    console.error(`ERROR: ${(err as Error).message}\n\n${USAGE}`);
    return 2;
  }
  const report = auditPoDir(cli.poDir, cli.langs);
  if (cli.json) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  const text = renderAudit(report, cli.includeTechnical);
  if (cli.out) {
    const part = `${cli.out}.part`;
    writeFileSync(part, `${text}\n`, "utf8");
    renameSync(part, cli.out);
    console.log(`отчёт: ${cli.out}`);
  } else {
    console.log(text);
  }
  return 0;
}

if (import.meta.filename === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
