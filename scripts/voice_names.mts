/**
 * voice_names.mts — имя файла озвучки TCNN: `{en12}-{state6}--{variant}.opus`.
 *
 *  en12    — base32(md5(английский оригинал)[:8])[:12]              «какая это реплика», 60 бит
 *  state6  — base32(md5(канонический JSON {emotion, text})[:4])[:6]  «что произносится», 30 бит
 *  variant — имя голоса/рефа как есть (Zoey, Narrator, Zoey_B)
 *
 * Схема портирована из TSSR (`docs/voice-naming.md`), отличается только
 * разделителем перед голосом: здесь `--` вместо пробела (решение владельца
 * 2026-11-26 — читаемее и не ломается в шеллах). Хвост-вариант может содержать
 * пробелы и дефисы: два фиксированных хэша спереди делают разбор однозначным.
 *
 * Алфавит — base32 RFC4648 (A-Z2-7), только верхний регистр: имена
 * регистронезависимо безопасны на Windows/macOS.
 *
 * Зачем два хэша: `en12` находит файл по оригиналу (язык-независимо), `state6`
 * ловит устаревание — правка перевода `po/<lang>.po` или тона `#. emotion:`
 * меняет имя, старый звук не выдаёт себя за новый.
 *
 * Длины унаследованы с замерами TSSR: en12 — 0 коллизий на 67 365 текстах
 * (ёмкость 1,5 млн при «1 на миллион»); state6 — 1 к 10 000 «молча устаревших»
 * при 64 972 реальных правках перевода.
 */
import { createHash } from "node:crypto";

/** Разделитель между хэшами; перед вариантом — двойной дефис (см. шапку). */
export const NAME_SEP = "-";
export const VARIANT_SEP = "--";
export const EN_HASH_LEN = 12;
export const STATE_HASH_LEN = 6;
export const VOICE_EXT = "opus";

/** Алфавит base32 RFC4648. */
export const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const md5 = (s: string): Buffer => createHash("md5").update(s, "utf8").digest();

/**
 * Первые `chars` символов base32 RFC4648 от начала буфера (биты старшими вперёд).
 * Свой 15-строчный кодировщик: `Buffer` base32 не умеет, а тянуть зависимость
 * ради имени файла — лишнее.
 */
const base32 = (buf: Buffer, chars: number): string => {
  let out = "";
  let acc = 0;
  let bits = 0;
  for (const byte of buf) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < chars) {
      out += BASE32_ALPHABET[(acc >> (bits - 5)) & 31];
      bits -= 5;
    }
    if (out.length >= chars) break;
  }
  return out;
};

/** Хэш реплики: от английского оригинала (60 бит). */
export const enHash = (en: string): string => base32(md5(en).subarray(0, 8), EN_HASH_LEN);

/**
 * Текст, который реально читает голос: NFC, без разметки `{…}`/`[…]`, без
 * маркеров мыслей `( )`, кавычек и тильды `~` (замер 2026-11-26: со скобками
 * Vox стабильно обрывает фразу — raw короче clean в 1,1–3,4 раза на 10/10
 * строках; тильда даёт разброс до 26 с на короткой фразе).
 *
 * Паузы сохраняем: `...`, `—`, `.`/`!`/`?` остаются. Повторы `!!`/`??`
 * схлопываются. Косметика po (пробелы, кавычки) не должна вызывать переозвучку,
 * поэтому хэшируется ИМЕННО этот текст.
 */
export const ttsText = (raw: string): string =>
  raw
    .normalize("NFC")
    .replace(/\{[^}]*\}/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/[()]/g, "")
    .replace(/[«»"]/g, "")
    .replace(/~/g, "")
    .replace(/([!?])\1+/g, "$1")
    .replace(/\s+([,.!?;:…])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s—–\-,;:]+/, "")
    .trim();

/** Канонический JSON аудио-идентичности: ключи по алфавиту, без пробелов. */
export const audioIdentity = (text: string, emotion?: string | null): Record<string, string> => ({
  emotion: emotion ?? "",
  text,
});

/** Каноническая строка (то, что хэшируется). */
export const canonicalIdentity = (json: Record<string, string>): string =>
  `{${Object.keys(json)
    .toSorted()
    .map((k) => `${JSON.stringify(k)}:${JSON.stringify(json[k])}`)
    .join(",")}}`;

/** Хэш состояния: «что произносится» — очищенный текст + тон (30 бит). */
export const stateHash = (spoken: string, emotion?: string | null): string =>
  base32(
    md5(canonicalIdentity(audioIdentity(ttsText(spoken), emotion))).subarray(0, 4),
    STATE_HASH_LEN,
  );

// -------------------------------------------------------------- санитайз ---

/** Запрещённые в именах Windows символы. */
const FORBIDDEN = /[<>:"/\\|?*]/g;

/** Управляющие символы (U+0000–U+001F, U+007F) в имени файла недопустимы. */
const stripControl = (s: string): string =>
  [...s]
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join("");

/**
 * Безопасное имя голоса: без запрещённых символов, без точек/пробелов по краям
 * (Windows их молча отбрасывает — имя разошлось бы). Пробелы и дефисы внутри
 * разрешены: вариант стоит последним за `--`.
 */
export const sanitizeVariant = (variant: string): string =>
  stripControl(variant)
    .replace(FORBIDDEN, "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");

/** Максимальная длина варианта: имя целиком не должно упираться в MAX_PATH. */
export const MAX_VARIANT = 40;

export interface VoiceNameParts {
  /** EN-оригинал (msgid в POT). */
  en: string;
  /** Имя голоса/рефа. */
  variant: string;
  /** Текст, который произносится (msgstr языка). */
  spoken: string;
  /** Тон из `#. emotion:` (в TCNN есть у всех озвучиваемых строк). */
  emotion?: string | null;
}

/** Базовое имя без расширения (генератору нужен .opus, аудиту — оба). */
export const voiceBase = ({ en, variant, spoken, emotion }: VoiceNameParts): string => {
  if (!en.trim()) throw new Error("пустой английский оригинал");
  if (!ttsText(spoken)) throw new Error("пустой текст озвучки (непереведённая строка?)");
  const v = sanitizeVariant(variant);
  if (!v) throw new Error("пустое имя голоса после очистки");
  if (v.length > MAX_VARIANT) throw new Error(`имя голоса длиннее ${MAX_VARIANT}: ${v.length}`);
  return `${enHash(en)}${NAME_SEP}${stateHash(spoken, emotion)}${VARIANT_SEP}${v}`;
};

/** Полное имя файла озвучки. */
export const voiceFileName = (parts: VoiceNameParts): string => `${voiceBase(parts)}.${VOICE_EXT}`;

// ---------------------------------------------------------------- разбор ---

export interface ParsedVoiceName {
  en: string;
  state: string;
  variant: string;
}

/**
 * Разбор однозначен: фиксированный en12, `-`, фиксированный state6, `--`,
 * остальное — вариант (может содержать пробелы и дефисы).
 */
const VOICE_RE = new RegExp(
  `^([A-Z2-7]{${EN_HASH_LEN}})${NAME_SEP}([A-Z2-7]{${STATE_HASH_LEN}})${VARIANT_SEP}(.+)\\.(?:opus|wav)$`,
);

/** Разобрать имя схемы TCNN. null — чужой/битый формат. */
export const parseVoiceName = (name: string): ParsedVoiceName | null => {
  const m = VOICE_RE.exec(name);
  if (!m) return null;
  return { en: m[1]!, state: m[2]!, variant: m[3]! };
};

/** Имя по контракту — единственное, что игра/аудит считают озвучкой. */
export const isCorpusName = (name: string): boolean => parseVoiceName(name) !== null;

/**
 * Почему файл устарел: `null` — актуален. «Чужой голос» — это другой вариант
 * (A/B), отдельная причина, чтобы чистка не снесла живой дубль.
 */
export const staleReason = (
  name: string,
  expected: { variant: string; state: string },
): "format" | "state" | "variant" | null => {
  const parsed = parseVoiceName(name);
  if (!parsed) return "format";
  if (parsed.variant !== sanitizeVariant(expected.variant)) return "variant";
  if (parsed.state !== expected.state) return "state";
  return null;
};

/** Устарел ли файл по состоянию (перевод/тон). Чужой голос не считается. */
export const isStale = (name: string, expected: { variant: string; state: string }): boolean => {
  const reason = staleReason(name, expected);
  return reason === "format" || reason === "state";
};
