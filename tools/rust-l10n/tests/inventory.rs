//! Инвентарь: порядок пунктов и классификация на мини-дампе из TS-тестов.

use std::path::PathBuf;

use rust_l10n::inventory::{scan_dump, ItemKind};

fn tiny_dump() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../.opencode/skills/extract-text/test_data/tiny-dump")
}

#[test]
fn мини_дамп_порядок_виды_и_цвета() {
    let inventory = scan_dump(&tiny_dump()).expect("дамп читается");
    let got: Vec<(&str, ItemKind)> = inventory
        .items
        .iter()
        .map(|i| (i.text.as_str(), i.kind))
        .collect();
    assert_eq!(
        got,
        vec![
            ("Welcome back, Sarah.", ItemKind::Dlg),
            ("Where are you going now, my dear friend?", ItemKind::Bundle),
            // С 2026-11-28 сбор структурный: служебные строки клипа тоже в POT,
            // их помечает skip-политика (BUG-0014).
            ("expressions/seductive", ItemKind::Bundle),
            ("Zoey", ItemKind::Spk),
            ("New Game", ItemKind::Set),
            ("Options", ItemKind::Set),
            // Строка бандла тоже чанк: её raw_strings идут в UI-инвентарь
            // (потом ui-двойники удалит каталог POT).
            ("Tiny", ItemKind::Raw),
            ("line_0", ItemKind::Raw),
            ("Where are you going now, my dear friend?", ItemKind::Raw),
            ("Zoey", ItemKind::Raw),
            ("expressions/seductive", ItemKind::Raw),
            ("Dialogue Log", ItemKind::Raw),
            ("BACK", ItemKind::Raw),
            ("actions/open", ItemKind::Raw),
            ("value must be set", ItemKind::Raw),
            ("ColorParserList", ItemKind::Raw),
            ("money", ItemKind::Raw),
            ("perversion", ItemKind::Raw),
            ("Ask about her Arm", ItemKind::Fsm),
        ],
        "порядок finish(): dlg → bundle → spk → set → raw → fsm"
    );
    assert_eq!(
        inventory.items[0].rich_text, "<color=#EB83FF>Welcome back, Sarah.</color>",
        "именованный цвет разрешён из color_parser_list"
    );
    assert_eq!(inventory.items[1].speaker, "Zoey");
    assert_eq!(inventory.items[1].rich_text, "");
}

#[test]
fn провенанс_мини_дампа_по_источникам() {
    let inventory = scan_dump(&tiny_dump()).expect("дамп читается");
    let got: Vec<(&str, &str)> = inventory
        .items
        .iter()
        .map(|i| (i.text.as_str(), i.src.as_str()))
        .collect();
    assert_eq!(
        got,
        vec![
            ("Welcome back, Sarah.", "dialog"),
            ("Where are you going now, my dear friend?", "bundle"),
            ("expressions/seductive", "bundle"),
            ("Zoey", "dialog"),
            ("New Game", "settings"),
            ("Options", "settings"),
            // Типизированное поле бандла точнее raw-скана.
            ("Tiny", "field:m_Name"),
            ("line_0", "raw:MonoBehaviour"),
            (
                "Where are you going now, my dear friend?",
                "raw:MonoBehaviour"
            ),
            ("Zoey", "raw:MonoBehaviour"),
            ("expressions/seductive", "raw:MonoBehaviour"),
            ("Dialogue Log", "raw:MonoBehaviour"),
            ("BACK", "raw:MonoBehaviour"),
            ("actions/open", "raw:MonoBehaviour"),
            ("value must be set", "raw:MonoBehaviour"),
            ("ColorParserList", "raw:MonoBehaviour"),
            ("money", "raw:MonoBehaviour"),
            ("perversion", "raw:MonoBehaviour"),
            ("Ask about her Arm", "field:fsm"),
        ]
    );
    assert!(got
        .iter()
        .all(|(_, src)| rust_l10n::inventory::is_valid_src(src)));
}

#[test]
fn провенанс_различает_settings_us_и_поле_по_type_tree() {
    let dir = std::env::temp_dir().join(format!("rust-l10n-src-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("каталог");
    std::fs::write(
        dir.join("summaries.jsonl"),
        concat!(
            r#"{"asset":"Assembly-CSharp.dll","format":"dotnet_us_heap","settings_keys":["#,
            r#"{"key":"Settings.EnableVSync","display":"Enable VSync"},"#,
            r#"{"key":"Load Game","display":"Load Game"}]}"#,
            "\n",
            r#"{"asset":"level0","settings_keys":[{"key":"Settings.Volume","display":"Volume"}]}"#,
            "\n",
        ),
    )
    .expect("summaries");
    std::fs::write(
        dir.join("level0.jsonl"),
        concat!(
            r#"{"asset":"level0","type":"MonoBehaviour","strings":{"m_Name":"Panel"},"#,
            r#""fields":{"m_Labels":["Start Game","Continue"]},"#,
            r#""raw_strings":["Panel","Start Game","Continue","Raw Only Label"]}"#,
            "\n",
        ),
    )
    .expect("level0");

    let inventory = scan_dump(&dir).expect("дамп читается");
    let got: Vec<(&str, &str)> = inventory
        .items
        .iter()
        .map(|i| (i.text.as_str(), i.src.as_str()))
        .collect();
    assert_eq!(
        got,
        vec![
            ("Enable VSync", "settings"),
            ("Load Game", "us"),
            ("Volume", "settings"),
            ("Panel", "field:m_Name"),
            ("Start Game", "field:m_Labels"),
            ("Continue", "field:m_Labels"),
            ("Raw Only Label", "raw:MonoBehaviour"),
        ],
        "DLL #US-строки без Settings.* — us; значения type tree — field:<Имя>"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn реплики_разрезанные_по_апострофу_склеиваются() {
    // BUG-0002 (2026-11-28): игра/дамп режут реплику по апострофу, а POT и
    // рантайм ищут ПОЛНУЮ фразу. Склеиваем только текст сразу за `line_X`.
    let dir = std::env::temp_dir().join(format!("rust-l10n-apostrophe-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("каталог");
    std::fs::write(
        dir.join("sharedassets3.jsonl"),
        concat!(
            r#"{"asset":"sharedassets3","path_id":1631,"type":"MonoBehaviour","#,
            r#""raw_strings":["Phone","line_1","line_1","#,
            r#""Aw, did I wake you? Tough. You","re late! Do you have the case I","#,
            r#""m paying you to grab or not?","Man","line_2","line_2","#,
            r#""Confident","205, got it. I","ll call you when it","s done.","line_3","#,
            r#""line_3","The \"Hhh\" is a quick breath to collect herself","#,
            r#""Relax, this.. Hhh.. this ain","t my first gig. I","#,
            r#""m just waiting for an opportunity to grab it."]}"#,
            "\n",
        ),
    )
    .expect("chunk");

    let inventory = scan_dump(&dir).expect("дамп читается");
    let raw: Vec<&str> = inventory
        .items
        .iter()
        .filter(|i| i.kind == ItemKind::Raw)
        .map(|i| i.text.as_str())
        .collect();
    assert!(
        raw.contains(&"Aw, did I wake you? Tough. You're late! Do you have the case I'm paying you to grab or not?"),
        "{raw:?}"
    );
    assert!(
        raw.contains(&"205, got it. I'll call you when it's done."),
        "{raw:?}"
    );
    assert!(
        raw.contains(&"Relax, this.. Hhh.. this ain't my first gig. I'm just waiting for an opportunity to grab it."),
        "вторая реплика блока тоже склеена: {raw:?}"
    );
    assert!(
        !raw.contains(&"re late! Do you have the case I"),
        "хвост не должен остаться отдельной строкой: {raw:?}"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn отсутствующий_дамп_даёт_понятную_ошибку() {
    let err = scan_dump(&tiny_dump().join("nope")).expect_err("должна быть ошибка");
    assert!(err.contains("dump not found"), "{err}");
}

#[test]
fn пустой_каталог_дампа_даёт_пустой_инвентарь() {
    let dir = std::env::temp_dir().join(format!("rust-l10n-empty-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("каталог");
    let inventory = scan_dump(&dir).expect("пустой дамп читается");
    assert!(inventory.items.is_empty());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn bug_0014_однословные_лейблы_и_не_бандловые_клипы() {
    // Реальные примеры BUG-0014:
    // - `Arm`/`Chapter` первыми попадают в ассетные типы (метки исключены
    //   политикой отбора), а настоящий MonoBehaviour идёт позже;
    // - rich-реплика `(Ah... )` лежит в клипе не-бандлового `sharedassets3`,
    //   где raw-скан режет её по `<`/`>`;
    // - перед репликой стоит ремарка `as in …`, а до `line_` — заголовок клипа.
    let dir = std::env::temp_dir().join(format!("rust-l10n-bug0014-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("каталог");
    std::fs::write(
        dir.join("globalgamemanagers.jsonl"),
        concat!(
            r#"{"asset":"globalgamemanagers","type":"MonoScript","#,
            r#""raw_strings":["Arm"]}"#,
            "\n",
        ),
    )
    .expect("globalgamemanagers");
    std::fs::write(
        dir.join("resources.jsonl"),
        concat!(
            r#"{"asset":"resources","type":"GameObject","raw_strings":["Chapter"]}"#,
            "\n",
            r#"{"asset":"resources","type":"MonoBehaviour","error":"read_failed","#,
            r#""raw_strings":["Jaime Arm Inspection","Arm","^gG@"]}"#,
            "\n",
            r#"{"asset":"resources","type":"MonoBehaviour","raw_strings":["Chapter"]}"#,
            "\n",
            r#"{"asset":"resources","type":"MonoBehaviour","error":"read_failed","#,
            r#""raw_strings":["<b>Outro Song</b>"]}"#,
            "\n",
        ),
    )
    .expect("resources");
    std::fs::write(
        dir.join("sharedassets3.jsonl"),
        concat!(
            r#"{"asset":"sharedassets3","type":"MonoBehaviour","error":"read_failed","#,
            r#""raw_strings":["Femboy17_Talk 1","line_0","No.. No... Hmm... No...","#,
            r#""Bunnyboy","line_1","line_1","#,
            r#""<i>(I wonder what he's reading on his phone.. )</i>","#,
            r#""line_3","line_3","as in acknowleging its about sex. Like \"right...\"","#,
            r#""<i>(Ah... )</i>","expressions/embarrassed","line_4","Log"]}"#,
            "\n",
        ),
    )
    .expect("sharedassets3");

    let inventory = scan_dump(&dir).expect("дамп читается");
    let find = |text: &str, kind: ItemKind| {
        inventory
            .items
            .iter()
            .find(|i| i.text == text && i.kind == kind)
    };

    let arm = find("Arm", ItemKind::Raw).expect("Arm обязан попасть в инвентарь");
    assert_eq!(
        arm.src, "raw:MonoBehaviour",
        "метка поднята до живого источника"
    );
    let chapter = find("Chapter", ItemKind::Raw).expect("Chapter обязан попасть в инвентарь");
    assert_eq!(chapter.src, "raw:MonoBehaviour");

    let ah = find("(Ah... )", ItemKind::Bundle).expect("реплика из не-бандлового клипа");
    assert_eq!(ah.rich_text, "<i>(Ah... )</i>");
    assert_eq!(ah.source, "sharedassets3");
    // В сценовом ассете `line_X` — переменные PlayMaker: соседняя строка это
    // имя переменной/пресета, а не спикер. Текст собираем, персонажа не врём.
    assert_eq!(
        ah.speaker, "",
        "спикер в не-бандловом клипе не придумывается"
    );
    assert!(
        !inventory
            .items
            .iter()
            .any(|i| i.kind == ItemKind::Bundle && i.speaker == "Bunnyboy"),
        "Bunnyboy из не-бандлового клипа не должен стать спикером"
    );
    // Ремарка остаётся в инвентаре, но политика её помечает (не перевод).
    let note = inventory
        .items
        .iter()
        .find(|i| i.text.starts_with("as in "))
        .expect("ремарка остаётся в инвентаре");
    assert!(rust_l10n::pot_skip::skip_condition_matches(
        rust_l10n::pot_skip::SkipCondition::StageDirection,
        &note.text,
        "",
    ));
    assert!(
        !inventory
            .items
            .iter()
            .any(|i| i.text == "Femboy17_Talk 1" && i.kind == ItemKind::Bundle),
        "заголовок клипа до `line_` — не реплика (в raw он остаётся как метка)"
    );
    // Однословные подписи собираются обоими путями (BUG-0014).
    assert!(find("Log", ItemKind::Raw).is_some());
    assert!(find("Log", ItemKind::Bundle).is_some());

    let outro = find("Outro Song", ItemKind::Raw).expect("rich UI-лейбл обязан попасть");
    assert_eq!(outro.rich_text, "<b>Outro Song</b>");

    // Сбор структурный: в инвентарь идут и счётчик комнаты, и `(v1.2)`
    // (идентификатор пометит политика `dotIdentifier`).
    assert!(rust_l10n::inventory::is_ui_string_field(
        "Empty room - (0 / Room 202)",
        false
    ));
    assert!(rust_l10n::inventory::is_ui_string_field(
        "Camera (v1.2)",
        false
    ));

    let _ = std::fs::remove_dir_all(&dir);
}
