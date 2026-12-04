/**
 * Поведенческие тесты сопоставления рантайм-шаблонов (`NeonTemplateCore.cs`).
 *
 * Причина: игра отдаёт TMP-текст с rich-text разметкой (`<b>[Nova]</b> has been
 * unlocked…`), а UI-пути плагина срезают теги перед поиском перевода — шаблон
 * с тегами не совпадал с ключом без них (BUG-0032). Здесь проверяется тот же
 * код, который уходит в DLL: файл без Unity-зависимостей компилируется
 * настоящим `csc.exe` вместе с харнессом.
 *
 * Кейсы генерируются из `UI_LANGUAGE_PAGE.runtimeTemplates`, поэтому правило
 * общее для ВСЕХ шаблонов, а не подобрано под одну строку.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

import { UI_LANGUAGE_PAGE as P } from "../../../../config/ui-language-page.mts";
import { TMP_TAGS } from "../../pipeline-common/scripts/text_filters.mts";
import { cscCandidates, chooseCsc } from "../scripts/build.mts";

const REPO = resolve(import.meta.dirname, "../../../..");
const CORE = resolve(import.meta.dirname, "..", "source", "NeonTemplateCore.cs");

const TEMPLATES = P.runtimeTemplates as readonly Record<string, string>[];
const PLACEHOLDER = ["Nova", "Zoey"];

/** C#-литерал: JSON-строка совместима с csc для наших ASCII/UTF-8 строк. */
function cs(text: string): string {
  return JSON.stringify(text);
}

function stripTags(text: string): string {
  return text.replace(/<[^>]+>/g, "");
}

function fill(text: string, values: string[]): string {
  return text.replace(/\{(\d)\}/g, (_, n) => values[Number(n)]);
}

function countPlaceholders(text: string): number {
  return [...text.matchAll(/\{(\d)\}/g)].length;
}

const PINUP_PATTERN =
  "<b>[{0}]</b> has been unlocked in your Gallery! Do you want to view the pinup?";
const PINUP_NAME = "Bunny Bouncer - Nova";
const PINUP_NAME_LOCAL = "ЛОКАЛЬНОЕ ИМЯ";
const CODES = P.languages.map((l) => l.code);

/** Уведомления отряда (BUG-0041): игра склеивает `<color=…>{имя}</color>` + литерал. */
const PARTY_LEFT = "{0} has left your party!";
const PARTY_JOINED = "{0} has joined your party!";
const PARTY_NAME = "Sarah";
const PARTY_NAME_LOCAL = "Сара";

function templateRow(en: string): Record<string, string> {
  const row = TEMPLATES.find((t) => t.en === en);
  assert.ok(row, `в runtimeTemplates нет шаблона: ${en}`);
  return row;
}

/**
 * Реальная пара «ключ словаря ↔ rich_text» из `po/ru.po` (BUG-0043).
 * Берём её из файла, а не хардкодим: если ключ в po изменится, регресс
 * обязан упасть, а не тихо проверять устаревшую строку.
 */
function pinEntry(): { msgid: string; rich: string } {
  const po = readFileSync(resolve(REPO, "po", "ru.po"), "utf8");
  const block = po
    .split(/\r?\n\r?\n/)
    .find((b) => b.includes("Neon-Trust Reserve account is now open"));
  assert.ok(block, "в po/ru.po нет записи Neon-Trust PIN");
  const rich = /^#\. rich_text: (.*)$/m.exec(block)?.[1];
  const msgid = /^msgid "(.*)"$/m.exec(block)?.[1];
  assert.ok(rich && msgid, "у записи Neon-Trust нет rich_text/msgid");
  return { msgid, rich };
}

function harness(): string {
  const cases: string[] = [];
  const pin = pinEntry();
  for (const [i, row] of TEMPLATES.entries()) {
    const n = countPlaceholders(row.en);
    const values = PLACEHOLDER.slice(0, n);
    const tagged = fill(row.en, values);
    const plain = fill(stripTags(row.en), values);
    const plainPattern = stripTags(row.en);
    const capture = values.map((v) => JSON.stringify(v)).join(", ");

    cases.push(`
        // шаблон ${i}: ${cs(row.en)}
        Check(Match(${cs(row.en)}, ${cs(plain)}, out caps) && Caps(caps, ${capture}),
            "шаблон ${i}: теги в шаблоне, ключ без тегов");
        Check(Match(${cs(plainPattern)}, ${cs(tagged)}, out caps) && Caps(caps, ${capture}),
            "шаблон ${i}: шаблон без тегов, ключ с тегами");
        Check(Match(${cs(row.en)}, ${cs(tagged)}, out caps) && Caps(caps, ${capture}),
            "шаблон ${i}: точное совпадение с тегами");`);
  }

  // Декорации (BUG-0037): счётчик/метка приклеены к переводимому ядру.
  const decoCases = [
    ["Tidy your apartment up (0 / 5)", "Tidy your apartment up", "", " (0 / 5)"],
    ["Tidy your apartment up (3/3)", "Tidy your apartment up", "", " (3/3)"],
    ["Tidy your apartment up (75%)", "Tidy your apartment up", "", " (75%)"],
    ["[Perversion 0/200] Accept", "Accept", "[Perversion 0/200] ", ""],
    ["Foo x3", "Foo", "", " x3"],
    ["Glowing Hole Robbery (1998)", "Glowing Hole Robbery", "", " (1998)"],
  ];
  const decoChecks = decoCases
    .map(
      ([src, core, prefix, suffix]) => `
        Check(Split(${cs(src)}, ${cs(core)}, ${cs(prefix)}, ${cs(suffix)}),
            "декорация: " + ${cs(src)});`,
    )
    .join("");
  const decoNegatives = ["Just a normal sentence", "Some (text) here"]
    .map(
      (src) => `
        Check(NotDecorated(${cs(src)}), "не декорация: " + ${cs(src)});`,
    )
    .join("");

  // Подстановка имени — в ПЕРЕВОД шаблона, по всем 10 языкам.
  const fillCases: string[] = [];
  for (const code of CODES.filter((c) => c !== "en")) {
    const row = TEMPLATES[0];
    const expected = fill(row[code], [PINUP_NAME_LOCAL]);
    fillCases.push(`
        Check(Filled(${cs(row[code])}, ${cs(PINUP_NAME)}, ${cs(PINUP_NAME_LOCAL)}) == ${cs(expected)},
            "подстановка в перевод: ${code}");`);
  }

  // Уведомления отряда: имя подставляется в перевод каждого языка (BUG-0041).
  const partyFill: string[] = [];
  for (const pattern of [PARTY_LEFT, PARTY_JOINED]) {
    const row = templateRow(pattern);
    // Игра отдаёт ключ с цветовым тегом персонажа — проверяем именно такой.
    const key = `<color=#ff2e88>${PARTY_NAME}</color>${pattern.slice("{0}".length)}`;
    for (const code of CODES.filter((c) => c !== "en")) {
      const expected = fill(row[code], [PARTY_NAME_LOCAL]);
      partyFill.push(`
        Check(FilledTpl(${cs(pattern)}, ${cs(key)}, ${cs(row[code])}, ${cs(PARTY_NAME)}, ${cs(PARTY_NAME_LOCAL)}) == ${cs(expected)},
            "отряд: подстановка имени (${code})");`);
    }
  }

  return `using System;
using NeonTranslatorDX;

public static class NeonTemplateHarness
{
    private static int _fails;

    private static void Check(bool ok, string what)
    {
        if (ok) return;
        _fails++;
        Console.WriteLine("FAIL: " + what);
    }

    private static bool Match(string pattern, string key, out string[] caps)
    {
        return NeonTemplateCore.Match(pattern, key, out caps);
    }

    private static string Strip(string s)
    {
        return NeonTemplateCore.StripRichTags(s);
    }

    private static bool NotDecorated(string src)
    {
        string c, p, s;
        return !NeonTemplateCore.TrySplitDecoration(src, out c, out p, out s);
    }

    private static bool Split(string src, string core, string prefix, string suffix)
    {
        string c, p, s;
        if (!NeonTemplateCore.TrySplitDecoration(src, out c, out p, out s)) return false;
        return c == core && p == prefix && s == suffix;
    }

    private static bool Caps(string[] caps, params string[] expected)
    {
        if (caps == null || caps.Length != expected.Length) return false;
        for (int i = 0; i < expected.Length; i++)
            if (caps[i] != expected[i]) return false;
        return true;
    }

    /// Ключ С rich-тегами -> захват имени -> подстановка в шаблон перевода.
    private static string Filled(string translatedTemplate, string name, string translatedName)
    {
        string[] caps;
        string key = "<b>[" + name + "]</b> has been unlocked in your Gallery! Do you want to view the pinup?";
        if (!Match(${cs(PINUP_PATTERN)}, key, out caps)) return "<no match>";
        return NeonTemplateCore.Fill(translatedTemplate, caps, s => s == name ? translatedName : s);
    }

    /// То же для произвольного шаблона: ключ уже с rich-тегами (отряд, BUG-0041).
    private static string FilledTpl(string pattern, string key, string translatedTemplate,
        string name, string translatedName)
    {
        string[] caps;
        if (!Match(pattern, key, out caps)) return "<no match>";
        return NeonTemplateCore.Fill(translatedTemplate, caps, s => s == name ? translatedName : s);
    }

    public static int Main()
    {
        string[] caps;
${cases.join("\n")}

        // <color=…> в шаблоне, теги в ключе: захваты — ровно имена, без разметки.
        Check(Match(
            "<color=green>Unlocked</color> <b><color=yellow>{0}</color></b> for <b>{1}</color></b> in the Character Gallery!",
            "Unlocked Keychain for Zoey in the Character Gallery!", out caps)
            && Caps(caps, "Keychain", "Zoey"),
            "color-шаблон: захваты не съедают rich-теги");
        Check(Match(
            "<color=green>Unlocked</color> <b><color=yellow>{0}</color></b> for <b>{1}</color></b> in the Character Gallery!",
            "<color=green>Unlocked</color> <b><color=yellow>Keychain</color></b> for <b>Zoey</color></b> in the Character Gallery!",
            out caps) && Caps(caps, "Keychain", "Zoey"),
            "color-шаблон: теги в ключе не ломают захват");

        // Имя подставляется в шаблон ПЕРЕВОДА (все 10 языков).
${fillCases.join("\n")}

        // BUG-0041: уведомления отряда. Цельной строки нет ни в #US, ни в POT:
        // игра собирает <color=#RRGGBB>{имя}</color> + литерал про отряд.
        Check(Match(${cs(PARTY_LEFT)}, "Sarah has left your party!", out caps)
            && Caps(caps, "Sarah"),
            "отряд: выход без тегов");
        Check(Match(${cs(PARTY_LEFT)}, "<color=#ff2e88>Sarah</color> has left your party!", out caps)
            && Caps(caps, "Sarah"),
            "отряд: выход с rich-тегами");
        Check(Match(${cs(PARTY_JOINED)}, "<color=#fff>Sarah</color> has joined your party!", out caps)
            && Caps(caps, "Sarah"),
            "отряд: вход с rich-тегами");
        Check(Match(${cs(PARTY_JOINED)}, "<color=#22e1ff>Bunny Bouncer - Nova</color> has joined your party!", out caps)
            && Caps(caps, "Bunny Bouncer - Nova"),
            "отряд: имя из нескольких слов");
        Check(!Match(${cs(PARTY_LEFT)}, "Sarah has joined your party!", out caps),
            "отряд: «вход» не ловит шаблон «выхода»");
        Check(!Match(${cs(PARTY_LEFT)}, "Sarah has left your house!", out caps),
            "отряд: посторонняя фраза не матчится");

        // Подстановка имени в переводы отряда (все 10 языков, оба шаблона).
${partyFill.join("\n")}

        // Не наш случай: литерал не тот — совпадения нет.
        Check(!Match("<b>[{0}]</b> has been unlocked in your Gallery! Do you want to view the pinup?",
            "[Nova] has been unlocked somewhere else", out caps),
            "чужой литерал не матчится");

        // Пустой захват не считается совпадением (и в точном, и в нормализованном проходе).
        Check(!Match("<b>[{0}]</b> has been unlocked in your Gallery! Do you want to view the pinup?",
            "[]</b> has been unlocked in your Gallery! Do you want to view the pinup?", out caps),
            "пустой захват отклонён");
        Check(!Match("<b>[{0}]</b> has been unlocked in your Gallery! Do you want to view the pinup?",
            "[] has been unlocked in your Gallery! Do you want to view the pinup?", out caps),
            "пустой захват отклонён без тегов");

        // Захват не съедает разметку шаблона: имя — ровно имя, без тегов.
        Check(Match("<b>[{0}]</b> has been unlocked in your Gallery! Do you want to view the pinup?",
            "[Bunny Bouncer - Nova] has been unlocked in your Gallery! Do you want to view the pinup?",
            out caps) && Caps(caps, "Bunny Bouncer - Nova"),
            "захват без rich-тегов (строка из попапа пикапа)");

        // BUG-0038: попап коллекции котиков. Игра собирает текст из литералов
        // #US ('<b>You've found a ' + имя + '!</b>' + перевод строки, 'Level' +
        // '{0}: {1} remaining.' + перевод строки, 'Overall: {0} remaining.',
        // 'Collect {0} more for reward!'), а плагин получает строку без
        // rich-тегов и разбирает её построчно. Литералы зафиксированы здесь,
        // чтобы переименование шаблона не «тихо» вернуло английский в игре.
        Check(Match("<b>You've found a {0}!</b>", "You've found a Kitty!", out caps)
            && Caps(caps, "Kitty"),
            "котики: заголовок (ключ без <b>)");
        Check(Match("Level: {0} remaining.", "Level: 1 remaining.", out caps)
            && Caps(caps, "1"),
            "котики: строка уровня");
        Check(Match("Overall: {0} remaining.", "Overall: 9 remaining.", out caps)
            && Caps(caps, "9"),
            "котики: строка Overall");
        Check(Match("Collect {0} more for reward!", "Collect 5 more for reward!", out caps)
            && Caps(caps, "5"),
            "котики: строка награды");
        Check(!Match("Level: {0} remaining.", "Overall: 9 remaining.", out caps),
            "котики: Overall не ловит шаблон уровня");

        // BUG-0043: Neon-Trust PIN. Игра собирает строку шаблоном "… <{0}>",
        // где {0} — цветной код, поэтому в TMP приходит
        // "… <<color=yellow>7192</color>>", а словарь (и POT) хранит ключ
        // "… <7192>". Чистка тегов обязана снять ТОЛЬКО известные TMP-теги:
        // жадный "<[^>]+>" съедал литеральный "<" и оставлял "7192>".
        Check(Strip(${cs(pin.rich)}) == ${cs(pin.msgid)},
            "Neon-Trust: rich <<color=…>7192</color>> даёт ключ словаря");
        Check(Strip(${cs("<i>" + pin.msgid + "</i>")}) == ${cs(pin.msgid)},
            "Neon-Trust: plain-вариант в <i> даёт ключ словаря");
        Check(Strip("<<color=yellow>7192</color>>") == "<7192>",
            "двойные скобки вокруг цветного кода не теряют литеральный <");
        Check(Strip("<color=yellow>5297</color>") == "5297",
            "обычный color-тег по-прежнему снимается");
        Check(Strip("Kch... <i>really</i>") == "Kch... really",
            "известные теги снимаются, текст остаётся");
        Check(Strip("< Like this, author text >") == "< Like this, author text >",
            "авторские угловые скобки не считаются тегом");

        Console.WriteLine(_fails == 0 ? "OK" : "FAILED " + _fails);
${decoChecks}
${decoNegatives}

        return _fails == 0 ? 0 : 1;
    }
}
`;
}

test("NeonTemplateCore: шаблоны с rich-text тегами матчатся в обе стороны (compiled C#)", (t) => {
  const csc = chooseCsc(cscCandidates());
  if (!csc || !existsSync(CORE)) {
    t.skip("csc.exe недоступен (CI без Windows/.NET Framework)");
    return;
  }
  const dir = mkdtempSync(join(REPO, "tmp", "template-match-"));
  try {
    const source = join(dir, "Harness.cs");
    const exe = join(dir, "template-match.exe");
    // BOM: в харнессе есть ru/zh/ja/ko-литералы, без BOM csc может взять ANSI.
    writeFileSync(source, `\uFEFF${harness()}`, "utf8");
    const compile = spawnSync(csc, ["/nologo", "/target:exe", `/out:${exe}`, CORE, source], {
      encoding: "utf8",
      timeout: 60_000,
    });
    assert.equal(compile.status, 0, `csc: ${compile.stdout ?? ""}${compile.stderr ?? ""}`);
    const run = spawnSync(exe, [], { encoding: "utf8", timeout: 60_000 });
    assert.equal(run.status, 0, `harness: ${run.stdout ?? ""}${run.stderr ?? ""}`);
    assert.match(run.stdout ?? "", /OK/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * Список тегов в рантайме — КОПИЯ пайплайна (`csc` не умеет импортировать
 * `.mts`). Расхождение копий и было причиной BUG-0043, поэтому паритет
 * стережём отдельным тестом: новый тег в пайплайне обязан появиться и здесь.
 */
test("NeonTemplateCore: список TMP-тегов совпадает с пайплайном", () => {
  const src = readFileSync(CORE, "utf8");
  const block = /private static readonly string\[\] TmpTags\s*=\s*\{([\s\S]*?)\};/.exec(src);
  assert.ok(block, "в NeonTemplateCore.cs не найден список TmpTags");
  const csTags = [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...csTags].sort(), [...TMP_TAGS].sort());
});
