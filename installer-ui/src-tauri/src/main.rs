// Без консольного окна в релизе.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Невидимые CLI-пути (поддержка и E2E). Реальную игру они не ищут —
    // работают только с явно переданной папкой:
    //   --selftest [payload]     install → status → update → verify → uninstall
    //   --install <game> [lang]  поставить из payload (по умолчанию ru)
    //   --update <game>          обновить установленное из payload
    //   --status <game>          статус (версия, язык, целостность) — без сети
    //   --verify <game>          сверка установки с манифестом — без сети
    //   --uninstall <game>       удалить ровно поставленное — без сети
    //   --shortcut               создать ярлык на рабочем столе
    //   --manager-copy           скопировать exe в %LOCALAPPDATA% (для ярлыка)
    //   --legacy-status          есть ли старый NSIS-менеджер
    //   --remove-old-manager     тихо удалить старый NSIS-менеджер
    //   --payload <dir>          явный payload для --install/--update/--selftest
    let args: Vec<String> = std::env::args().collect();
    let payload_arg = args
        .iter()
        .position(|a| a == "--payload")
        .and_then(|i| args.get(i + 1).cloned())
        .filter(|value| !value.is_empty());
    if args.iter().any(|a| a == "--shortcut") {
        std::process::exit(neon_manager_lib::cli_shortcut());
    }
    if args.iter().any(|a| a == "--manager-copy") {
        std::process::exit(neon_manager_lib::cli_manager_copy());
    }
    if args.iter().any(|a| a == "--legacy-status") {
        std::process::exit(neon_manager_lib::cli_legacy_status());
    }
    if args.iter().any(|a| a == "--remove-old-manager") {
        std::process::exit(neon_manager_lib::cli_remove_legacy_manager());
    }
    if let Some(i) = args.iter().position(|a| a == "--selftest") {
        // `--selftest` без значения берёт `--payload` или качает пакет.
        let explicit = args.get(i + 1).cloned().filter(|v| !v.starts_with("--"));
        std::process::exit(neon_manager_lib::selftest(explicit.or(payload_arg)));
    }
    if let Some(i) = args.iter().position(|a| a == "--install") {
        match args.get(i + 1) {
            Some(dir) => {
                let lang = args.get(i + 2).map(String::as_str).unwrap_or("ru");
                std::process::exit(neon_manager_lib::cli_install(dir, lang, payload_arg));
            }
            None => {
                eprintln!("--install без папки игры");
                std::process::exit(1);
            }
        }
    }
    if let Some(i) = args.iter().position(|a| a == "--update") {
        match args.get(i + 1) {
            Some(dir) => std::process::exit(neon_manager_lib::cli_update(dir, payload_arg)),
            None => {
                eprintln!("--update без папки игры");
                std::process::exit(1);
            }
        }
    }
    for (flag, handler) in [
        ("--status", neon_manager_lib::cli_status as fn(&str) -> i32),
        ("--verify", neon_manager_lib::cli_verify),
        ("--uninstall", neon_manager_lib::cli_uninstall),
    ] {
        if let Some(i) = args.iter().position(|a| a == flag) {
            match args.get(i + 1) {
                Some(dir) => std::process::exit(handler(dir)),
                None => {
                    eprintln!("{flag} без папки игры");
                    std::process::exit(1);
                }
            }
        }
    }
    neon_manager_lib::run();
}
