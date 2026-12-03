//! text_filters.rs — общие фильтры пайплайна, порт
//! `.opencode/skills/pipeline-common/scripts/text_filters.mts` (1:1).
//!
//! Дублировать эти правила в других Rust-инструментах нельзя: единственный
//! владелец — TS-модуль, здесь его зеркало для POT-генератора (паритет
//! проверяется побайтовым сравнением выпущенного POT).
//!
//! Отличие от Python (унаследовано от TS): `isdigit` — только ASCII-цифры.

use rust_l10n_core::po::js_trim;

/// Префиксы «не переводится в принципе» (сырые ключи PlayMaker/пресетов).
const SKIP_RAW_PREFIXES: [&str; 12] = [
    "line_",
    "expressions/",
    "separatedexpressions/",
    "Poses/",
    "expressionadditive/",
    "p>xo",
    "Other Dialogue Presets",
    "Zoey Dialogue Presets",
    "_Preset",
    "Dialogue Presets",
    "Char_",
    "Apl_",
];

/// Спикеры, которых не считаем говорящими при разборе бандлов.
const KNOWN_NON_SPEAKERS: [&str; 7] = [
    "GlowingHole",
    "GlowingHoleKeys/",
    "Narrator",
    "Confirm",
    "Other Dialogue Presets",
    "Zoey Dialogue Presets",
    "Simon",
];

/// Есть ли строка в списке «известных не-спикеров».
pub fn is_known_non_speaker(s: &str) -> bool {
    KNOWN_NON_SPEAKERS.contains(&s)
}

/// Имя Unity-компонента/скрипта? (`NNHsvRenderer`, `EventSystem`, `NodeLink2`)
///
/// Правило «любая цифра = ассет» — только для строк без пробелов:
/// «Zone 2» останется текстом, «Zone2» уйдёт в skip.
pub fn is_asset_name(s: &str) -> bool {
    // JS `s.length` — UTF-16 units; для имён ассетов разницы нет, но контракт
    // переносим буквально.
    if s.is_empty() || s.contains(' ') || s.encode_utf16().count() < 4 {
        return false;
    }
    if s.starts_with("NN") || s.starts_with("AMS") {
        return true;
    }
    const ASSET_SUFFIXES: [&str; 12] = [
        "Renderer",
        "System",
        "Manager",
        "Controller",
        "Handler",
        "Receiver",
        "Target",
        "Pickup",
        "Link",
        "Mask",
        "Interact",
        "Effect",
    ];
    if ASSET_SUFFIXES.iter().any(|p| s.ends_with(p)) {
        return true;
    }
    if s.ends_with("UI") {
        return true;
    }
    s.bytes().any(|b| b.is_ascii_digit())
}

/// `[0-9]+\s?%$` (JS `\s`): цифры + необязательный пробел + `%` в конце.
fn pct_legit(s: &str) -> bool {
    let chars: Vec<char> = s.chars().collect();
    let Some(&last) = chars.last() else {
        return false;
    };
    if last != '%' {
        return false;
    }
    let mut i = chars.len() - 1;
    if i > 0 && rust_l10n_core::po::js_ws(chars[i - 1]) {
        i -= 1;
    }
    i > 0 && chars[i - 1].is_ascii_digit()
}

/// Бинарный мусор? (`Bff?D`, `H\?d`, `%IR`, `S5?d`)
///
/// Легитимный процент — цифры перед `%` в конце; легитимный `?` — в конце
/// строки или рядом с `!?.`.
pub fn is_garbage_fragment(s: &str) -> bool {
    if s.is_empty() {
        return false;
    }
    if s.contains('\\') {
        return true;
    }
    if s.contains('%') && !pct_legit(s) {
        return true;
    }
    if s.contains('?') && !s.contains(' ') && !s.ends_with('?') && s.encode_utf16().count() <= 12 {
        // `?!`, `?...`, `??` легитимны; `?`, приклеенный к буквам/символам
        // (Bff?D, S5?d), — бинарный фрагмент.
        let chars: Vec<char> = s.chars().collect();
        for (i, c) in chars.iter().enumerate() {
            if *c == '?' && i + 1 < chars.len() && !"!?.".contains(chars[i + 1]) {
                return true;
            }
        }
    }
    false
}

/// Строка начинается с известного «не переводить» префикса.
pub fn is_skip_prefix(s: &str) -> bool {
    SKIP_RAW_PREFIXES.iter().any(|p| s.starts_with(p))
}

/// Убрать ТОЛЬКО известные TMP-теги и обрезать пробелы по краям (JS trim).
///
/// Раньше здесь стоял регекс `/<[^>]+>/g`, и он съедал авторские кавычки:
/// `<< Selection confirmed. >>` превращалось в `>` и терялось (проверено
/// 2026-11-27). Список тегов — `pot_skip::strip_tmp_tags` (единый владелец).
pub fn strip_rich(s: &str) -> String {
    js_trim(&crate::pot_skip::strip_tmp_tags(s)).to_string()
}

/// Реплика БЕЗ пробела, которая всё равно речь: `Yeah!`, `Cute.`, `W-What?`,
/// `Yesss...!~`. Буквы + речевая пунктуация, есть гласная и строчная; цифры,
/// пути, `_`, `<>{}`, dotted-CamelCase отсекаются.
///
/// С 2026-12-03 (BUG-0040) к «слову с восклицанием» добавлены ХВОСТОВЫЕ
/// междометия — короткая реплика, где речь держится на пунктуации, а не на
/// полноценном слове: `Heh-`, `Hot.`, `AGHH!`, `Mmmh~`, `Kch...`, `W-`
/// (обрезанное `What-`). Игра показывает их как обычную строку диалога, так
/// что в дампе они обязаны быть `dialogues`, а не «сырой строкой бандла».
/// Внутренняя пунктуация (`T?A`, `Sx?D`) остаётся мусором: у настоящего
/// междометия знак стоит только в хвосте.
pub fn is_speech_without_space(s: &str) -> bool {
    let len = s.chars().count();
    if !(1..=60).contains(&len) {
        return false;
    }
    let mut letters = 0usize;
    let mut has_vowel = false;
    let mut has_lower = false;
    let mut has_reaction = false;
    let mut prev = '\0';
    let mut dot_upper = false;
    for c in s.chars() {
        if c.is_alphabetic() {
            letters += 1;
            if "aeiouyAEIOUYаеёиоуыэюяАЕЁИОУЫЭЮЯ".contains(c) {
                has_vowel = true;
            }
            if c.is_lowercase() {
                has_lower = true;
            }
            if prev == '.' && c.is_uppercase() {
                dot_upper = true;
            }
        } else if ".,!?~'-‑\u{2019}\u{2014}\u{2026}\"".contains(c) {
            if "!?~\u{2026}".contains(c) {
                has_reaction = true;
            }
        } else {
            return false;
        }
        prev = c;
    }
    if letters < 1 || dot_upper {
        return false;
    }
    let cutoff = s.ends_with('-');
    let reacted = has_reaction || cutoff;
    if has_vowel && has_lower && (reacted || (s.ends_with('.') && letters >= 4)) {
        return true;
    }
    // Хвостовое междометие: буквы, затем только пунктуация до конца строки.
    if !is_trailing_interjection(s) {
        return false;
    }
    if has_vowel && has_lower {
        return true;
    }
    // Крик капсом: `AGHH!`, `RAAA-`.
    if has_vowel && letters >= 2 && reacted {
        return true;
    }
    // Стон без гласной: `Mmmh~`, `Hrm.`, `Kch...`; односложный обрыв `W-`.
    !has_vowel && ((2..=8).contains(&letters) || (cutoff && letters == 1))
}

/// Буквы, затем ТОЛЬКО пунктуация (`Heh-`, `Mmmh~!`, `Kch...`). Знак внутри
/// (`T?A`, `Sp?...`) — не междометие: так выглядят идентификаторы/битый текст.
fn is_trailing_interjection(s: &str) -> bool {
    let mut letters = 0usize;
    let mut punct = false;
    for c in s.chars() {
        if c.is_alphabetic() {
            if punct {
                return false;
            }
            letters += 1;
        } else if ".,!?~'-‑\u{2019}\u{2014}\u{2026}\"".contains(c) {
            punct = true;
        } else {
            return false;
        }
    }
    letters > 0 && punct
}

/// JSON-объект/массив в raw-строках (`{"..":..}`, `[".."]`, `[]`).
/// ВАЖНО: `[PATIENT] will undergo ...` — это текст, а не JSON.
pub fn is_json_like(s: &str) -> bool {
    let t = s.trim_start();
    let bytes = t.as_bytes();
    match bytes.first() {
        Some(b'{') => true,
        Some(b'[') => matches!(bytes.get(1), Some(b'{') | Some(b'"') | Some(b']')),
        _ => false,
    }
}

/// Токен подстановки в тексте игры: `#Имя#`, `{Имя}`, `%s`, `%1$d`.
///
/// 1:1 с TS (`SUBST_TOKEN_RX` / `hasSubstToken` в `pipeline-common`). В диалогах
/// ANToolkit это живые шаблоны: пресет `Received #ItemName#.` игра собирает в
/// `Received Iron Dagger.`, поэтому такой ключ — формат, а не текст для игрока.
/// `potgen` по этому признаку ставит `#, skip`.
pub fn has_subst_token(s: &str) -> bool {
    let chars: Vec<char> = s.chars().collect();
    let mut i = 0usize;
    while i < chars.len() {
        let c = chars[i];
        if c == '#' || c == '{' {
            let close = if c == '#' { '#' } else { '}' };
            let mut j = i + 1;
            let mut name = 0usize;
            while j < chars.len() && (chars[j].is_alphanumeric() || chars[j] == '_') {
                j += 1;
                name += 1;
            }
            if name > 0 && j < chars.len() && chars[j] == close {
                return true;
            }
        } else if c == '%' {
            let mut j = i + 1;
            while j < chars.len() && chars[j].is_ascii_digit() {
                j += 1;
            }
            if j < chars.len() && chars[j] == '$' {
                j += 1;
            }
            if j < chars.len() && matches!(chars[j], 's' | 'd' | 'i' | 'f') {
                return true;
            }
        }
        i += 1;
    }
    false
}

#[cfg(test)]
mod speech_tests {
    use super::{is_json_like, is_speech_without_space};

    #[test]
    fn односложные_реплики_не_теряются() {
        for s in [
            "Yeah!",
            "Cute.",
            "W-What?",
            "Yesss...!~",
            "Fhaaa..!!",
            "Thanks.",
            "Ow?",
        ] {
            assert!(is_speech_without_space(s), "реплика потеряна: {s}");
        }
    }

    #[test]
    fn междометия_из_бага_0040_остаются_речью() {
        // BUG-0040: это полноценные реплики в игре, а не сырые строки бандла.
        for s in [
            "AGHH!", "Ghh-!", "Heh-", "Hmm~?", "Hmpf.", "Hng-!!", "Hot.", "Hrm.", "Kch...",
            "Khchh...", "Mffh!", "Mmfhh!", "Mmmhm~", "Mmmh~", "Mmmh~!", "Mmmmhm~", "RAAA-", "Sur-",
            "There.", "W-",
        ] {
            assert!(is_speech_without_space(s), "междометие потеряно: {s}");
        }
    }

    #[test]
    fn внутренняя_пунктуация_и_идентификаторы_не_речь() {
        // Хвостовая пунктуация включает междометие; знак ВНУТРИ — нет.
        for s in [
            "T?A",
            "Sx?D",
            "SxH",
            "Animator",
            "@CUU",
            "Asuna.Dialogues.Dialogue",
        ] {
            assert!(!is_speech_without_space(s), "мусор прошёл: {s}");
        }
    }

    #[test]
    fn мусор_не_проходит() {
        for s in [
            "Zoey",
            "SxH",
            "D6C+",
            "U*z",
            "w`a",
            "expressions/angry",
            "Asuna.Dialogues.Dialogue",
            "line_1",
        ] {
            assert!(!is_speech_without_space(s), "мусор прошёл: {s}");
        }
    }

    #[test]
    fn json_отличается_от_плейсхолдеров() {
        assert!(is_json_like(r#"{"Open":true}"#));
        assert!(is_json_like(r#"["a","b"]"#));
        assert!(!is_json_like("[PATIENT] will undergo tests."));
        assert!(!is_json_like("<< Selection confirmed. >>"));
    }
}
