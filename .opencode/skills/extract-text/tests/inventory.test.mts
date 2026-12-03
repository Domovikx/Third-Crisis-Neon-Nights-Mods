/**
 * Тесты инвентаря дампа. Паритет с читающей половиной `extractor.py`:
 * диалоги ANToolkit, бандлы PlayMaker, UI-строки, FSM, settings_keys,
 * цветовые имена и 64-битные path_id.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  DumpScanner,
  bundleShortName,
  isStageDirection,
  isUiString,
  isValidSrc,
  pyStrip,
  resolveNamedColors,
  scanDump,
  type InventoryItem,
} from "../scripts/inventory.mts";
import { skipConditionMatches } from "../scripts/pot_skip.mts";

const REPO = resolve(import.meta.dirname, "../../../..");
const FIXTURE = join(import.meta.dirname, "..", "test_data", "tiny-dump");
let root: string;

before(() => {
  mkdirSync(join(REPO, "tmp"), { recursive: true });
  root = mkdtempSync(join(REPO, "tmp", "inventory-"));
});

after(() => rmSync(root, { recursive: true, force: true }));

/** Добавить строку чанка в сканер (JSON.stringify — сырой строкой дампа). */
function addRow(scanner: DumpScanner, obj: unknown, rawLine = JSON.stringify(obj)): void {
  scanner.addChunkRow(JSON.parse(rawLine) as Record<string, unknown>, rawLine);
}

function only(items: InventoryItem[], kind: InventoryItem["kind"]): InventoryItem[] {
  return items.filter((i) => i.kind === kind);
}

test("pyStrip: пробелы Python (NEL, \\x1c), BOM не трогает", () => {
  assert.equal(pyStrip("  hi \n\t"), "hi");
  assert.equal(pyStrip("\u0085hi\u001c"), "hi");
  assert.equal(pyStrip("\uFEFFhi"), "\uFEFFhi");
});

test("isUiString: структурный фильтр сбора (эвристики — в skip-политике)", () => {
  // BUG-0014 (решение владельца): в POT идёт ВСЁ, что может быть текстом
  // игрока. Ассетные/идентификаторные/речевые эвристики больше НЕ режут сбор —
  // их помечает skip-политика (`#, skip`).
  for (const text of [
    "Dialogue Log",
    "BACK",
    "Continue",
    "Arm",
    "Chapter",
    "Log",
    "actions/open",
    "value must be set",
    "Normal",
    "Sucking Noise - Very Wet Oral Vaginal Recording - 78 [008490]",
    "Assets/AssetPacks/Neon-Nights/Art/Pinups/Ad.png",
    "Asuna.Items.CameraViewfinder, Assembly-CSharp",
    "Text (TMP)",
  ]) {
    assert.equal(isUiString(text), true, `должно попасть в сбор: ${text}`);
  }
  // Отбрасываются только структурные не-тексты.
  assert.equal(isUiString("a"), false, "одна буква");
  assert.equal(isUiString("12345"), false, "нет букв");
  assert.equal(isUiString("---"), false, "нет букв");
  assert.equal(isUiString('{"open": true}'), false, "JSON-блоб");
  assert.equal(isUiString("   "), false);
});

test("resolveNamedColors: имя из color_parser_list → hex", () => {
  const colors = new Map([["perversion", "#EB83FF"]]);
  assert.equal(
    resolveNamedColors("<color=perversion>Hi</color>", colors),
    "<color=#EB83FF>Hi</color>",
  );
  assert.equal(
    resolveNamedColors("<color=unknown>Hi</color>", colors),
    "<color=unknown>Hi</color>",
  );
});

test("bundleShortName: хвост хэша ассетов/сцен срезается", () => {
  assert.equal(bundleShortName("bundle_x_assets_all_abc123"), "bundle_x");
  assert.equal(bundleShortName("bundle_y_scenes_all_741d8619fcc0"), "bundle_y");
  assert.equal(bundleShortName("level0"), "level0");
});

test("DumpScanner: диалоги ANToolkit — strip, дедуп по объекту, pid по BigInt", () => {
  const scanner = new DumpScanner();
  addRow(scanner, { asset: "resources", path_id: 1, color_parser_list: { perversion: "#EB83FF" } });
  addRow(scanner, {
    asset: "resources",
    path_id: 10,
    dialogues: [
      { speaker: "Zoey", text: "  Hi  ", rich_text: "<color=perversion>Hi</color>" },
      { speaker: "Zoey", text: "Hi", rich_text: "<color=#000000>Hi</color>" },
      { speaker: "", text: "   ", rich_text: "" },
    ],
  });
  addRow(scanner, {
    asset: "resources",
    path_id: 2,
    dialogues: [{ speaker: "", text: "Second", rich_text: "" }],
  });

  const items = only(scanner.finish().items, "dlg");
  assert.deepEqual(
    items.map((i) => [i.source, i.idx, i.text, i.speaker]),
    [
      ["2", 0, "Second", ""],
      ["10", 0, "Hi", "Zoey"],
    ],
  );
  assert.equal(items[1].richText, "<color=#EB83FF>Hi</color>");
});

test("DumpScanner: цвет разворачивается, даже если color_parser_list встретился позже", () => {
  // Порядок файлов не должен влиять на цвет: диалог идёт ДО карты цветов.
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "a_first",
    path_id: 1,
    dialogues: [{ speaker: "", text: "Later", rich_text: "<color=perversion>Later</color>" }],
  });
  addRow(scanner, { asset: "z_last", path_id: 2, color_parser_list: { perversion: "#EB83FF" } });

  const items = only(scanner.finish().items, "dlg");
  assert.equal(items[0].richText, "<color=#EB83FF>Later</color>");
});

test("DumpScanner: 64-битный path_id не теряет точность и сортируется как int", () => {
  const raw =
    '{"asset":"bundle_x","path_id":-5271052525308704166,"dialogues":[{"speaker":"","text":"Big","rich_text":""}]}';
  const scanner = new DumpScanner();
  addRow(scanner, null, raw);
  addRow(scanner, {
    asset: "bundle_x",
    path_id: -5,
    dialogues: [{ speaker: "", text: "Small", rich_text: "" }],
  });

  const items = only(scanner.finish().items, "dlg");
  assert.deepEqual(
    items.map((i) => [i.source, i.text]),
    [
      ["-5271052525308704166", "Big"],
      ["-5", "Small"],
    ],
  );
});

test("DumpScanner: бандл PlayMaker — line_X, спикер и глобальный дедуп", () => {
  const scanner = new DumpScanner();
  const asset = "bundle_tiny_assets_all_abc123";
  addRow(scanner, {
    asset,
    path_id: 7,
    strings: { m_Name: "Tiny" },
    raw_strings: [
      "Tiny",
      "line_0",
      "Where are you going now, my dear friend?",
      "Zoey",
      "expressions/seductive",
      "line_1",
      "line_1",
      "No, wait, that is a very long line indeed.",
    ],
  });
  // Тот же (text, speaker) в другом объекте — глобальный дедуп, как в extractor.
  addRow(scanner, {
    asset,
    path_id: 7,
    strings: { m_Name: "Other" },
    raw_strings: ["line_2", "No, wait, that is a very long line indeed."],
  });
  // Без line_ — записей нет.
  addRow(scanner, { asset: "bundle_empty_assets_all_x", raw_strings: ["Just a label"] });

  // Маркеры `line_X` и пути тоже в инвентаре: их помечает skip-политика
  // (`skip-prefix`), а не выбрасывает сбор (BUG-0014).
  const items = only(scanner.finish().items, "bundle");
  assert.deepEqual(
    items.map((i) => [i.source, i.idx, i.text, i.speaker]),
    [
      ["bundle_tiny", 0, "Where are you going now, my dear friend?", "Zoey"],
      ["bundle_tiny", 1, "expressions/seductive", ""],
      ["bundle_tiny", 2, "No, wait, that is a very long line indeed.", ""],
    ],
  );
});

test("DumpScanner: фрагменты реплики, разрезанной по апострофу, склеиваются (BUG-0002)", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "bundle_phone_assets_all_abc",
    strings: { m_Name: "Phone" },
    raw_strings: [
      "line_0",
      "Aw, did I wake you? Tough. You",
      "re late! Do you have the case I",
      "m paying you to grab or not?",
      "Man",
      // Между маркером и текстом стоит пресет эмоции — как в дампе.
      "line_1",
      "Confident",
      "205, got it. I",
      "ll call you when it",
      "s done.",
      // Первый текст блока — ремарка, вторая строка — сама реплика.
      "line_2",
      'The "Hhh" is a quick breath to collect herself',
      "Relax, this.. Hhh.. this ain",
      "t my first gig. I",
      "m just waiting for an opportunity to grab it.",
      // Путь начинается со строчной — но это не продолжение реплики.
      "line_3",
      "Look here, friend, the list",
      "expressions/seductive",
    ],
  });
  const inv = scanner.finish();
  const full =
    "Aw, did I wake you? Tough. You're late! Do you have the case I'm paying you to grab or not?";
  const relaxed =
    "Relax, this.. Hhh.. this ain't my first gig. I'm just waiting for an opportunity to grab it.";
  const bundle = only(inv.items, "bundle").map((i) => [i.text, i.speaker]);
  // Полные фразы склеены; служебные строки (`line_`, `expressions/`,
  // `Confident`) остаются в инвентаре — их помечает skip-политика.
  assert.ok(
    bundle.some(([t, sp]) => t === full && sp === "Man"),
    `${JSON.stringify(bundle)}`,
  );
  assert.ok(
    bundle.some(([t]) => t === relaxed),
    `${JSON.stringify(bundle)}`,
  );
  assert.ok(bundle.some(([t]) => t === "205, got it. I'll call you when it's done."));
  assert.ok(bundle.some(([t]) => t === 'The "Hhh" is a quick breath to collect herself'));
  assert.ok(bundle.some(([t]) => t === "Look here, friend, the list"));
});

test("DumpScanner: UI-строки raw_strings — сбор, дедуп, unknown-ассет", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "level0",
    raw_strings: ["Dialogue Log", "BACK", "a", "actions/open", "value must be set", "Normal"],
  });
  addRow(scanner, { asset: "level0", raw_strings: ["Dialogue Log"] });
  addRow(scanner, { raw_strings: ["Resume"] });

  const items = only(scanner.finish().items, "raw");
  assert.deepEqual(
    items.map((i) => [i.source, i.text]),
    [
      ["level0", "Dialogue Log"],
      ["level0", "BACK"],
      ["level0", "actions/open"],
      ["level0", "value must be set"],
      ["level0", "Normal"],
      ["unknown", "Resume"],
    ],
  );
});

test("DumpScanner: FSM-строки — без UI-фильтра, strip и дедуп", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "level0",
    fsm_strings: ["Ask about her Arm", " Ask about her Arm ", "", 42],
  });
  addRow(scanner, { asset: "level1", fsm_strings: ["Ask about her Arm", "Second FSM"] });

  const items = only(scanner.finish().items, "fsm");
  assert.deepEqual(
    items.map((i) => [i.source, i.text]),
    [
      ["level0", "Ask about her Arm"],
      ["level1", "Second FSM"],
    ],
  );
});

test("DumpScanner: settings_keys.display — strip, NUL, дедуп в строке", () => {
  const scanner = new DumpScanner();
  scanner.addSummaryRow(
    {
      asset: "globalgamemanagers",
      settings_keys: [
        { display: "  New Game  " },
        { display: "New Game" },
        { display: "   " },
        { display: "a\u0000b" },
        { display: "\u0000Options\u0000" },
      ],
    },
    "globalgamemanagers",
  );

  const items = only(scanner.finish().items, "set");
  assert.deepEqual(
    items.map((i) => [i.source, i.text]),
    [
      ["globalgamemanagers", "New Game"],
      ["globalgamemanagers", "Options"],
    ],
  );
});

test("DumpScanner: спикеры собираются из диалогов и бандлов по первому появлению", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "resources",
    path_id: 1,
    dialogues: [
      { speaker: "Zoey", text: "one", rich_text: "" },
      { speaker: "Sarah", text: "two", rich_text: "" },
    ],
  });
  addRow(scanner, {
    asset: "bundle_x_assets_all_abc",
    path_id: 2,
    strings: { m_Name: "N" },
    raw_strings: ["line_0", "Where is my mind, my dear friend?", "Clerk"],
  });

  const items = only(scanner.finish().items, "spk");
  assert.deepEqual(
    items.map((i) => i.text),
    ["Zoey", "Sarah", "Clerk"],
  );
});

test("scanDump: реальный мини-фикстур-дамп собирается целиком", async () => {
  const inv = await scanDump(FIXTURE);
  assert.equal(inv.stats.chunkFiles, 2);
  assert.equal(inv.stats.summaryFiles, 1);

  const dlg = only(inv.items, "dlg");
  assert.deepEqual(
    dlg.map((i) => [i.text, i.speaker]),
    [["Welcome back, Sarah.", "Zoey"]],
  );
  assert.equal(dlg[0].richText, "<color=#EB83FF>Welcome back, Sarah.</color>");
  assert.deepEqual(
    only(inv.items, "bundle").map((i) => i.text),
    ["Where are you going now, my dear friend?", "expressions/seductive"],
  );
  assert.deepEqual(
    only(inv.items, "set").map((i) => i.text),
    ["New Game", "Options"],
  );
  assert.deepEqual(
    only(inv.items, "fsm").map((i) => i.text),
    ["Ask about her Arm"],
  );
  assert.ok(only(inv.items, "raw").some((i) => i.text === "Dialogue Log"));
});

test("DumpScanner: провенанс — settings и us различаются по строке DLL", () => {
  const scanner = new DumpScanner();
  scanner.addSummaryRow(
    {
      asset: "Assembly-CSharp.dll",
      format: "dotnet_us_heap",
      settings_keys: [
        { key: "Settings.EnableVSync", display: "Enable VSync" },
        { key: "Load Game", display: "Load Game" },
      ],
    },
    "Assembly-CSharp.dll",
  );
  scanner.addSummaryRow(
    {
      asset: "resources.assets",
      settings_keys: [{ key: "Settings.Volume", display: "Volume" }],
    },
    "resources.assets",
  );
  const items = only(scanner.finish().items, "set");
  assert.deepEqual(
    items.map((i) => [i.text, i.src]),
    [
      ["Enable VSync", "settings"],
      ["Load Game", "us"],
      ["Volume", "settings"],
    ],
  );
});

test("DumpScanner: провенанс raw — значение типизированного поля точнее raw:<Type>", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "level0",
    type: "MonoBehaviour",
    strings: { m_Name: "Panel" },
    fields: { m_Labels: ["Start Game", "Continue"] },
    raw_strings: ["Panel", "Start Game", "Continue", "Raw Only Label"],
  });
  const items = only(scanner.finish().items, "raw");
  assert.deepEqual(
    items.map((i) => [i.text, i.src]),
    [
      ["Panel", "field:m_Name"],
      ["Start Game", "field:m_Labels"],
      ["Continue", "field:m_Labels"],
      ["Raw Only Label", "raw:MonoBehaviour"],
    ],
  );
});

test("DumpScanner: провенанс спикера — источник первого появления", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "resources",
    path_id: 1,
    dialogues: [{ speaker: "Zoey", text: "one", rich_text: "" }],
  });
  addRow(scanner, {
    asset: "bundle_x_assets_all_abc",
    type: "MonoBehaviour",
    strings: { m_Name: "N" },
    raw_strings: ["line_0", "Where is my mind, my dear friend?", "Clerk"],
  });
  const items = only(scanner.finish().items, "spk");
  assert.deepEqual(
    items.map((i) => [i.text, i.src]),
    [
      ["Zoey", "dialog"],
      ["Clerk", "bundle"],
    ],
  );
});

test("DumpScanner: FSM-строки — field:fsm, диалоги и бандлы — свои метки", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "resources",
    path_id: 5,
    dialogues: [{ speaker: "Zoey", text: "Hi there", rich_text: "" }],
  });
  addRow(scanner, {
    asset: "bundle_z_assets_all_abc",
    type: "MonoBehaviour",
    strings: { m_Name: "P" },
    raw_strings: ["line_0", "Hello there friend"],
  });
  addRow(scanner, { asset: "level0", fsm_strings: ["Ask about her Arm"] });

  const inv = scanner.finish().items;
  assert.deepEqual(
    inv.filter((i) => i.kind === "dlg" || i.kind === "bundle").map((i) => [i.text, i.src]),
    [
      ["Hi there", "dialog"],
      ["Hello there friend", "bundle"],
    ],
  );
  assert.deepEqual(
    inv.filter((i) => i.kind === "fsm").map((i) => [i.text, i.src]),
    [["Ask about her Arm", "field:fsm"]],
  );
});

test("isValidSrc: фиксированный список и параметры field/raw", () => {
  for (const ok of [
    "dialog",
    "bundle",
    "settings",
    "us",
    "global",
    "field:m_Name",
    "field:fsm",
    "raw:Texture2D",
  ]) {
    assert.equal(isValidSrc(ok), true, ok);
  }
  for (const bad of ["", "dialog:", "field:", "raw:", "field:1x", "raw:Two Words", "other"]) {
    assert.equal(isValidSrc(bad), false, bad);
  }
});

test("scanDump: метка есть у каждой строки инвентаря", async () => {
  const inv = await scanDump(FIXTURE);
  assert.ok(inv.items.length > 0);
  for (const item of inv.items) {
    assert.equal(isValidSrc(item.src), true, `${item.kind}: ${item.text}`);
  }
});

test("scanDump: отсутствующий дамп — понятная ошибка", async () => {
  await assert.rejects(scanDump(join(root, "no-such-dump")), /dump not found/);
});

test("scanDump: пустой каталог — пустой инвентарь, без падения", async () => {
  const empty = join(root, "empty-dump");
  mkdirSync(empty, { recursive: true });
  writeFileSync(join(empty, "level0.jsonl"), "", "utf8");

  const inv = await scanDump(empty);
  assert.deepEqual(inv.items, []);
  assert.deepEqual(inv.stats, { chunkFiles: 1, summaryFiles: 0 });
});

test("isUiString: нижняя граница 2, верхней нет", () => {
  const s51 = `${"a".repeat(25)} ${"b".repeat(25)}`;
  const long = "word ".repeat(400).trim() + ".";
  assert.equal(s51.length, 51);
  assert.equal(isUiString(s51), true, "длина не критерий: 51 символ — текст");
  assert.equal(isUiString(long), true, "и 2000 символов — текст");
  assert.equal(isUiString("a"), false);
  assert.equal(isUiString("Back"), true);
});

test("сбор: точки и идентификаторы не режут (LLM-триаж решит)", () => {
  // Сбор структурный: всё с буквами идёт в POT; что переводимо — решает
  // переводчик/LLM-триаж, а не регулярка.
  for (const text of [
    "Look for keys.",
    "Camera.Camera Move to Pussy",
    "Base Layer.New State",
    "Namespace.Field",
    "Song.theme",
    "Pinup_0.2_Ad - Furline",
    "Asuna.UI.TabMenu, Assembly-CSharp",
    "0.5 - Main Story - Buy Parts from Nova.MeetNova",
    ".APG",
    "You're disappointed.C",
    "Ooh, m.ASS.aGE chairs!",
  ]) {
    assert.equal(isUiString(text), true, text);
  }
});

test("сбор: состояния Animator/камеры идут в POT", () => {
  for (const text of [
    "Camera.Camera Move to Pussy",
    "Base Layer.Start Walk Down",
    "Idle.New State",
  ]) {
    assert.equal(isUiString(text), true, text);
  }
});

test("сбор: имена ассетов и файлов не режутся", () => {
  const desc = "Just an old pair of shorts to wear around my apartment.";
  assert.equal(isUiString(desc), true);
  for (const name of [
    "Sucking Noise - Very Wet Oral Vaginal Source Recording - 78 [008490]",
    "Assets/AssetPacks/NeonNights/Art/Pinups/Ad - Furline - 1.png",
    "Zoey_grabby_hands_1",
    "base_12 (3)",
  ]) {
    assert.equal(isUiString(name), true, name);
  }
  assert.equal(isUiString("Arm"), true);
  assert.equal(isUiString("Chapter"), true);
});

test("сбор: скобки не режут (эвристика technicalParens удалена)", () => {
  for (const text of [
    "Sporty Bra (Black)",
    "Dark Beanie (Furry)",
    "Zipper Hoodie (Up)",
    "Text (TMP)",
    "Boots (1)",
    "Andro 5 (Torso)",
    "Left Leg (pivot)",
    "Rim Width (world units)",
    "(Ah... )",
    "(Oh Jeez- Don't look down, Zoey...)",
    "Empty room - (0 / Room 202)",
  ]) {
    assert.equal(isUiString(text), true, text);
  }
});

test("сбор: отладочные сообщения не режутся", () => {
  for (const text of [
    "value must be set",
    "Don't get in our way.",
    "This is not what I wanted.",
    "The UI handles it.",
  ]) {
    assert.equal(isUiString(text), true, text);
  }
});

test("DumpScanner: доверенное вхождение поднимает метку, а не теряется", () => {
  // Регрессия 2026-11-27: `Lacey Panties (Black)` первым встречает Texture2D
  // (метка исключена политикой), и глобальный дедуп съедал второе вхождение —
  // название предмета выпадало из POT. Теперь метка поднимается до доверенной.
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "resources",
    type: "Texture2D",
    raw_strings: ["Lacey Panties (Black)", "resources.assets.resS"],
  });
  addRow(scanner, {
    asset: "resources",
    type: "MonoBehaviour",
    raw_strings: ["Apl_Zoey_Underwear_Lacey_Black_Bottom", "Lacey Panties (Black)", "Remove"],
  });
  const items = only(scanner.finish().items, "raw").filter(
    (i) => i.text === "Lacey Panties (Black)",
  );
  assert.deepEqual(
    items.map((i) => i.src),
    ["field:ItemName"],
  );
  // Обратный порядок даёт тот же результат — метка не зависит от обхода.
  const reverse = new DumpScanner();
  addRow(reverse, {
    asset: "resources",
    type: "MonoBehaviour",
    raw_strings: ["Apl_Zoey_Underwear_Lacey_Black_Bottom", "Lacey Panties (Black)", "Remove"],
  });
  addRow(reverse, {
    asset: "resources",
    type: "Texture2D",
    raw_strings: ["Lacey Panties (Black)", "resources.assets.resS"],
  });
  const reverseItems = only(reverse.finish().items, "raw").filter(
    (i) => i.text === "Lacey Panties (Black)",
  );
  assert.deepEqual(
    reverseItems.map((i) => i.src),
    ["field:ItemName"],
  );
});

test("DumpScanner: UI-поля strings.* читаются напрямую, без эвристик", () => {
  // Текст в типизированном поле — по определению текст игрока. Служебное
  // (одна буква, цифры) отсеиваем, Lorem ipsum больше не режем: PAX/QA решит.
  const desc = "Lio's stuck in some sort of sex machine. I've gotta get him out of there!";
  const lorem = "Lorem ipsum dolor sit amet, consecterur adipiscing elit";
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "bundle_lio_assets_all_x",
    type: "MonoBehaviour",
    strings: {
      Description: desc,
      DisplayName: "Tube",
      Name: "i",
      m_text: "0.2",
      UnlockHint: lorem,
    },
  });
  const items = only(scanner.finish().items, "raw");
  assert.deepEqual(
    items.map((i) => [i.text, i.src]),
    [
      [desc, "field:Description"],
      ["Tube", "field:DisplayName"],
      [lorem, "field:UnlockHint"],
    ],
  );
});

test("DumpScanner: UI-поле не дублируется, если строка уже пришла raw-сканом", () => {
  const desc = "Just an old pair of shorts to wear around my apartment.";
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "bundle_shorts_assets_all_x",
    type: "MonoBehaviour",
    strings: { Description: desc },
    raw_strings: [desc],
  });
  const items = only(scanner.finish().items, "raw").filter((i) => i.text === desc);
  assert.deepEqual(
    items.map((i) => i.src),
    ["field:Description"],
  );
});

test("DumpScanner: бандл — objName и {json} не реплики, маркеры остаются", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "bundle_y_assets_all_abc",
    strings: { m_Name: "Tiny" },
    raw_strings: [
      "line_0",
      "Where is the nearest train station, friend?",
      "Tiny",
      "line_1",
      '{"speaker":"X","text":"ignored"}',
      "line_2",
      "<color=#fff>Rich text line with markup here</color>",
      "Zoey",
    ],
  });

  const items = only(scanner.finish().items, "bundle");
  // m_Name (`Tiny`) и JSON не становятся репликами; маркеры `line_X` идут
  // в POT и помечаются `skip-prefix` (BUG-0014: сбор ничего не выбрасывает).
  assert.deepEqual(
    items.map((i) => [i.text, i.speaker, i.richText]),
    [
      ["Where is the nearest train station, friend?", "", ""],
      [
        "Rich text line with markup here",
        "Zoey",
        "<color=#fff>Rich text line with markup here</color>",
      ],
    ],
  );
  assert.equal(
    items.some((i) => i.text === "Tiny" || i.text.includes('"speaker"')),
    false,
  );
});

test("DumpScanner: доверенные поля и имена ассетов идут в POT", () => {
  // Описания одежды/подсказки галереи — предложения; имена ассетов больше не
  // режет сбор: их помечает политика (`assetName`).
  const desc = "Just an old pair of shorts to wear around my apartment.";
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "bundle_shorts_assets_all_x",
    type: "MonoBehaviour",
    strings: { Description: desc },
    raw_strings: [desc],
  });
  const noise = "Sucking Noise - Very Wet Oral Vaginal Source Recording - 78 [008490]";
  addRow(scanner, { asset: "level1", type: "TextAsset", raw_strings: [noise] });

  const items = only(scanner.finish().items, "raw");
  assert.deepEqual(
    items.map((i) => [i.text, i.src]),
    [
      [desc, "field:Description"],
      [noise, "raw:TextAsset"],
    ],
  );
});

test("isUiString: trusted-флаг снимает эвристики длины, скобок и тегов", () => {
  const desc = "Business up top, party down below. Part of the Hi-Thread casual set.";
  assert.equal(isUiString(desc), true, "после сужения 2026-11-27 проза >50 проходит и так");
  assert.equal(isUiString(desc, true), true);
  assert.equal(isUiString("Have a close look at Rosies breasts.", true), true);
  // Скобки/угловые скобки в описании — обычная пунктуация, не разметка.
  assert.equal(isUiString("Found in M31 over the entrance area (north lift).", true), true);
});

test("DumpScanner: название предмета после `Apl_<id>` не режется скобками", () => {
  // База предметов: имя стоит сразу за своим id. Правило структурное, поэтому
  // «Sporty Bra (Black)» снимается как доверенная строка, а не как «похоже на имя».
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "resources",
    type: "MonoBehaviour",
    raw_strings: ["Apl_Zoey_Underwear_Sporty_Black_Top", "Sporty Bra (Black)", "Use"],
  });
  const items = only(scanner.finish().items, "raw");
  const name = items.find((i) => i.text === "Sporty Bra (Black)");
  assert.ok(name, "название предмета обязано попасть в инвентарь");
  assert.equal(name.src, "field:ItemName");
  // Технический суффикс теперь тоже в инвентаре (пометка `assetName`).
  scanner.addChunkRow(
    { asset: "level1", type: "TextAsset", raw_strings: ["Some label (TMP)"] },
    "{}",
  );
  const after = only(scanner.finish().items, "raw").filter((i) => i.text === "Some label (TMP)");
  assert.equal(after.length, 1);
});

test("BUG-0014: однословные UI-лейблы Arm/Chapter не теряются (ранг провенанса)", () => {
  // Реальный дамп: `Arm` и `Chapter` первыми попадают в GameObject/MonoScript
  // (метки исключены политикой), а настоящий `MonoBehaviour` идёт позже.
  // Глобальный дедуп оставлял ассетную метку — строка выпадала из POT.
  const scanner = new DumpScanner();
  addRow(scanner, { asset: "globalgamemanagers", type: "MonoScript", raw_strings: ["Arm"] });
  addRow(scanner, { asset: "resources", type: "GameObject", raw_strings: ["Chapter"] });
  addRow(scanner, {
    asset: "resources",
    type: "MonoBehaviour",
    error: "read_failed",
    raw_strings: ["Jaime Arm Inspection", "Arm", "^gG@"],
  });
  addRow(scanner, { asset: "resources", type: "MonoBehaviour", raw_strings: ["Chapter"] });

  const raw = only(scanner.finish().items, "raw");
  assert.deepEqual(
    raw.filter((i) => i.text === "Arm").map((i) => [i.text, i.src]),
    [["Arm", "raw:MonoBehaviour"]],
  );
  assert.deepEqual(
    raw.filter((i) => i.text === "Chapter").map((i) => [i.text, i.src]),
    [["Chapter", "raw:MonoBehaviour"]],
  );
  // Обратный порядок даёт тот же результат: ранг побеждает независимо от обхода.
  const reverse = new DumpScanner();
  addRow(reverse, {
    asset: "resources",
    type: "MonoBehaviour",
    raw_strings: ["Chapter", "Arm"],
  });
  addRow(reverse, { asset: "resources", type: "GameObject", raw_strings: ["Arm", "Chapter"] });
  assert.deepEqual(
    only(reverse.finish().items, "raw").map((i) => [i.text, i.src]),
    [
      ["Chapter", "raw:MonoBehaviour"],
      ["Arm", "raw:MonoBehaviour"],
    ],
  );
});

test("BUG-0014: однословные лейблы Arm/Chapter/Log собираются", () => {
  // Решение владельца 2026-11-28: сбор берёт любую строку с буквой, включая
  // однословные подписи (`Arm`, `Chapter`, `Log`). «Мусор» помечает политика.
  for (const text of ["Chapter", "Arm", "Skip", "Log"]) {
    assert.equal(isUiString(text), true, text);
  }
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "level0",
    type: "MonoBehaviour",
    raw_strings: ["line_0", "Log", "line_1", "Chapter"],
  });
  const inv = scanner.finish();
  assert.ok(only(inv.items, "bundle").some((i) => i.text === "Log"));
  assert.ok(only(inv.items, "bundle").some((i) => i.text === "Chapter"));
  assert.ok(only(inv.items, "raw").some((i) => i.text === "Chapter"));
});

test("BUG-0014: не-бандловый PlayMaker-клип и ремарка `as in`", () => {
  // sharedassets3: rich-реплика в клипе не-бандлового ассета. raw-скан режет
  // её по `<`/`>`, поэтому клип обязан читать любой ассет с `line_`.
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "sharedassets3",
    type: "MonoBehaviour",
    error: "read_failed",
    raw_strings: [
      "Femboy17_Talk 1",
      "line_0",
      "No.. No... Hmm... No...",
      "Bunnyboy",
      "line_1",
      "line_1",
      "<i>(I wonder what he's reading on his phone.. )</i>",
      "line_3",
      "line_3",
      'as in acknowleging its about sex. Like "right..."',
      "<i>(Ah... )</i>",
      "expressions/embarrassed",
    ],
  });
  const inv = scanner.finish();
  const bundle = only(inv.items, "bundle");
  const ah = bundle.find((i) => i.text === "(Ah... )");
  assert.ok(ah, `реплика обязана попасть в инвентарь: ${JSON.stringify(bundle)}`);
  assert.equal(ah.richText, "<i>(Ah... )</i>");
  assert.equal(ah.source, "sharedassets3");
  // В сценовом ассете `line_X` — переменные PlayMaker: соседняя строка это
  // имя переменной/пресета, а не спикер. Текст собираем, персонажа не врём.
  assert.equal(ah.speaker, "", "спикер в не-бандловом клипе не придумывается");
  assert.equal(
    bundle.some((i) => i.speaker === "Bunnyboy"),
    false,
    "Bunnyboy из не-бандлового клипа не должен стать спикером",
  );
  // Ремарка тоже в инвентаре (сбор ничего не выбрасывает), но политика её
  // помечает — перевод на неё не тратится.
  const note = bundle.find((i) => i.text.startsWith("as in "));
  assert.ok(note, "ремарка остаётся в инвентаре");
  assert.equal(
    skipConditionMatches("stageDirection", { msgid: note.text, rich: "" }),
    true,
    "политика обязана пометить ремарку",
  );
  // Заголовок клипа до первого `line_` — не реплика (у read_failed нет m_Name).
  assert.equal(
    bundle.some((i) => i.text === "Femboy17_Talk 1"),
    false,
  );
});

test("BUG-0014: rich UI-лейбл из raw_strings идёт в POT без тегов", () => {
  const scanner = new DumpScanner();
  addRow(scanner, {
    asset: "level17",
    type: "MonoBehaviour",
    error: "read_failed",
    raw_strings: ["<b>Outro Song</b>", "<b>Supporting Artists</b>"],
  });
  const raw = only(scanner.finish().items, "raw");
  assert.deepEqual(
    raw.map((i) => [i.text, i.richText]),
    [
      ["Outro Song", "<b>Outro Song</b>"],
      ["Supporting Artists", "<b>Supporting Artists</b>"],
    ],
  );
  // Авторские кавычки — не TMP-теги: ключ остаётся как есть (и тоже в POT).
  addRow(scanner, {
    asset: "level18",
    type: "MonoBehaviour",
    raw_strings: ["<< Selection confirmed. >>"],
  });
  assert.equal(
    only(scanner.finish().items, "raw").some((i) => i.text === "<< Selection confirmed. >>"),
    true,
  );
});

test("BUG-0014: скобки не режут сбор (мысли и техника — в POT)", () => {
  for (const text of [
    "(Oh Jeez- Don't look down, Zoey...)",
    "(Ah... )",
    "Empty room - (0 / Room 202)",
    "Text (TMP)",
    "Camera (v1.2)",
    "Path (Assets/art.png)",
  ]) {
    assert.equal(isUiString(text), true, text);
  }
});

test("BUG-0039: метка «(Optional)» — задача, а не ремарка", () => {
  for (const task of [
    "(Optional) Ask a friend for a picture of their boobs.",
    "(Optional) Show the dealer your boobs.",
    "(Optional) Take a picture of the andro woman's boobs.",
    "(Optional) Use a Slutbox to distract the Enforcers",
    "(Optional) Wait for the Enforcers to leave",
  ]) {
    assert.equal(isStageDirection(task), false, task);
    assert.equal(skipConditionMatches("stageDirection", { msgid: task, rich: "" }), false, task);
  }
  // Настоящие ремарки и мусор группы — по-прежнему skip.
  for (const note of [
    "(cut) fade to black",
    "note: cut the reaction, it reads long",
    "TODO: DO SOMETHING SMARTER HERE",
    'as in acknowleging its about sex. Like "right..."',
  ]) {
    assert.equal(isStageDirection(note), true, note);
    assert.equal(skipConditionMatches("stageDirection", { msgid: note, rich: "" }), true, note);
  }
  // Голый маркер — ремарка; скобки сами по себе (мысль/наррация) — текст игрока.
  assert.equal(isStageDirection("(optional)"), true);
  assert.equal(isStageDirection("(She sighs.)"), false);
});
