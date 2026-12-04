//! rawscan.rs — сканеры «сырых» байтов Unity-объектов и файлов.
//!
//! Байтовый уровень: строки ищутся прямо в байтах, без разбора типов.
//! Поведение скопировано поштучно с `rawscan.mts` (а тот — с Python-эталона):
//! те же границы, тот же порядок, те же причуды (например, `\n` внутри
//! JSON-строки становится буквой `n` — так делает эталон).
//!
//! Семантика («это UI-текст?», приоритеты, дедуп между ассетами) сюда НЕ
//! входит: её делает TS поверх готовых фактов.

use std::collections::HashSet;

/// Максимальная длина строки в дампе (обрезка как `py_slice`).
pub const MAX_STRING_LEN: usize = 500;
/// Минимальная длина raw-строки.
pub const MIN_RAW_LEN: usize = 3;

/// Python-пробел для `str.strip()` (Unicode White_Space + \x1c-\x1f).
fn is_py_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n'
            | '\u{0b}'
            | '\u{0c}'
            | '\r'
            | ' '
            | '\u{1c}'..='\u{1f}'
            | '\u{85}'
            | '\u{a0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200a}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202f}'
            | '\u{205f}'
            | '\u{3000}'
    )
}

/// `str.strip()` без аргументов.
pub fn py_strip(text: &str) -> &str {
    text.trim_matches(is_py_space)
}

/// Python-срез `s[:n]` — по code points.
pub fn py_slice(text: &str, n: usize) -> &str {
    match text.char_indices().nth(n) {
        Some((index, _)) => &text[..index],
        None => text,
    }
}

/// `bytes.decode("ascii", errors="replace")` — байты >127 становятся U+FFFD.
pub fn decode_ascii_replace(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| if *b <= 0x7f { *b as char } else { '\u{fffd}' })
        .collect()
}

/// Python `str.isalnum()` для строки после `decode_ascii_replace`
/// (алфавит ASCII + U+FFFD, который не альфа и не цифра).
fn py_is_alnum(text: &str) -> bool {
    !text.is_empty() && text.chars().all(|c| c.is_ascii_alphanumeric())
}

/// Номер первой позиции `needle` в `haystack`, начиная с `from`.
fn index_of(haystack: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    let last = haystack.len() - needle.len();
    let mut i = from;
    while i <= last {
        if haystack[i] == needle[0] && &haystack[i..i + needle.len()] == needle {
            return Some(i);
        }
        i += 1;
    }
    None
}

// ---------------------------------------------------------------- scan_raw_strings

/// Одна найденная raw-строка (`offset/text/flags/letters` в эталоне).
#[derive(Debug, Clone, PartialEq)]
pub struct RawString {
    pub offset: usize,
    pub text: String,
    pub letters: usize,
}

/// Сколько ASCII-букв в строке (Python `sum(c.isalpha())`).
fn ascii_letters(text: &str) -> usize {
    text.bytes().filter(|b| b.is_ascii_alphabetic()).count()
}

/// Типографская пунктуация в тексте игры (UTF-8) и её вид в дампе.
///
/// 2026-12-03 (BUG-0033): автор набирал часть реплик «умными» кавычками:
/// `(C’mon Zoey…)`, `…I’m keeping the tip`, `Don’t fuck it up`. Раньше скан
/// рвал печатный run на не-ASCII байте, и голова фразы (`(C`, `I`, `…`) терялась
/// (или уезжала в отдельный фрагмент) — в POT попадал обрезанный ключ, а
/// рантайм искал полный. Поэтому такие знаки считаем ЧАСТЬЮ текста:
///
/// - `’‘‚‛` → `'` (рантайм делает то же в `NormalizeQuotes`, ключи POT — прямые);
/// - `“”` → `"`;
/// - `…` остаётся `…`: рантайм его НЕ нормализует, а ищет точную строку игры,
///   поэтому ключ обязан содержать этот же символ (иначе промах).
fn text_punctuation(bytes: &[u8], at: usize) -> Option<(char, usize)> {
    if at + 2 < bytes.len() && bytes[at] == 0xe2 && bytes[at + 1] == 0x80 {
        match bytes[at + 2] {
            0x98..=0x9b => return Some(('\'', 3)),
            0x9c | 0x9d => return Some(('"', 3)),
            0xa6 => return Some(('…', 3)),
            _ => return None,
        }
    }
    None
}

/// Комбинирующий символ «зачёркивания» в глитч-репликах (U+0334–U+0338).
///
/// 2026-12-04 (CLASS-2): у AI-девушки Яна (`Chapter3.2 Free Lio`) реплики
/// набраны с U+0334–U+0338 поверх букв. Раньше скан рвал run на каждом таком
/// символе, и от реплики оставались односимвольные обрывки, которые отсекал
/// порог длины, — в POT строка не попадала. Разрешаем ТОЛЬКО эти пять знаков
/// (UTF-8 `CC B4…B8`) и копируем их БЕЗ нормализации: рантайм ищет точную
/// строку игры, а `DX-marks` рисует ровно этот набор. Остальные комбинирующие
/// (U+0300–0333 и пр.) остаются бинарным шумом.
fn combining_mark(bytes: &[u8], at: usize) -> Option<usize> {
    if at + 1 < bytes.len() && bytes[at] == 0xcc && (0xb4..=0xb8).contains(&bytes[at + 1]) {
        return Some(2);
    }
    None
}

/// Максимальная длина строки, которую принимаем из int32-префикса.
///
/// Реальные строки игры короче (дамп режет текст на 500 символах, самые длинные
/// реплики — сотни байт). Порог нужен только как защита от случайного int в
/// бинарных данных.
const MAX_PREFIX_LEN: usize = 65_536;

/// Максимальный «выход за строку» из-за печатных байт следующего поля.
const MAX_TAIL_BYTES: usize = 4;

/// Длина Unity-строки по int32-префиксу непосредственно перед `start`.
///
/// Unity пишет строку как `int32 length` + UTF-8 байты (без терминатора),
/// поэтому префикс — единственный надёжный источник границы. `None`, если
/// перед `start` нет правдоподобной длины (обычный бинарный run).
fn string_prefix_len(raw: &[u8], start: usize) -> Option<usize> {
    if start < 4 {
        return None;
    }
    let len = u32::from_le_bytes([
        raw[start - 4],
        raw[start - 3],
        raw[start - 2],
        raw[start - 1],
    ]) as usize;
    if len == 0 || len >= MAX_PREFIX_LEN {
        return None;
    }
    Some(len)
}

/// Собрать печатный прогон с `start`; `max_raw` — предел в СЫРЫХ байтах.
///
/// Типографская пунктуация занимает 3 сырых байта, но 1–3 байта в `buf`
/// (`’` → `'`), поэтому границу считаем по `raw`, а не по `buf`.
/// `allow_marks` — считать ли комбинирующие U+0334–U+0338 частью текста;
/// вызывающий включает их только внутри настоящей Unity-строки.
fn collect_run(
    raw: &[u8],
    start: usize,
    max_raw: Option<usize>,
    allow_marks: bool,
) -> (Vec<u8>, usize) {
    let mut buf: Vec<u8> = Vec::new();
    let mut i = start;
    while i < raw.len() {
        if let Some(limit) = max_raw {
            if i - start >= limit {
                break;
            }
        }
        if (32..=126).contains(&raw[i]) {
            buf.push(raw[i]);
            i += 1;
            continue;
        }
        if let Some((ch, len)) = text_punctuation(raw, i) {
            if let Some(limit) = max_raw {
                if i - start + len > limit {
                    break;
                }
            }
            let mut utf8 = [0u8; 4];
            buf.extend_from_slice(ch.encode_utf8(&mut utf8).as_bytes());
            i += len;
            continue;
        }
        if allow_marks && i > start {
            if let Some(len) = combining_mark(raw, i) {
                if let Some(limit) = max_raw {
                    if i - start + len > limit {
                        break;
                    }
                }
                // Байты комбинирующего копируем как есть (без нормализации).
                buf.extend_from_slice(&raw[i..i + len]);
                i += len;
                continue;
            }
        }
        break;
    }
    (buf, i)
}

/// Настоящая Unity-строка: `int32 len` перед run'ом совпадает с его границей.
///
/// Нужна как гейт для комбинирующих знаков: в тексте игры они стоят только
/// внутри Unity-строк (`int32 len` + ровно `len` байт), а в бинарных прогонах
/// (`W̷O` из меша, `Aff` из Transform) те же байты случайны. Хвост ≤4 байт —
/// печатные байты следующего поля (BUG-0045), он тоже допустим.
fn run_is_unity_string(raw: &[u8], start: usize, full_end: usize) -> bool {
    let Some(prefix) = string_prefix_len(raw, start) else {
        return false;
    };
    let raw_len = full_end - start;
    if prefix > raw_len || raw_len - prefix > MAX_TAIL_BYTES {
        return false;
    }
    let (trimmed, trimmed_end) = collect_run(raw, start, Some(prefix), true);
    trimmed_end == start + prefix && !trimmed.is_empty()
}

/// Найти печатные строки: ≥3 символа и ≥2 буквы.
///
/// Печатное — ASCII 32..=126 плюс типографская пунктуация (`text_punctuation`);
/// она не рвёт run, иначе терялись головы реплик (BUG-0033). Комбинирующие
/// U+0334–U+0338 — тоже часть текста, но только в настоящей Unity-строке
/// (`run_is_unity_string`), иначе они склеивали бы бинарный шум (CLASS-2).
///
/// Граница строки (BUG-0045): Unity-строка = `int32 len` + ровно `len` байт,
/// дальше — следующее поле фиксированного размера. Печатные байты следующего поля (младший
/// байт его `int32`, например `0x7A`='z' у длины 122) приклеивались к строке,
/// и в POT уезжал ключ-мусор («An Arousing Taskz», «The Cougar's Denp»).
/// Поэтому, если перед run'ом стоит правдоподобная длина и она короче прогона
/// (хвост ≤4 байта), обрезаем строку ровно до `len` сырых байт.
pub fn scan_raw_strings(raw: &[u8], base_offset: usize) -> Vec<RawString> {
    let mut results = Vec::new();
    let mut i = 0usize;
    while i < raw.len() {
        let start = i;
        let (mut buf, mut full_end) = collect_run(raw, start, None, true);
        // Комбинирующие допустимы только внутри настоящей Unity-строки; в
        // случайном бинарном прогоне они по-прежнему рвут run (CLASS-2).
        if buf.contains(&0xcc) && !run_is_unity_string(raw, start, full_end) {
            let (plain, plain_end) = collect_run(raw, start, None, false);
            if plain.is_empty() {
                i = start + 1;
                continue;
            }
            buf = plain;
            full_end = plain_end;
        }
        if buf.is_empty() {
            i += 1;
            continue;
        }
        if let Some(prefix) = string_prefix_len(raw, start) {
            let raw_len = full_end - start;
            if prefix < raw_len && raw_len - prefix <= MAX_TAIL_BYTES {
                let (trimmed, trimmed_end) = collect_run(raw, start, Some(prefix), true);
                // Обрезаем только если префикс лёг точно на границу байтов
                // (иначе это не длина строки, а совпадение).
                if trimmed_end == start + prefix && !trimmed.is_empty() {
                    buf = trimmed;
                }
            }
        }
        let run = String::from_utf8_lossy(&buf);
        let stripped = py_strip(&run);
        if stripped.len() >= MIN_RAW_LEN {
            let letters = ascii_letters(stripped);
            if letters >= 2 {
                results.push(RawString {
                    offset: base_offset + start,
                    text: py_slice(stripped, MAX_STRING_LEN).to_string(),
                    letters,
                });
            }
        }
        // Перескок через хвост целиком (а не до обрезанной границы): байты
        // следующего поля — служебные (длина/float), а не отдельная строка.
        i = full_end;
    }
    results
}

// ---------------------------------------------------------------- JSON-диалоги

/// Прочитать JSON-строку сразу после открывающей кавычки.
///
/// Экранирование как в эталоне: `\"`/`\\`/`\n`/`\r`/`\t` дают САМ байт после
/// слэша (`\n` → буква `n`), `\uXXXX` — символ с кодом.
pub fn extract_json_string(data: &[u8], start: usize) -> (Option<String>, usize) {
    let mut i = start;
    let mut out: Vec<u8> = Vec::new();
    while i < data.len() {
        let b = data[i];
        if b == 0x22 {
            return (Some(String::from_utf8_lossy(&out).into_owned()), i + 1);
        }
        if b == 0x5c {
            if i + 1 < data.len() {
                let next = data[i + 1];
                if next == 0x22 || next == 0x5c || next == 0x6e || next == 0x72 || next == 0x74 {
                    out.push(next);
                    i += 2;
                } else if next == 0x75 {
                    if i + 5 < data.len() {
                        match parse_int_hex(&data[i + 2..i + 6]) {
                            Some(code)
                                if !(0xd800..=0xdfff).contains(&code) && code <= 0x10ffff =>
                            {
                                let ch = char::from_u32(code as u32).unwrap_or('\u{fffd}');
                                let mut buf = [0u8; 4];
                                out.extend_from_slice(ch.encode_utf8(&mut buf).as_bytes());
                                i += 6;
                            }
                            _ => i += 2,
                        }
                    } else {
                        i += 2;
                    }
                } else {
                    out.push(next);
                    i += 2;
                }
            } else {
                break;
            }
        } else {
            out.push(b);
            i += 1;
        }
    }
    (None, i)
}

/// `int(x, 16)` из Python для 4 байт: пробелы/знак/подчёркивания допустимы.
fn parse_int_hex(bytes: &[u8]) -> Option<i64> {
    let text = decode_ascii_replace(bytes).replace('_', "");
    let trimmed = text.trim();
    let (negative, digits) = match trimmed.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, trimmed.strip_prefix('+').unwrap_or(trimmed)),
    };
    if digits.is_empty() || !digits.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let value = i64::from_str_radix(digits, 16).ok()?;
    Some(if negative { -value } else { value })
}

/// Одна пара диалога из raw-скана.
#[derive(Debug, Clone, PartialEq)]
pub struct Dialogue {
    pub offset: usize,
    pub speaker: String,
    pub text: String,
    pub rich_text: String,
}

const SPEAKER_MARKER: &[u8] = b"\"Speaker\":\"";
const TEXT_MARKER: &[u8] = b",\"Text\":\"";

/// Убрать rich-теги `<...>` (порт `text.replace(/<[^>]+>/g, "")`).
pub fn strip_rich_tags(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let bytes = text.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'<' {
            if let Some(close) = bytes[i + 1..].iter().position(|b| *b == b'>') {
                i += close + 2;
                continue;
            }
        }
        // Копируем посимвольно, чтобы не разорвать UTF-8.
        let ch = text[i..].chars().next().unwrap_or('\u{fffd}');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Вытащить пары `Speaker`/`Text` из сырых байтов объекта.
pub fn parse_dialogue_from_raw(raw: &[u8], base_offset: usize) -> Vec<Dialogue> {
    let mut results = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut i = 0usize;
    while i < raw.len() {
        let Some(pos) = index_of(raw, SPEAKER_MARKER, i) else {
            break;
        };
        let (speaker, speaker_end) = extract_json_string(raw, pos + SPEAKER_MARKER.len());
        let Some(speaker) = speaker else {
            i = pos + 1;
            continue;
        };
        let Some(text_pos) = index_of(raw, TEXT_MARKER, speaker_end) else {
            i = speaker_end;
            continue;
        };
        let (text, text_end) = extract_json_string(raw, text_pos + TEXT_MARKER.len());
        let Some(text) = text else {
            i = text_pos + 1;
            continue;
        };

        let clean = py_strip(&strip_rich_tags(&text)).to_string();
        if !clean.is_empty() && !seen.contains(&format!("{}|{}", speaker, clean)) {
            seen.insert(format!("{}|{}", speaker, clean));
            results.push(Dialogue {
                offset: base_offset + pos,
                speaker,
                text: py_slice(&clean, MAX_STRING_LEN).to_string(),
                rich_text: py_slice(&text, MAX_STRING_LEN).to_string(),
            });
        }
        i = text_end;
    }
    results
}

// ---------------------------------------------------------------- ColorParserList

/// Python `round()`: округление к чётному (banker's).
fn py_round(x: f64) -> f64 {
    let floor = x.floor();
    let diff = x - floor;
    if diff > 0.5 {
        return floor + 1.0;
    }
    if diff < 0.5 {
        return floor;
    }
    // Ровно .5 — к чётному (banker's rounding).
    if (floor as i64) % 2 == 0 {
        floor
    } else {
        floor + 1.0
    }
}

fn read_i32_le(data: &[u8], at: usize) -> i32 {
    i32::from_le_bytes([data[at], data[at + 1], data[at + 2], data[at + 3]])
}

fn read_f32_le(data: &[u8], at: usize) -> f32 {
    f32::from_le_bytes([data[at], data[at + 1], data[at + 2], data[at + 3]])
}

fn hex2(value: i32) -> String {
    format!("{:02X}", value)
}

struct ColorEntry {
    name: String,
    rgb: (i32, i32, i32),
    next: usize,
}

fn read_color_entry(raw: &[u8], offset: usize) -> Option<ColorEntry> {
    let len = raw.len();
    if offset + 4 > len {
        return None;
    }
    let str_len = read_i32_le(raw, offset);
    if str_len <= 0 || str_len > 100 || offset + 4 + str_len as usize > len {
        return None;
    }
    let name = decode_ascii_replace(&raw[offset + 4..offset + 4 + str_len as usize]);
    if !py_is_alnum(&name.replace('_', "")) {
        return None;
    }
    let mut off2 = offset + 4 + str_len as usize;
    if !off2.is_multiple_of(4) {
        off2 += 4 - (off2 % 4);
    }
    if off2 + 24 > len {
        return None;
    }
    let r = read_f32_le(raw, off2);
    let g = read_f32_le(raw, off2 + 4);
    let b = read_f32_le(raw, off2 + 8);
    let a = read_f32_le(raw, off2 + 12);
    for value in [r, g, b, a] {
        if !(0.0..=1.0).contains(&value) {
            return None;
        }
    }
    let scale = |v: f32| -> i32 {
        let scaled = py_round(v as f64 * 255.0);
        (scaled as i32).clamp(0, 255)
    };
    Some(ColorEntry {
        name,
        rgb: (scale(r), scale(g), scale(b)),
        next: off2 + 24,
    })
}

/// Разобрать `ColorParserList` MonoBehaviour (`{имя: #RRGGBB}`).
///
/// Скан, не разбор по смещению: ищем 4-выровненный `int32 count`, затем
/// `count` записей `int32 len, char[len], pad, float[4]`.
pub fn parse_color_parser_list(raw: &[u8]) -> Option<Vec<(String, String)>> {
    let len = raw.len();
    if len < 25 {
        return None;
    }
    let mut off = 0usize;
    while off < len - 24 {
        let count = read_i32_le(raw, off);
        if count <= 0 || count > 50 {
            off += 4;
            continue;
        }
        let mut entries: Vec<(String, String)> = Vec::new();
        let mut ok = true;
        let mut cursor = off + 4;
        for _ in 0..count {
            let Some(entry) = read_color_entry(raw, cursor) else {
                ok = false;
                break;
            };
            let hex = format!(
                "#{}{}{}",
                hex2(entry.rgb.0),
                hex2(entry.rgb.1),
                hex2(entry.rgb.2)
            );
            match entries.iter_mut().find(|(name, _)| *name == entry.name) {
                Some(slot) => slot.1 = hex,
                None => entries.push((entry.name, hex)),
            }
            cursor = entry.next;
        }
        if ok && entries.len() == count as usize {
            return Some(entries);
        }
        off += 4;
    }
    None
}

// ---------------------------------------------------------------- Settings.* в raw

/// Пара «ключ настройки → подпись» из raw-байтов ассета.
#[derive(Debug, Clone, PartialEq)]
pub struct SettingKey {
    pub key: String,
    pub display: String,
}

const SETTINGS_MARKER: &[u8] = b"Settings.";

/// Найти пары `Settings.X` + UTF-8 подпись в сырых байтах файла.
pub fn scan_settings_keys(data: &[u8]) -> Vec<SettingKey> {
    let mut results: Vec<SettingKey> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut i = 0usize;
    while i < data.len() {
        let Some(pos) = index_of(data, SETTINGS_MARKER, i) else {
            break;
        };
        if pos < 4 {
            i = pos + 1;
            continue;
        }
        let key_len =
            u32::from_le_bytes([data[pos - 4], data[pos - 3], data[pos - 2], data[pos - 1]])
                as usize;
        if (9..=60).contains(&key_len) {
            let key = decode_ascii_replace(&data[pos..(pos + key_len).min(data.len())]);
            if key.starts_with("Settings.") && key.chars().count() > 9 {
                let mut after_key = pos + key_len;
                while after_key < data.len() && data[after_key] == 0 {
                    after_key += 1;
                }
                if after_key + 4 < data.len() {
                    let display_len = u32::from_le_bytes([
                        data[after_key],
                        data[after_key + 1],
                        data[after_key + 2],
                        data[after_key + 3],
                    ]) as usize;
                    if (1..=100).contains(&display_len) {
                        let start = after_key + 4;
                        let end = (start + display_len).min(data.len());
                        let display = String::from_utf8_lossy(&data[start..end]).into_owned();
                        if !display.is_empty() && !seen.contains(&key) {
                            seen.insert(key.clone());
                            results.push(SettingKey {
                                key,
                                display: py_slice(&display, MAX_STRING_LEN).to_string(),
                            });
                        }
                    }
                }
            }
        }
        i = pos + 1;
    }
    results
}

// ---------------------------------------------------------------- printable runs

/// Уникальные печатные ASCII-строки файла в порядке первого появления.
///
/// Это ФАКТ (что вообще напечатано в файле), а не решение «строка ли это UI»:
/// фильтр и приоритеты живут в TS (`isGlobalStringCandidate`/`uiPriority`).
pub fn scan_runs(data: &[u8]) -> Vec<String> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut out: Vec<String> = Vec::new();
    let mut i = 0usize;
    while i < data.len() {
        if (32..=126).contains(&data[i]) {
            let start = i;
            while i < data.len() && (32..=126).contains(&data[i]) {
                i += 1;
            }
            let run = decode_ascii_replace(&data[start..i]);
            let stripped = py_strip(&run);
            if !seen.contains(stripped) {
                seen.insert(stripped.to_string());
                out.push(stripped.to_string());
            }
        } else {
            i += 1;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn raw_строки_порог_и_обрезка() {
        let mut raw = b"\x01ab\x01abcdef\x01a b\x01".to_vec();
        raw.extend_from_slice("x".repeat(600).as_bytes());
        let found = scan_raw_strings(&raw, 10);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(texts, vec!["abcdef", "a b", "x".repeat(500).as_str()]);
        assert_eq!(found[0].offset, 14);
        assert_eq!(found[0].letters, 6);
    }

    #[test]
    fn типографский_апостроф_не_рвёт_реплику() {
        // BUG-0033: в игре `(C’mon …` и `…I’m keeping …` набраны «умными»
        // кавычками. Скан обязан отдать одну строку с прямым апострофом (как
        // нормализует рантайм), иначе голова реплики теряется.
        let mut raw =
            b"\x00(C\xe2\x80\x99mon Zoey. You don't need a picture of that\xe2\x80\xa6 )\x00"
                .to_vec();
        raw.extend_from_slice(b"\xe2\x80\xa6I\xe2\x80\x99m keeping the tip, right?\x00");
        let found = scan_raw_strings(&raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(
            texts,
            vec![
                "(C'mon Zoey. You don't need a picture of that… )",
                "…I'm keeping the tip, right?",
            ]
        );
    }

    #[test]
    fn типографские_кавычки_как_прямые() {
        let raw = b"\x00\xe2\x80\x9cGo\xe2\x80\x9d he said\x00";
        let found = scan_raw_strings(raw, 0);
        assert_eq!(found[0].text, "\"Go\" he said");
    }

    /// Реальная раскладка `resources.assets` (BUG-0045):
    /// `int32 16` + "The Cougar's Den" + `int32 112` (0x70 = 'p') + текст 112.
    /// Сканер раньше отдавал "The Cougar's Denp" — 'p' это младший байт длины
    /// следующей строки.
    #[test]
    fn длина_префикса_обрезает_хвост_p() {
        let next = "I need to wait for my broker to call, she'll have a time for me to go to the Redlight District with the blocker.";
        assert_eq!(next.len(), 112);
        let mut raw = Vec::new();
        raw.extend_from_slice(&16i32.to_le_bytes());
        raw.extend_from_slice(b"The Cougar's Den");
        raw.extend_from_slice(&112i32.to_le_bytes());
        raw.extend_from_slice(next.as_bytes());
        raw.push(0);

        let found = scan_raw_strings(&raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(texts, vec!["The Cougar's Den", next]);
    }

    /// Второй реальный случай: `int32 16` + "An Arousing Task" + `int32 122`
    /// (0x7A = 'z') + текст 122.
    #[test]
    fn длина_префикса_обрезает_хвост_z() {
        let next = "This guy needs to get some readings on someone who's really feeling the itch... I need to get horny if I want to help him.";
        assert_eq!(next.len(), 122);
        let mut raw = Vec::new();
        raw.extend_from_slice(&16i32.to_le_bytes());
        raw.extend_from_slice(b"An Arousing Task");
        raw.extend_from_slice(&122i32.to_le_bytes());
        raw.extend_from_slice(next.as_bytes());
        raw.push(0);

        let found = scan_raw_strings(&raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(texts, vec!["An Arousing Task", next]);
    }

    /// Хвост не обязан быть длиной следующей строки: у `_ScaleRatioA` дальше
    /// лежит float, чьи четыре печатных байта тоже приклеивались к run'у.
    #[test]
    fn длина_префикса_обрезает_хвост_float() {
        let mut raw = Vec::new();
        raw.extend_from_slice(&12i32.to_le_bytes());
        raw.extend_from_slice(b"_ScaleRatioA");
        raw.extend_from_slice(&[0x66, 0x66, 0x66, 0x3f]); // 0.9f = "fff?"
        raw.push(0);

        let found = scan_raw_strings(&raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(texts, vec!["_ScaleRatioA"]);
    }

    /// Длина в префиксе считается в СЫРЫХ байтах, а `’` (3 байта) в тексте
    /// нормализуется в `'` (1 байт) — обрезать нужно по `raw`, не по `buf`.
    #[test]
    fn длина_префикса_с_типографским_апострофом() {
        let mut raw = Vec::new();
        raw.extend_from_slice(&8i32.to_le_bytes());
        raw.extend_from_slice(b"(C\xe2\x80\x99mon"); // 8 сырых байт
        raw.extend_from_slice(&0x70i32.to_le_bytes());
        raw.extend_from_slice(&[b'x'; 112]);
        raw.push(0);

        let found = scan_raw_strings(&raw, 0);
        assert_eq!(found[0].text, "(C'mon");
    }

    /// Без правдоподобного префикса строка не режется, даже если впереди
    /// случайное 4-байтовое число.
    #[test]
    fn без_префикса_строка_целая() {
        let mut raw = Vec::new();
        raw.extend_from_slice(&999_999i32.to_le_bytes()); // не правдоподобная длина
        raw.extend_from_slice(b"Plain label\x00");
        let found = scan_raw_strings(&raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(texts, vec!["Plain label"]);
    }

    /// Реальная строка `sharedassets14.assets` (CLASS-2): `He's mine.` набрана
    /// с комбинирующими U+0334–U+0338 поверх букв. Скан обязан отдать ОДНУ
    /// строку с этими знаками (без нормализации), иначе порог длины выбрасывает
    /// обрывки и POT теряет реплику.
    #[test]
    fn комбинирующие_зачёркивания_не_рвут_глитч_реплику() {
        // Байты из игры (`int32 30` + текст), окружаем нулями и соседней
        // репликой: строка обязана быть Unity-строкой, иначе знаки — шум.
        let glitch = b"H\xcc\xb7e\xcc\xb5'\xcc\xb8s\xcc\xb7 \xcc\xb5m\xcc\xb4i\xcc\xb6n\xcc\xb4e\xcc\xb8.\xcc\xb4";
        assert_eq!(glitch.len(), 30);
        let mut raw = b"\x00".to_vec();
        raw.extend_from_slice(&30i32.to_le_bytes());
        raw.extend_from_slice(glitch);
        raw.extend_from_slice(b"\x00U-Uh... hello? Who's there?\x00");
        let found = scan_raw_strings(&raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(
            texts,
            vec![
                "H\u{337}e\u{335}'\u{338}s\u{337} \u{335}m\u{334}i\u{336}n\u{334}e\u{338}.\u{334}",
                "U-Uh... hello? Who's there?",
            ]
        );
        // Знаки сохранены как в игре — рантайм ищет точную строку.
        assert!(found[0].text.contains('\u{338}'));
    }

    /// Комбинирующий без базового символа в начале run — тоже шум: в игре
    /// штрих всегда стоит ПОВЕРХ буквы, а не открывает строку (`̵P7T=` из
    /// AnimationClip). Даже правдоподобный `int32`-префикс его не оправдывает.
    #[test]
    fn комбинирующий_в_начале_run_не_принимается() {
        let mut raw = Vec::new();
        raw.extend_from_slice(&6i32.to_le_bytes());
        raw.extend_from_slice(b"\xcc\xb5P7T=");
        let found = scan_raw_strings(&raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(texts, vec!["P7T="]);
    }

    /// Тот же байтовый рисунок ВНЕ Unity-строки — случайный бинарный шум
    /// (`W̷O` в меше). Комбинирующий не должен склеивать его в «текст».
    #[test]
    fn комбинирующие_вне_unity_строки_рвут_run() {
        let raw = b"\xaa\xbb\xcc\xddW\xcc\xb7O\xd4P\x83";
        let found = scan_raw_strings(raw, 0);
        assert!(found.is_empty(), "бинарный шум попал в строки: {found:?}");
    }

    /// Разрешены ровно пять знаков (U+0334–U+0338), а не любые комбинирующие:
    /// U+0333 остаётся мусором и рвёт run, иначе скан тянул бы бинарный шум.
    #[test]
    fn чужие_комбинирующие_по_прежнему_рвут_run() {
        let raw = b"\x00abc\xcc\xb3def\x00"; // U+0333 между c и d
        let found = scan_raw_strings(raw, 0);
        let texts: Vec<&str> = found.iter().map(|s| s.text.as_str()).collect();
        assert_eq!(texts, vec!["abc", "def"]);
    }

    #[test]
    fn json_строка_причуды_эталона() {
        // Текст: abc\nq\"z\u0041\q" — экранирования в байтах, закрывающая кавычка в конце.
        let data = b"abc\\nq\\\"z\\u0041\\q\"";
        let (text, end) = extract_json_string(data, 0);
        // `\n` — буква n, `\"` — кавычка, `\u0041` — A, `\q` — q.
        assert_eq!(text.unwrap(), "abcnq\"zAq");
        assert_eq!(end, data.len());
    }

    #[test]
    fn диалоги_и_rich_text() {
        let raw = br#"x{"Speaker":"Zoey","Text":"Hello <color=perversion>there</color>!"}"#;
        let found = parse_dialogue_from_raw(raw, 0);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].speaker, "Zoey");
        assert_eq!(found[0].text, "Hello there!");
        assert_eq!(found[0].rich_text, "Hello <color=perversion>there</color>!");
        assert_eq!(found[0].offset, 2);
    }

    #[test]
    fn суррогат_в_u_escape_пропускается() {
        // Как в эталоне: суррогат не кодируется, `\u` пропускается, а hex-цифры
        // остаются обычными символами (i += 2, а не i += 6).
        let (text, end) = extract_json_string(b"\\ud83d\\ude00x\"", 0);
        assert_eq!(text.unwrap(), "d83dde00x");
        assert_eq!(end, 14);
    }

    #[test]
    fn color_parser_list_разбирается() {
        // [count=2] [len=3]"Red" pad float4 [len=4]"Blue" pad float4
        let mut raw = Vec::new();
        raw.extend_from_slice(&2i32.to_le_bytes());
        for (name, rgb) in [("Red", [1.0f32, 0.0, 0.0]), ("Blue", [0.0, 0.0, 1.0])] {
            raw.extend_from_slice(&(name.len() as i32).to_le_bytes());
            raw.extend_from_slice(name.as_bytes());
            while raw.len() % 4 != 0 {
                raw.push(0);
            }
            for v in rgb {
                raw.extend_from_slice(&v.to_le_bytes());
            }
            raw.extend_from_slice(&1.0f32.to_le_bytes());
            raw.extend_from_slice(&[0u8; 8]); // запись = 24 байта (как в эталоне)
        }
        let colors = parse_color_parser_list(&raw).expect("список валиден");
        assert_eq!(
            colors,
            vec![
                ("Red".to_string(), "#FF0000".to_string()),
                ("Blue".to_string(), "#0000FF".to_string())
            ]
        );
    }

    #[test]
    fn color_parser_list_мусор_даёт_none() {
        assert!(parse_color_parser_list(&[0u8; 64]).is_none());
    }

    #[test]
    fn settings_keys_и_подписи() {
        let mut data = Vec::new();
        data.extend_from_slice(&[0xaa; 4]);
        let key = b"Settings.EnableVSync";
        data.extend_from_slice(&(key.len() as u32).to_le_bytes());
        data.extend_from_slice(key);
        data.push(0);
        let display = "Enable VSync".as_bytes();
        data.extend_from_slice(&(display.len() as u32).to_le_bytes());
        data.extend_from_slice(display);
        let found = scan_settings_keys(&data);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].key, "Settings.EnableVSync");
        assert_eq!(found[0].display, "Enable VSync");
    }

    #[test]
    fn runs_уникальны_и_обрезаны() {
        let raw = b"  abc  \x00abc\x00  ab  \x00def ghi";
        let runs = scan_runs(raw);
        assert_eq!(runs, vec!["abc", "ab", "def ghi"]);
    }

    #[test]
    fn python_strip_набор_пробелов() {
        assert_eq!(py_strip("\u{a0} hi \u{3000}"), "hi");
        assert_eq!(py_strip("\u{feff}hi"), "\u{feff}hi"); // BOM не пробел
    }
}
