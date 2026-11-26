/**
 * voice_names.test.mts — гарды схемы имени `{en12}-{state6}--{variant}.opus`.
 *
 * base32 проверяется ВТОРОЙ реализацией (строка битов + срез по 5) — иначе тест
 * доказывал бы только «код равен сам себе». Плюс реальный корпус POT: у 18 445
 * разных текстов не должно быть ни одной коллизии en12.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { parsePo } from "../.opencode/skills/extract-text/scripts/po_file.mts";
import {
  enHash,
  isStale,
  parseVoiceName,
  sanitizeVariant,
  stateHash,
  ttsText,
  voiceFileName,
} from "./voice_names.mts";

/** Независимая base32-реализация: битовая строка → срез по 5 бит. */
function refBase32(input: Buffer, chars: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const byte of input) bits += byte.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i + 5 <= bits.length && out.length < chars; i += 5) {
    out += alphabet[Number.parseInt(bits.slice(i, i + 5), 2)];
  }
  return out;
}

const md5 = (s: string): Buffer => createHash("md5").update(s, "utf8").digest();

test("enHash: 12 символов base32 от md5 (паритет с независимой реализацией)", () => {
  for (const en of [
    "Welcome back, Sarah.",
    '"COCK", hmm. Let\'s see.',
    "Ah-! Ahh! Hurry, Zoey!",
    "...",
  ]) {
    assert.equal(enHash(en), refBase32(md5(en).subarray(0, 8), 12), en);
  }
});

test("stateHash: канон {emotion,text}, ключи по алфавиту, текст нормализован", () => {
  const spoken = "  {i}Привет[имя] ,   мир.  ";
  assert.equal(ttsText(spoken), "Привет, мир.");
  const canonical = JSON.stringify({ emotion: "Quietly observing", text: "Привет, мир." });
  assert.equal(stateHash(spoken, "Quietly observing"), refBase32(md5(canonical).subarray(0, 4), 6));
  // Тон — часть идентичности: другой тон = другое состояние.
  assert.notEqual(stateHash(spoken, "Quietly observing"), stateHash(spoken, "Softly amused"));
  // Нет тона и пустой тон — одно состояние.
  assert.equal(stateHash(spoken), stateHash(spoken, ""));
});

test("voiceFileName: {en12}-{state6}--{variant}.opus, без пробелов в хэшах", () => {
  const name = voiceFileName({
    en: "Welcome back, Sarah.",
    variant: "King Orwell Rose",
    spoken: "С возвращением, Сара.",
    emotion: "Warmly greeting",
  });
  assert.match(name, /^[A-Z2-7]{12}-[A-Z2-7]{6}--King Orwell Rose\.opus$/);
  assert.ok(name.includes("--"), "двойной дефис перед голосом");
});

test("parseVoiceName: round-trip, пробелы/дефисы в варианте, чужой формат — null", () => {
  const name = voiceFileName({ en: "Hi.", variant: "Zoey_B", spoken: "Привет." });
  assert.deepEqual(parseVoiceName(name), {
    en: enHash("Hi."),
    state: stateHash("Привет."),
    variant: "Zoey_B",
  });
  const spaced = voiceFileName({ en: "Hi.", variant: "King Orwell Rose", spoken: "Привет." });
  assert.equal(parseVoiceName(spaced)?.variant, "King Orwell Rose");
  // Старая схема TSSR (пробел) и hex-схема — не наши имена.
  assert.equal(parseVoiceName(`${enHash("Hi.")}-${stateHash("Привет.")} Narrator.opus`), null);
  assert.equal(parseVoiceName("0123456789abcdef__deadbeef__Zoey.opus"), null);
  assert.equal(parseVoiceName("random.opus"), null);
});

test("voiceBase: пустой оригинал/перевод — ошибка, вариант санитайзится", () => {
  assert.throws(() => voiceFileName({ en: "   ", variant: "Zoey", spoken: "Привет." }));
  assert.throws(() => voiceFileName({ en: "Hi.", variant: "Zoey", spoken: "  {i} " }));
  assert.throws(() => voiceFileName({ en: "Hi.", variant: "   ", spoken: "Привет." }));
  assert.equal(sanitizeVariant('Zoey: "B"|?*'), "Zoey B");
  assert.equal(sanitizeVariant(" .Zoey. "), "Zoey");
});

test("isStale: смена тона/перевода = stale, чужой вариант — нет", () => {
  const en = "Welcome back, Sarah.";
  const fresh = voiceFileName({
    en,
    variant: "Zoey",
    spoken: "С возвращением, Сара.",
    emotion: "Warmly greeting",
  });
  assert.equal(
    isStale(fresh, {
      variant: "Zoey",
      state: stateHash("С возвращением, Сара.", "Warmly greeting"),
    }),
    false,
  );
  assert.equal(
    isStale(fresh, { variant: "Zoey", state: stateHash("С возвращением, Сара.", "Flatly") }),
    true,
  );
  assert.equal(
    isStale(fresh, {
      variant: "Zoey_B",
      state: stateHash("С возвращением, Сара.", "Warmly greeting"),
    }),
    false,
  );
});

test("корпус POT: у 18 445 текстов нет коллизий en12", () => {
  const entries = parsePo(readFileSync("po/template.pot", "utf8"));
  const byHash = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.msgid || entry.msgid === "") continue;
    const hash = enHash(entry.msgid);
    const seen = byHash.get(hash);
    if (seen !== undefined && seen !== entry.msgid) {
      assert.fail(
        `коллизия en12: ${JSON.stringify(seen)} и ${JSON.stringify(entry.msgid)} -> ${hash}`,
      );
    }
    byHash.set(hash, entry.msgid);
  }
  assert.ok(byHash.size > 18_000, `проверено текстов: ${byHash.size}`);
});

test("ttsText: границы очистки — скобки, плейсхолдеры, кавычки, тильда", () => {
  // Скобки мыслей не читаются (Vox обрывает фразу); слова остаются.
  assert.equal(ttsText("(205? Погоди.. Это же комната!)"), "205? Погоди.. Это же комната!");
  assert.equal(ttsText("((вложенные))"), "вложенные");
  assert.equal(ttsText("непарная (скобка"), "непарная скобка");
  // Плейсхолдеры и теги вырезаются целиком.
  assert.equal(ttsText("[PATIENT] будет здоров"), "будет здоров");
  assert.equal(ttsText("{i}Привет{/i}"), "Привет");
  // Кавычки и тильда — маркеры, не звук.
  assert.equal(ttsText("«ХЕР», хм. Посмотрим."), "ХЕР, хм. Посмотрим.");
  assert.equal(ttsText("Ффф~! Ох~ Не останавливайся~"), "Ффф! Ох Не останавливайся");
});

test("ttsText: паузы сохраняются, повторы схлопываются, идемпотентность", () => {
  assert.equal(ttsText("Да... — нет!!!"), "Да... — нет!");
  assert.equal(ttsText("Что?! Серьёзно???"), "Что?! Серьёзно?");
  assert.equal(ttsText("— Ты собирался это сказать."), "Ты собирался это сказать.");
  const clean = "Привет, мир. Как дела?";
  assert.equal(ttsText(clean), clean);
  assert.equal(ttsText(ttsText("(((Тест)))")), "Тест");
});

test("ttsText: пустой после очистки — сигнал «озвучивать нечего»", () => {
  assert.equal(ttsText("( )"), "");
  assert.equal(ttsText("[PATIENT]"), "");
  assert.throws(() => voiceFileName({ en: "Hi.", variant: "Zoey", spoken: "( )" }));
  assert.throws(() => voiceFileName({ en: "Hi.", variant: "Zoey", spoken: "[PATIENT]" }));
});
