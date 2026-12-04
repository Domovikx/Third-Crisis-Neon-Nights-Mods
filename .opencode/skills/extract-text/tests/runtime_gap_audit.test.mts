/**
 * Тесты аудита «собираемых» строк (`runtime_gap_audit.mts`).
 *
 * Фиксируем ФАКТЫ, а не гейт: реальный BuildString-узел BUG-0047 обязан
 * распознаваться и считаться покрытым (`{0} / {1} Key pieces found` уже есть
 * в `runtimeTemplates`), DLL-строка с `{0}` — попадать в кандидаты, отладочный
 * лог — отсекаться, а подпись `Capacity` не должна «покрывать»
 * `Capacity: {0}/{1}` (проверяем на покрытии БЕЗ шаблонов, добавленных
 * после аудита, — иначе тест перестал бы проверять саму логику).
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { join, resolve } from "node:path";

import { findGameDir, GAME_DATA_FOLDER } from "../../../../scripts/game_dir.mts";
import {
  classifyCandidate,
  cleanDumpFragment,
  collectCoverage,
  dllNoiseReason,
  dumpNoiseReason,
  extractDllStrings,
  extractDumpCandidatesFromRecord,
  isGameAssembly,
  priorityOf,
  reconstructTemplate,
  renumberPlaceholders,
  renderReport,
  scanManaged,
  wordsContained,
  type RuntimeCandidate,
  type RuntimeGapReport,
} from "../scripts/runtime_gap_audit.mts";

const REPO = resolve(import.meta.dirname, "../../../..");
const POT = join(REPO, "po", "template.pot");

/** Подмножество реальной записи `tmp/dump/level12.jsonl:13963` (BUG-0047). */
const KEY_PIECES_RECORD = {
  asset: "level12",
  path_id: 13963,
  raw_strings: [
    "Break loop and play wrong one dialogue",
    "HutongGames.PlayMaker.Actions.ArrayLength",
    "HutongGames.PlayMaker.Actions.ConvertIntToString",
    "HutongGames.PlayMaker.Actions.ConvertIntToString",
    "HutongGames.PlayMaker.Actions.BuildString",
    "Asuna.PlayMakerExtension.PMA_ShowNotificationVariable",
    "Total Boxes Count String",
    "Open Boxes Count String",
    "Open Boxes Count String",
    "Total Boxes Count String",
    "Key pieces found",
    "Open Boxes Notification String",
    "Interactables",
    "Total Boxes Count",
    "Total Boxes Count",
    "Open Boxes Count",
    "HutongGames.PlayMaker.FsmString",
    "array",
    "length",
    "everyFrame",
  ],
};

function candidateOf(record: {
  asset?: string;
  path_id?: number;
  raw_strings?: unknown[];
}): RuntimeCandidate {
  const list = extractDumpCandidatesFromRecord(record);
  assert.equal(list.length, 1, `ожидался 1 кандидат, получено ${list.length}`);
  return list[0];
}

test("BUG-0047: BuildString-узел даёт {0} / {1} Key pieces found", () => {
  const candidate = candidateOf(KEY_PIECES_RECORD);
  assert.equal(candidate.source, "dump");
  assert.equal(candidate.template, "{0} / {1} Key pieces found");
  assert.equal(candidate.clean, "Key pieces found");
  assert.match(candidate.mechanism, /2×ConvertIntToString/);
  assert.deepEqual(
    candidate.placeholders.map((p) => p.index),
    [0, 1],
  );
});

test("BUG-0047: аудит видит строку как covered (template-exact)", () => {
  const coverage = collectCoverage(POT);
  const candidate = candidateOf(KEY_PIECES_RECORD);
  const verdict = classifyCandidate(candidate, coverage);
  assert.equal(verdict.status, "covered");
  assert.equal(verdict.reason, "template-exact");
  assert.equal(priorityOf(verdict), undefined);
});

test("чистый литерал рядом с BuildString — кандидат и pot-static", () => {
  const candidate = candidateOf({
    asset: "level4",
    path_id: 1,
    raw_strings: [
      "HutongGames.PlayMaker.Actions.BuildString",
      "More content coming soon.",
      "stringParts",
      "separator",
      "FINISHED",
    ],
  });
  assert.equal(candidate.template, "More content coming soon.");
  const verdict = classifyCandidate(candidate, collectCoverage(POT));
  assert.equal(verdict.status, "covered");
  assert.equal(verdict.reason, "pot-static");
});

test("реконструкция: пара чисел → счётчик, метка с двоеточием → значение", () => {
  assert.equal(reconstructTemplate("Key pieces found", 2), "{0} / {1} Key pieces found");
  assert.equal(reconstructTemplate("Key pieces found", 1), "{0} Key pieces found");
  assert.equal(reconstructTemplate("Charges:", 0), "Charges: {0}");
  assert.equal(
    reconstructTemplate("The Crush Blocker can ease horniness.", 0),
    "The Crush Blocker can ease horniness.",
  );
});

test("литерал из дампа чистится от разметки и служебной обвязки", () => {
  assert.equal(cleanDumpFragment(">Charges:<b></color>"), "Charges:");
  assert.equal(
    cleanDumpFragment("The Crush Blocker can ease horniness."),
    "The Crush Blocker can ease horniness.",
  );
});

test("шум дампа: переменные FSM и пути отсекаются, уведомления — нет", () => {
  assert.equal(dumpNoiseReason("Key pieces found"), null);
  assert.equal(dumpNoiseReason("Charges:"), null);
  assert.equal(dumpNoiseReason("The Crush Blocker can ease horniness."), null);
  assert.equal(dumpNoiseReason("Open Boxes Count String"), "fsm-variable");
  assert.equal(dumpNoiseReason("Total Boxes Count"), "fsm-variable");
  assert.equal(dumpNoiseReason("green"), "single-token");
  assert.equal(dumpNoiseReason("Maintenance/KeyPuzzles/"), "path");
  assert.equal(dumpNoiseReason("HutongGames.PlayMaker.FsmString"), "type-name");
});

test("DLL: строка с {0} из UTF-16LE видна и при сдвиге 1", () => {
  // Первый байт ломает выравнивание: без сдвига 1 строка не прочитается.
  const buffer = Buffer.concat([
    Buffer.from([0x41]),
    Buffer.from("You've found a {0}!", "utf16le"),
  ]);
  const strings = extractDllStrings(buffer);
  assert.ok(
    strings.some((s) => s.includes("You've found a {0}!")),
    `не найдено; получено: ${JSON.stringify(strings)}`,
  );
});

test("DLL: отладочный лог/код — noise, UI-строка — кандидат", () => {
  assert.equal(dllNoiseReason("[Localization] Failed to read {0}: {1}"), "debug-log");
  assert.ok(dllNoiseReason("{0}"), "чистый плейсхолдер — не текст");
  assert.ok(dllNoiseReason("{0}: {1}"), "шаблон из одних плейсхолдеров — не текст");
  assert.equal(dllNoiseReason("IsFadingOut = {2}"), "debug-log");
  assert.equal(dllNoiseReason("Easy performant outline/Shaders/{0}"), "asset-path");
  assert.equal(dllNoiseReason("<color=green>Capacity: {0}fB</color>"), null);
});

test("DLL: консольные команды разработчика — noise (CLASS-1)", () => {
  // Строки стоят в #US вплотную к `Added all items.` / `noclipping is now …`:
  // это вывод консоли, игроку не показывается (проверено 2026-12-04).
  assert.equal(dllNoiseReason("{0}'s {1} value is now {2}!"), "console-command");
  assert.equal(dllNoiseReason("{0}'s {1} max is now {2}!"), "console-command");
  assert.equal(dllNoiseReason("Task: '{0}' has progressed to {1} progress!"), "console-command");
  assert.equal(dllNoiseReason("Stat '{0}' has been set to {1}!"), "console-command");
});

test("индексы {n} выравниваются к 0-based подряд", () => {
  const renamed = renumberPlaceholders("{1}Perversion-Lvl {2}</color>");
  assert.equal(renamed.text, "{0}Perversion-Lvl {1}</color>");
  assert.deepEqual(renamed.mapping, [
    { from: 1, to: 0 },
    { from: 2, to: 1 },
  ]);
});

test("покрытие: статический литерал из POT, Charges/Capacity — gap без своих шаблонов", () => {
  // Логика классификации проверяется на покрытии ДО фикса CLASS-1: убираем
  // шаблоны, добавленные по итогам аудита, иначе 'gap' ожидать не от чего.
  const real = collectCoverage(POT);
  const coverage = {
    ...real,
    templates: real.templates.filter(
      (t) =>
        !/^(Charges: \{0\}|Capacity: \{0\}\/\{1\}|<color=green>Capacity: \{0\}fB<\/color>)$/.test(
          t.en,
        ) && !t.en.includes("fragments found"),
    ),
  };
  assert.ok(
    coverage.templates.length < real.templates.length,
    "шаблоны CLASS-1 обязаны существовать — иначе регресс не воспроизводится",
  );

  const staticCandidate: RuntimeCandidate = {
    source: "dump",
    template: "The Crush Blocker can ease horniness.",
    literal: "The Crush Blocker can ease horniness.",
    clean: "The Crush Blocker can ease horniness.",
    mechanism: "PlayMaker PMA_ShowNotification",
    evidence: {},
    placeholders: [],
  };
  assert.equal(classifyCandidate(staticCandidate, coverage).reason, "pot-static");

  const charges: RuntimeCandidate = {
    source: "dump",
    template: "Charges: {0}",
    literal: ">Charges:<b></color>",
    clean: "Charges:",
    mechanism: "PlayMaker BuildString",
    evidence: {},
    placeholders: [{ index: 0, source: "FsmString" }],
  };
  const chargesVerdict = classifyCandidate(charges, coverage);
  assert.equal(chargesVerdict.status, "gap");
  assert.equal(chargesVerdict.reason, "pot-literal-only");

  const capacity: RuntimeCandidate = {
    source: "dll",
    template: "Capacity: {0}/{1}",
    literal: "Capacity: {0}/{1}",
    clean: "Capacity: /",
    mechanism: "DLL format string (#US)",
    evidence: {},
    placeholders: [
      { index: 0, source: "C#" },
      { index: 1, source: "C#" },
    ],
  };
  const capacityVerdict = classifyCandidate(capacity, coverage);
  assert.equal(
    capacityVerdict.status,
    "gap",
    "Capacity-строка не покрыта runtimeStrings 'Capacity'",
  );
  assert.equal(priorityOf(capacityVerdict), "P0");
});

test("wordsContained: одно длинное слово допустимо, короткое — нет", () => {
  assert.equal(wordsContained(["remaining"], ["level", "remaining"]), true);
  assert.equal(wordsContained(["found"], ["key", "pieces", "found"]), false);
  assert.equal(wordsContained(["key", "pieces"], ["a", "key", "pieces"]), true);
});

test("игровые сборки: Assembly-CSharp да, System.Web нет", () => {
  assert.equal(isGameAssembly("Assembly-CSharp.dll"), true);
  assert.equal(isGameAssembly("Assembly-CSharp-firstpass.dll"), true);
  assert.equal(isGameAssembly("ANToolkit.Utility.dll"), true);
  assert.equal(isGameAssembly("System.Web.dll"), false);
  assert.equal(isGameAssembly("Newtonsoft.Json.dll"), false);
});

test("scanManaged на реальной игре: Key pieces покрыт, фрагменты/шум не мешают", (t) => {
  const game = process.env.TCNN_GAME_DIR ? resolve(process.env.TCNN_GAME_DIR) : findGameDir();
  if (!game) {
    t.skip("игра не установлена");
    return;
  }
  const managed = join(game, GAME_DATA_FOLDER, "Managed");
  if (!existsSync(managed)) {
    t.skip("нет Managed");
    return;
  }
  const scan = scanManaged(managed, false);
  assert.ok(scan.assemblies >= 1);
  const coverage = collectCoverage(POT);
  const verdicts = scan.candidates.map((candidate) => classifyCandidate(candidate, coverage));
  const fragments = verdicts.find((v) => v.candidate.template.includes("fragments found"));
  assert.ok(fragments, "в DLL нет шаблона «fragments found»");
  // CLASS-1: счётчик фрагментов пин-апа переведён шаблоном — он не gap.
  assert.equal(fragments.status, "covered");
  assert.equal(fragments.reason, "template-exact");
  // И в этой сборке игры не осталось ни одного player-facing P0-gap.
  const p0gaps = verdicts.filter((v) => v.status === "gap" && priorityOf(v) === "P0");
  assert.deepEqual(
    p0gaps.map((v) => v.candidate.template),
    [],
    "P0-gap: добавь шаблон в runtimeTemplates (CLASS-1)",
  );
});

test("renderReport: сводка, порции и noise по причинам", () => {
  const report: RuntimeGapReport = {
    generated: "2026-12-04 00:00:00",
    sources: {
      dump: { dir: "tmp/dump", files: 1, records: 1, candidates: 1, noise: 2, skipped: 0 },
      dll: {
        dir: "Managed",
        assemblies: 1,
        scanned: ["Assembly-CSharp.dll"],
        candidates: 0,
        noise: 3,
        skipped: 0,
      },
    },
    coverage: { potEntries: 1, templates: 1, strings: 1 },
    counts: { candidates: 1, covered: 0, gap: 1, noise: 5 },
    verdicts: [
      {
        candidate: {
          source: "dump",
          template: "Charges: {0}",
          literal: ">Charges:<b></color>",
          clean: "Charges:",
          mechanism: "PlayMaker BuildString",
          evidence: { file: "resources.jsonl", pathId: 92148, asset: "resources" },
          placeholders: [{ index: 0, source: "FsmString" }],
        },
        status: "gap",
        reason: "pot-literal-only",
        note: "нужен runtimeTemplate",
        priority: "P0",
      },
    ],
    noise: [{ reason: "debug-log", count: 5, examples: ["[X] Failed {0}"] }],
  };
  const text = renderReport(report, true);
  assert.match(text, /## P0 — 1/);
  assert.match(text, /Charges: \{0\}/);
  assert.match(text, /## noise — 5/);
  assert.match(text, /debug-log: 5/);
  assert.match(text, /resources\.jsonl:92148/);
});
