/**
 * Тесты НЕблокирующего аудита `msgstr == msgid` (`untranslated_audit.mts`).
 *
 * Логика фильтров — это ФАКТЫ для человека, а не гейт: тест фиксирует, что
 * реальная непереведённая строка попадает в отчёт, а техника/бренды/стоны —
 * нет. Отдельно закреплён сам BUG-0044 (`GRANTED!`), чтобы фикс не откатился.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  AUDIT_LANGS,
  allowedReason,
  auditEntries,
  countWords,
  hasEnglishAnchor,
  isInterjectionOnly,
  renderAudit,
  technicalReason,
  type UntranslatedAudit,
} from "../scripts/untranslated_audit.mts";
import { newEntry, parsePo, type PoEntry } from "../scripts/po_file.mts";

const REPO = resolve(import.meta.dirname, "../../../..");

function mk(
  msgid: string,
  msgstr: string = msgid,
  opts: { src?: string; msgctxt?: string; flags?: string[] } = {},
): PoEntry {
  const e = newEntry();
  e.msgid = msgid;
  e.msgstr = msgstr;
  e.msgctxt = opts.msgctxt ?? "ui";
  e.comments = [`src: ${opts.src ?? "dialog"}`];
  e.flags = opts.flags ?? [];
  return e;
}

test("countWords: пунктуация не считается, CJK — одно слово", () => {
  assert.equal(countWords("GRANTED!"), 1);
  assert.equal(countWords("ACCESS GRANTED!"), 2);
  assert.equal(countWords("Mmm... Hhh..."), 2);
  assert.equal(countWords("アクセス"), 1);
});

test("technicalReason: API, ассеты, шрифты и FSM скрыты, GRANTED! — нет", () => {
  assert.equal(technicalReason("GRANTED!", "raw:MonoBehaviour", "ui"), null);
  assert.equal(technicalReason("ACCESS", "raw:MonoBehaviour", "ui"), null);
  assert.equal(technicalReason("Hi Sarah.", "dialog", "speaker:Zoey"), null);
  assert.ok(technicalReason("UnityEngine.Rendering.DebugUI", "raw:MonoBehaviour", "ui"));
  assert.ok(technicalReason("0467eb11d04797fbfd00a8036a00cda5.bundle", "raw:MonoBehaviour", "ui"));
  assert.ok(
    technicalReason("Fonts & Materials/LiberationSans SDF - BEVEL", "raw:MonoBehaviour", "ui"),
  );
  assert.ok(technicalReason("Set Task states", "bundle", "ui"));
  assert.ok(technicalReason("Nova Intro", "bundle", "ui"));
  assert.ok(technicalReason("Set Save Key", "dialog", "speaker:FINISHED"));
  assert.ok(technicalReason("Nova - 3 - Accept", "raw:MonoBehaviour", "ui"));
  assert.ok(technicalReason("1500sumire - @1500sumire", "raw:MonoBehaviour", "ui"));
});

test("allowedReason: бренды/имена/стоны — да, настоящая фраза — нет", () => {
  assert.ok(allowedReason("Mira Bitner"));
  assert.ok(allowedReason("Mmm... Hhh..."));
  assert.ok(allowedReason("Fghhaaahhh... Mnhhh..."));
  assert.equal(allowedReason("GRANTED!"), null);
  assert.equal(allowedReason("Hi Sarah."), null);
});

test("hasEnglishAnchor: служебные слова не дают спрятать реальную речь", () => {
  assert.equal(hasEnglishAnchor("Hi Sarah."), true);
  assert.equal(hasEnglishAnchor("Got it."), true);
  assert.equal(hasEnglishAnchor("Fghhaaahhh... Mnhhh..."), false);
  assert.equal(hasEnglishAnchor("Aaron Krogh"), false);
});

test("isInterjectionOnly: только целая строка из стонов", () => {
  assert.equal(isInterjectionOnly("Mmm... Hhh..."), true);
  assert.equal(isInterjectionOnly("Mmm... Hhh... Okay"), false);
});

test("auditEntries: реальный дефект в отчёте, техника/skip/allowlist — нет", () => {
  const entries = [
    mk("GRANTED!"),
    mk("Holo Hair"), // поле предмета
    mk("Hi Sarah."),
    mk("Set Task states", undefined, { src: "bundle" }),
    mk("Mira Bitner"),
    mk("Already translated", "Уже переведено"),
    mk("Пропущено", undefined, { flags: ["skip"] }),
    mk("Asset name", undefined, { src: "field:guid" }),
  ];
  const report = auditEntries(entries, "de", { minWords: 2 });
  assert.deepEqual(
    report.hits.map((h) => h.msgid),
    ["Holo Hair", "Hi Sarah."],
  );
  assert.equal(report.identity, 6);
  assert.equal(report.skipped.skipFlag, 1);
  assert.equal(report.skipped.nonGameText, 1);
  assert.equal(report.skipped.tooShort, 1);
  assert.equal(report.skipped.technical, 1);
  assert.equal(report.skipped.allowed, 1);

  const oneWord = auditEntries(entries, "de", { minWords: 1 });
  assert.ok(
    oneWord.hits.some((h) => h.msgid === "GRANTED!"),
    "GRANTED! виден с --min-words 1",
  );
});

test("auditEntries: --include-technical/--include-allowed возвращают скрытое", () => {
  const entries = [mk("Set Task states", undefined, { src: "bundle" }), mk("Mira Bitner")];
  const report = auditEntries(entries, "de", {
    minWords: 2,
    includeTechnical: true,
    includeAllowed: true,
  });
  assert.deepEqual(
    report.hits.map((h) => h.msgid),
    ["Set Task states", "Mira Bitner"],
  );
  assert.ok(report.hits[0].technical);
  assert.ok(report.hits[1].allowed);
});

test("renderAudit: сводка и разделы по языкам", () => {
  const report: UntranslatedAudit = {
    langs: ["ru", "de"],
    minWords: 2,
    checked: 3,
    identity: 2,
    skipped: { empty: 0, skipFlag: 0, nonGameText: 0, tooShort: 0, technical: 0, allowed: 0 },
    byLang: [
      { lang: "ru", total: 1, identity: 0, hits: 0 },
      { lang: "de", total: 2, identity: 2, hits: 2 },
    ],
    hits: [
      {
        lang: "de",
        msgctxt: "ui",
        src: "dialog",
        msgid: "Hey Boss.",
        msgstr: "Hey Boss.",
        words: 2,
        technical: null,
        allowed: null,
      },
    ],
  };
  const text = renderAudit(report);
  assert.match(text, /## ru — 0/);
  assert.match(text, /## de — 1/);
  assert.match(text, /"Hey Boss\."/);
});

test("BUG-0044: GRANTED! переведён во всех языках, GRANTED не осталось", (t) => {
  for (const lang of AUDIT_LANGS) {
    const entries = parsePo(readFileSync(join(REPO, "po", `${lang}.po`), "utf8"));
    const entry = entries.find((e) => e.msgid === "GRANTED!");
    assert.ok(entry, `${lang}: нет записи GRANTED!`);
    assert.ok(entry.msgstr && entry.msgstr !== "GRANTED!", `${lang}: GRANTED! снова не переведён`);
  }
  t.diagnostic(`языков: ${AUDIT_LANGS.length}`);
});

test("BUG-0044: немецкие реальные английские строки переведены, стоны не тронуты", () => {
  const de = parsePo(readFileSync(join(REPO, "po", "de.po"), "utf8"));
  const strip = (s: string) => s.replace(/[\u0300-\u036f]/g, "");
  const translated = [
    "Hi Felicia!",
    "Hi Klaudia,",
    "Hi Sarah.",
    "Leona? Hi!",
    "Ruh roh.",
    "Neon Lime.",
    "I won't let you.",
    "I won't let you take him.",
    "Leave. Go away.",
    "No! Get your hands off of him.",
  ];
  for (const key of translated) {
    const entry = de.find((e) => strip(e.msgid) === key);
    assert.ok(entry, `de: нет записи ${key}`);
    assert.notEqual(entry.msgstr, entry.msgid, `de: ${key} снова равен оригиналу`);
  }
  // Стон остаётся как есть — это не speech для перевода.
  const moan = de.find((e) => strip(e.msgid) === "(So- warm... Nghh...)");
  assert.ok(moan);
  assert.equal(moan.msgstr, moan.msgid);
});
