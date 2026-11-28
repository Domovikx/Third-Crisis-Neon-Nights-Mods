/**
 * pot_llm_skip.test.mts — тесты LLM-классификатора «текст vs мусор» в POT.
 *
 * Уровни:
 *   1. Юнит: отбор кандидатов (untranslated/short), разбор ответа, кэш-resume,
 *      пост-вердиктный guard для междометий (Ah → TEXT), список «на ревью».
 *   2. E2E: настоящая модель + эталонный набор (`scripts/fixtures/llm-skip-golden.json`).
 *      Без живого сервера тест пропускается.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  SYS,
  batchPrompt,
  isInterjection,
  looksLikeRealWords,
  normalizeVerdict,
  parseVerdicts,
  pickCandidates,
  readVerdictCache,
  translatedKeys,
  type Candidate,
} from "../scripts/pot_llm_skip.mts";

const REPO = resolve(import.meta.dirname, "../../../..");
const GOLDEN = join(REPO, "scripts", "fixtures", "llm-skip-golden.json");

const POT = `msgid ""
msgstr ""

#. src: raw:MonoBehaviour
msgctxt "ui"
msgid "BUUYC"
msgstr ""

#. src: raw:MonoBehaviour
msgctxt "ui"
msgid "ACCESS"
msgstr ""

#. src: dialog
msgctxt "speaker:Zoey"
msgid "BUUYC"
msgstr ""

#. src: raw:MonoBehaviour
#. skip: short-token
#, skip
msgctxt "ui"
msgid "BVU"
msgstr ""

#. src: raw:MonoBehaviour
msgctxt "ui"
msgid "Two words here"
msgstr ""

#. src: bundle
#. rich_text: <i>(Ah... )</i>
msgctxt "ui"
msgid "(Ah... )"
msgstr ""
`;

test("pickCandidates --scope short: только короткие raw-токены, без skip и дублей", () => {
  const got = pickCandidates(POT, { scope: "short" }).map((c) => [c.msgid, c.src]);
  assert.deepEqual(got, [
    ["BUUYC", "raw:MonoBehaviour"],
    ["ACCESS", "raw:MonoBehaviour"],
  ]);
});

test("pickCandidates --scope untranslated: все записи без перевода, включая bundle и пробелы", () => {
  // BUUYC переведён в ru в одном ctxt — второй ctxt (speaker:Zoey) всё равно в очереди.
  const translated = translatedKeys([
    `msgctxt "ui"
msgid "BUUYC"
msgstr "БУУЙЦ"

msgctxt "ui"
msgid "ACCESS"
msgstr ""
`,
  ]);
  const got = pickCandidates(POT, { scope: "untranslated", translated }).map((c) => [
    c.msgid,
    c.ctxt,
    c.src,
    c.richText ?? "",
  ]);
  assert.deepEqual(got, [
    ["ACCESS", "ui", "raw:MonoBehaviour", ""],
    ["BUUYC", "speaker:Zoey", "dialog", ""],
    ["Two words here", "ui", "raw:MonoBehaviour", ""],
    ["(Ah... )", "ui", "bundle", "<i>(Ah... )</i>"],
  ]);
  // Настоящий перевод исключает пару (ctxt,msgid) из очереди.
  assert.equal(
    got.some(([m, c]) => m === "BUUYC" && c === "ui"),
    false,
  );
  // skip-записи не попадают никогда.
  assert.equal(
    got.some(([m]) => m === "BVU"),
    false,
  );
});

test("translatedKeys: перевод только во ВСЕХ языках убирает ключ из очереди", () => {
  const ru = `msgctxt "ui"
msgid "Arm"
msgstr "Рука"
`;
  const de = `msgctxt "ui"
msgid "Arm"
msgstr ""
`;
  assert.equal(translatedKeys([ru, de]).has("ui\u0000Arm"), false, "в de пусто");
  const de2 = ru.replace("Рука", "Arm");
  assert.equal(translatedKeys([ru, de2]).has("ui\u0000Arm"), true, "переведено везде");
});

test("parseVerdicts: числовая нумерация, буквальное «N.» и порядок", () => {
  assert.deepEqual(parseVerdicts("1. JUNK\n2. TEXT", 2), ["JUNK", "TEXT"]);
  assert.deepEqual(parseVerdicts("N. JUNK\nN. TEXT\nN. TEXT", 3), ["JUNK", "TEXT", "TEXT"]);
  assert.equal(parseVerdicts("1. JUNK", 2), null, "неполный ответ — ретрай");
  assert.equal(parseVerdicts("no idea", 2), null, "мусор вместо формата — ретрай");
});

test("parseVerdicts: пачка 30 строк разбирается полностью", () => {
  const answer = Array.from({ length: 30 }, (_, i) => `${i + 1}. ${i % 3 ? "TEXT" : "JUNK"}`).join(
    "\n",
  );
  const got = parseVerdicts(answer, 30);
  assert.ok(got);
  assert.equal(got.filter((v) => v === "JUNK").length, 10);
  assert.equal(got.filter((v) => v === "TEXT").length, 20);
});

test("batchPrompt: контекст ctxt/src/rich и одна строка на запись", () => {
  const items: Candidate[] = [
    { msgid: "BUUYC", src: "raw:MonoBehaviour", ctxt: "ui" },
    { msgid: "Line\nwith break", src: "bundle", ctxt: "speaker:Zoey", richText: "<i>Line</i>" },
  ];
  const prompt = batchPrompt(items);
  assert.match(prompt, /^Classify these 2 strings\./);
  assert.match(prompt, /1\. \[ctxt: ui\] \[src: raw:MonoBehaviour\] BUUYC/);
  assert.match(
    prompt,
    /2\. \[ctxt: speaker:Zoey\] \[src: bundle\] \[rich: <i>Line<\/i>\] Line\\nwith break/,
  );
});

test("SYS: одно правило — «прочитать и перевести можно?»", () => {
  assert.match(SYS, /can a person read this string and say it in another language/);
  assert.match(SYS, /Ah -> Ах/);
  assert.match(SYS, /Heels_1/);
  assert.match(SYS, /Never skip a string only because the same word is also used as an asset name/);
  // UI-лейблы из контракта владельца — позитивные примеры в промпте.
  for (const label of [
    "Arm",
    "Log",
    "Chapter",
    "Tools",
    "Clothing",
    "Key Items",
    "Pay Half",
    "Access",
    "Accept",
  ]) {
    assert.ok(SYS.includes(label), `промпт обязан упоминать ${label}`);
  }
});

test("normalizeVerdict: мысли в скобках и фразы — тоже TEXT", () => {
  // Реальные строки, которые модель назвала мусором (2026-11-28): по правилу
  // владельца «если перевести можно — переводим» guard поднимает их до TEXT.
  const speech = [
    "(Pay...?)",
    "(Porn...?)",
    "(Resting...?)",
    "(R-right...?)",
    "(R-right...?!)",
    "(Ooookaaaayyyy...?)",
    "(- skank.)",
    "(Khh-... )",
    "(Khh-...! He-... )",
    "(I... Bl- Block... Nghh... Hhh...)",
    "(No-.. ! It-.. It stopped?-.. But I-.. )",
    "(No... no, no, no... It's happening again... I ruined everything... She's going to leave... No, no, no. )",
    "(Oh Jeez- Don't look down, Zoey...)",
    "Distribution of the chemical [REDACTED] has increased by approximately 41%.",
    "Distribution of the chemical [REDACTED] is doing only 30% of max capacity.",
  ];
  for (const text of speech) {
    assert.equal(normalizeVerdict(text, "JUNK"), "TEXT", `JUNK→TEXT: ${text}`);
    assert.equal(normalizeVerdict(text, "TEXT"), "TEXT", `TEXT не трогаем: ${text}`);
  }
  // Технические скобки/идентификаторы остаются JUNK.
  for (const junk of [
    "(PerversionGaugePanelCanvas)",
    "(Clone)",
    "HutongGames.PlayMaker.Actions.SetAnimatorTrigger",
    "Asuna.CharManagement.CharacterHandler",
  ]) {
    assert.equal(normalizeVerdict(junk, "JUNK"), "JUNK", junk);
  }
});

test("normalizeVerdict: междометия JUNK→TEXT, обратного хода нет", () => {
  const interjections = [
    "Ah",
    "Ah...",
    "Ah!",
    "Ah...!",
    "(Ah... )",
    "Ahh",
    "Aah",
    "Oh",
    "Ohh",
    "Mmm",
    "Mmmh",
    "Hmm",
    "Hhh",
    "Ngh",
    "Mnh",
    "Fhh",
    "Ghh",
    "Hah",
    "Heh",
    "Haha",
    "Eek",
    "Ugh",
    "Wah",
    "Yess",
    "No",
    "Nope",
    "Hey",
    "Yes!",
    "No...",
    "Ah...! Hahh...! Ghoddhh...! Mnnhhghh!",
    "Nghhh!!",
    "Fuck!",
    "Cummm...!",
  ];
  for (const text of interjections) {
    assert.equal(isInterjection(text), true, `междометие: ${text}`);
    assert.equal(normalizeVerdict(text, "JUNK"), "TEXT", `JUNK→TEXT: ${text}`);
    assert.equal(normalizeVerdict(text, "TEXT"), "TEXT", `TEXT не трогаем: ${text}`);
  }
  // Технические значения остаются JUNK, guard их не поднимает.
  for (const junk of [
    "1e49fd0f69c72fe49a4cbaed40ab524b",
    "$2CUU",
    "BUUYC",
    "ClearOnComplete",
    "ShouldLoop",
    "AttachedTask",
    "VDC",
    "XIB",
    "Asuna.CharManagement.CharacterHandler",
    "m_AudioSource",
    "Assets/Resources/Art/Icon.png",
    "HDRP/Lit",
    "Graphy/FPS",
  ]) {
    assert.equal(normalizeVerdict(junk, "JUNK"), "JUNK", junk);
  }
  for (const label of [
    "Arm",
    "Log",
    "Chapter",
    "Tools",
    "Clothing",
    "Key Items",
    "Pay Half",
    "Access",
    "Accept",
  ]) {
    assert.equal(normalizeVerdict(label, "TEXT"), "TEXT", label);
  }
});

test("suspect guard: JUNK с настоящими словами попадает в ревью, междометия — нет", () => {
  assert.equal(looksLikeRealWords("Two words here"), true);
  assert.equal(looksLikeRealWords("Contains"), true);
  assert.equal(looksLikeRealWords("1e49fd0f69c72fe49a4cbaed40ab524b"), false);
  assert.equal(looksLikeRealWords("BUUYC"), false);
  // После normalizeVerdict междометия уже TEXT и в suspect не попадут.
  assert.equal(normalizeVerdict("Ah...! Hahh...!", "JUNK"), "TEXT");
});

test("readVerdictCache: resume по msgid, битые строки пропускаются", () => {
  const dir = mkdtempSync(join(tmpdir(), "llm-skip-"));
  try {
    const fp = join(dir, "cache.jsonl");
    writeFileSync(
      fp,
      [
        JSON.stringify({ msgid: "BUUYC", verdict: "JUNK" }),
        "{битая",
        JSON.stringify({ msgid: "Arm", verdict: "TEXT" }),
        JSON.stringify({ msgid: "skip-me", verdict: "MAYBE" }),
      ].join("\n"),
      "utf8",
    );
    const cache = readVerdictCache(fp);
    assert.deepEqual(
      [...cache.entries()],
      [
        ["BUUYC", "JUNK"],
        ["Arm", "TEXT"],
      ],
    );
    // Повторный прогон не берёт закэшированные msgid в работу.
    const pending = pickCandidates(POT, { scope: "untranslated" }).filter(
      (c) => !cache.has(c.msgid),
    );
    assert.equal(
      pending.some((c) => c.msgid === "BUUYC"),
      false,
    );
    assert.equal(
      pending.some((c) => c.msgid === "(Ah... )"),
      true,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

interface Golden {
  cases: { text: string; verdict: "TEXT" | "JUNK" }[];
}

/** Доступен ли LM Studio (иначе E2E пропускается). */
async function llmReady(url: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/v1/models`, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}

test("E2E: классификатор на эталонном наборе (порог точности 90%)", async (t) => {
  const url = process.env.TSSR_LLM_URL ?? "http://127.0.0.1:1234";
  const model = process.env.TSSR_SKIP_MODEL ?? "qwen/qwen3.5-9b";
  if (!(await llmReady(url))) {
    t.skip("нет LM Studio на " + url + " (подними модель и повтори)");
    return;
  }
  const { cases } = JSON.parse(readFileSync(GOLDEN, "utf8")) as Golden;
  const items: Candidate[] = cases.map((c) => ({
    msgid: c.text,
    src: "raw:MonoBehaviour",
    ctxt: "ui",
  }));

  const res = await fetch(`${url.replace(/\/+$/, "")}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYS },
        { role: "user", content: `/no_think ${batchPrompt(items)}` },
      ],
      temperature: 0,
      max_tokens: 1200,
      reasoning_effort: "none",
    }),
    signal: AbortSignal.timeout(180_000),
  });
  assert.ok(res.ok, `HTTP ${res.status}`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const parsed = parseVerdicts(json.choices?.[0]?.message?.content ?? "", items.length);
  assert.ok(parsed, "модель обязана ответить в формате N. VERDICT");

  let correct = 0;
  const wrong: string[] = [];
  cases.forEach((c, i) => {
    if (parsed[i] === c.verdict) correct += 1;
    else wrong.push(`${JSON.stringify(c.text)}: ждали ${c.verdict}, получили ${parsed[i]}`);
  });
  const accuracy = correct / cases.length;
  t.diagnostic(`точность ${(accuracy * 100).toFixed(1)}% (${correct}/${cases.length})`);
  assert.ok(
    accuracy >= 0.9,
    `точность ${(accuracy * 100).toFixed(1)}% ниже 90%. Ошибки:\n${wrong.slice(0, 10).join("\n")}`,
  );
});
