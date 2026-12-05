//! Tauri-слой менеджера: команды и прогресс. Вся логика — в `neon-manager-core`
//! (её юнит-тесты гоняются без окна и без Tauri).
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use neon_manager_core::detect::{self, GameCheck, GameInfo};
use neon_manager_core::install::{self, InstallProgress, InstallResult};
use neon_manager_core::status::{self, StatusResult};
use neon_manager_core::uninstall::{self, UninstallResult};
use neon_manager_core::verify::{self, VerifyResult};

mod payload;

/// Состояние payload'а (UI показывает версию, набор языков и возможность скачать).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PayloadStatus {
    pub dir: String,
    pub exists: bool,
    pub version: Option<String>,
    pub langs: Vec<String>,
    /// Пакет можно скачать с GitHub Releases (иначе — только офлайн-папка).
    pub can_download: bool,
}

/// Проверка вручную выбранной папки: что не так и (если всё в порядке) info.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub check: GameCheck,
    pub game: Option<GameInfo>,
}

fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// Порядок поиска: явный путь → папка рядом с exe (офлайн/dev) → кэш.
/// Сеть здесь не нужна: скачивание — отдельная команда `ensure_payload`.
fn resolve_payload(explicit: Option<&str>) -> Result<PathBuf, String> {
    payload::resolve(&exe_dir(), explicit)
}

/// Статус пакета без скачивания (для старта окна и CLI `--status`).
fn payload_state(explicit: Option<&str>) -> PayloadStatus {
    let dir = match resolve_payload(explicit) {
        Ok(dir) => dir,
        Err(_) => payload::cache_payload_dir(),
    };
    let exists = dir.is_dir();
    let info = install::read_payload_info(&dir);
    let langs = if exists {
        install::available_langs(&dir)
    } else {
        Vec::new()
    };
    PayloadStatus {
        dir: dir.display().to_string(),
        exists,
        version: info.version.or_else(|| Some(payload::payload_version())),
        langs,
        can_download: true,
    }
}

/// Журнал менеджера: рядом с exe, а если папка только для чтения — в `%TEMP%`.
/// Формат — ISO-время + строка; пишется best-effort, установку не ломает.
fn log(line: &str) {
    let entry = format!("{} {}\n", neon_manager_core::manifest::now_iso8601(), line);
    let exe_log = exe_dir().join("NeonTranslatorDXManager.log");
    let temp_log = std::env::temp_dir().join("NeonTranslatorDXManager.log");
    for path in [exe_log, temp_log] {
        if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(&path) {
            let _ = file.write_all(entry.as_bytes());
            return;
        }
    }
}

/// База системной локали («de-DE» → «de»), без выбора дефолта.
/// Решает TS (`localeFromSystem`): он сверяется со списком LOCALES и падает
/// в `en`; зашивать здесь «только ru/en» нельзя — менеджер говорит на 11 языках.
#[tauri::command]
fn system_locale() -> String {
    let raw = {
        #[cfg(windows)]
        {
            use winreg::enums::HKEY_CURRENT_USER;
            use winreg::RegKey;
            RegKey::predef(HKEY_CURRENT_USER)
                .open_subkey("Control Panel\\International")
                .and_then(|k| k.get_value::<String, _>("LocaleName"))
                .unwrap_or_default()
        }
        #[cfg(not(windows))]
        {
            std::env::var("LANG").unwrap_or_default()
        }
    };
    let base = raw
        .split(|c: char| c == '-' || c == '_' || c == '.')
        .next()
        .unwrap_or("")
        .to_lowercase();
    base
}

/// Найти игру: env `TCNN_GAME_DIR` → Steam-библиотеки.
#[tauri::command]
fn detect_game() -> Option<GameInfo> {
    detect::detect_game()
}

/// Проверить папку, выбранную вручную («выбрать папку»).
#[tauri::command]
fn probe_game(path: String) -> ProbeResult {
    let dir = PathBuf::from(&path);
    let check = detect::probe_game(&dir);
    let game = if check.ok {
        let library = dir
            .ancestors()
            .nth(3)
            .map(PathBuf::from)
            .unwrap_or_default();
        detect::game_info_at(&dir, &library)
    } else {
        None
    };
    ProbeResult { check, game }
}

/// Payload: есть ли, какая версия, какие языки. Папка рядом с exe (dev/офлайн)
/// или скачанный кэш. Сеть не трогаем — для этого есть `ensure_payload`.
#[tauri::command]
fn payload_status() -> PayloadStatus {
    payload_state(None)
}

/// Скачать и распаковать пакет словарей (прогресс — событием `payload-progress`).
/// Уже валидный кэш той же версии не перекачивается.
#[tauri::command]
async fn ensure_payload(app: AppHandle) -> Result<PayloadStatus, String> {
    let dir = payload::ensure(&exe_dir(), None, |progress| {
        let _ = app.emit("payload-progress", progress);
    })
    .await?;
    log(&format!("payload ready: {}", dir.display()));
    Ok(payload_state(None))
}

/// Статус мода: установлен, версия, язык, число файлов, целостность.
#[tauri::command]
fn status_mod(game_dir: String) -> Result<StatusResult, String> {
    let result = status::status(Path::new(&game_dir)).map_err(|e| {
        log(&format!("status ERROR {}: {e}", game_dir));
        e.wire()
    })?;
    log(&format!(
        "status game={} installed={} version={} lang={} files={} integrity={}",
        game_dir,
        result.installed,
        result.version.as_deref().unwrap_or("-"),
        result.lang.as_deref().unwrap_or("-"),
        result.files,
        result.integrity.state
    ));
    Ok(result)
}

/// Установить мод. Прогресс уходит событием `mod-progress`.
#[tauri::command]
fn install_mod(
    app: AppHandle,
    game_dir: String,
    lang: String,
    payload_dir: Option<String>,
) -> Result<InstallResult, String> {
    let payload = resolve_payload(payload_dir.as_deref())?;
    let game = PathBuf::from(&game_dir);
    let result =
        install::install_with_progress(&game, &payload, &lang, &mut |progress: InstallProgress| {
            let _ = app.emit("mod-progress", progress);
        })
        .map_err(|e| {
            log(&format!("install ERROR {}: {e}", game_dir));
            e.wire()
        })?;
    log(&format!(
        "install game={} payload={} lang={} version={} copied={} skipped={} removed={}",
        game_dir,
        payload.display(),
        result.lang,
        result.payload_version.as_deref().unwrap_or("-"),
        result.copied,
        result.skipped,
        result.removed_stale.len()
    ));
    Ok(result)
}

/// Обновить установленный мод: заменить изменившиеся по sha256 файлы, убрать
/// исчезнувшие из пакета, сохранить язык. Идемпотентно.
#[tauri::command]
fn update_mod(
    app: AppHandle,
    game_dir: String,
    payload_dir: Option<String>,
) -> Result<InstallResult, String> {
    let payload = resolve_payload(payload_dir.as_deref())?;
    let game = PathBuf::from(&game_dir);
    let result =
        install::update_with_progress(&game, &payload, &mut |progress: InstallProgress| {
            let _ = app.emit("mod-progress", progress);
        })
        .map_err(|e| {
            log(&format!("update ERROR {}: {e}", game_dir));
            e.wire()
        })?;
    log(&format!(
        "update game={} payload={} lang={} version={} copied={} skipped={} removed={}",
        game_dir,
        payload.display(),
        result.lang,
        result.payload_version.as_deref().unwrap_or("-"),
        result.copied,
        result.skipped,
        result.removed_stale.len()
    ));
    Ok(result)
}

/// Удалить ровно поставленное (файлы манифеста при совпадении sha256).
#[tauri::command]
fn uninstall_mod(game_dir: String) -> Result<UninstallResult, String> {
    let result = uninstall::uninstall(Path::new(&game_dir)).map_err(|e| {
        log(&format!("uninstall ERROR {}: {e}", game_dir));
        e.wire()
    })?;
    log(&format!(
        "uninstall game={} deleted={} kept={} dirs={}",
        game_dir,
        result.deleted.len(),
        result.kept.len(),
        result.removed_dirs.len()
    ));
    Ok(result)
}

/// Сверить установку с манифестом (sha256 каждого файла).
#[tauri::command]
fn verify_mod(game_dir: String) -> Result<VerifyResult, String> {
    let result = verify::verify(Path::new(&game_dir)).map_err(|e| {
        log(&format!("verify ERROR {}: {e}", game_dir));
        e.wire()
    })?;
    log(&format!(
        "verify game={} installed={} ok={} checked={} missing={} modified={}",
        game_dir,
        result.installed,
        result.ok,
        result.checked,
        result.missing.len(),
        result.modified.len()
    ));
    Ok(result)
}

/// Запустить игру. Через Steam (`rungameid` — оверлей и DRM работают как
/// обычно), а если протокол не поднялся — напрямую exe из папки игры.
#[tauri::command]
fn launch_game(game_dir: String) -> Result<(), String> {
    let dir = PathBuf::from(&game_dir);
    if !detect::check_game_dir(Some(&dir)).ok {
        return Err("game-invalid".to_string());
    }
    log(&format!("launch game={game_dir}"));
    #[cfg(target_os = "windows")]
    {
        use neon_manager_core::STEAM_APP_ID;
        let uri = format!("steam://rungameid/{STEAM_APP_ID}");
        if std::process::Command::new("cmd")
            .args(["/C", "start", "", &uri])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
        let exe = dir.join(format!("{}.exe", neon_manager_core::GAME_FOLDER));
        if !exe.is_file() {
            return Err("game-invalid".to_string());
        }
        std::process::Command::new(exe)
            .current_dir(&dir)
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }
    #[allow(unreachable_code)]
    Err("запуск игры поддерживается только на Windows".to_string())
}

/// Открыть папку игры в Проводнике (только сама папка установки).
#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let dir = PathBuf::from(&path);
    if !detect::check_game_dir(Some(&dir)).ok {
        return Err("unsafe-path".to_string());
    }
    log(&format!("open-folder path={path}"));
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(&dir)
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }
    #[allow(unreachable_code)]
    Err("открытие папок поддерживается только на Windows".to_string())
}

/// Открыть внешнюю ссылку в браузере. Разрешены только адреса проекта:
/// вебвью не должен уметь запускать произвольные URL из UI/логов.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    const ALLOWED: [&str; 6] = [
        "https://github.com/Domovikx/",
        "https://domovikx.github.io/",
        // Кнопки «Открыть страницу в Steam»/«Поддержать перевод» (S1/подвал).
        "https://store.steampowered.com/app/3400350",
        "https://boosty.to/domovikx",
        "https://www.patreon.com/",
        // Руководство в Steam (когда появится — кнопка в подвале включится).
        "https://steamcommunity.com/",
    ];
    if !ALLOWED.iter().any(|prefix| url.starts_with(prefix)) {
        return Err(format!("ссылка не разрешена: {url}"));
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }
    #[allow(unreachable_code)]
    Err("открытие ссылок поддерживается только на Windows".to_string())
}

/// Строка в одинарных кавычках PowerShell (апостроф удваивается).
fn ps_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

/// Скрипт ярлыка: цель — текущий exe, рабочая папка — его папка, иконка — exe.
fn shortcut_script(exe: &Path, workdir: &Path) -> String {
    format!(
        concat!(
            "$ws = New-Object -ComObject WScript.Shell;\n",
            "$desktop = [Environment]::GetFolderPath('Desktop');\n",
            "$path = Join-Path $desktop 'NeonTranslatorDX Manager.lnk';\n",
            "$lnk = $ws.CreateShortcut($path);\n",
            "$lnk.TargetPath = {exe};\n",
            "$lnk.WorkingDirectory = {workdir};\n",
            "$lnk.IconLocation = {exe};\n",
            "$lnk.Description = 'NeonTranslatorDX Manager';\n",
            "$lnk.Save();\n",
            "Write-Output $path\n"
        ),
        exe = ps_quote(&exe.display().to_string()),
        workdir = ps_quote(&workdir.display().to_string()),
    )
}

/// Создать ярлык на рабочем столе, указывающий на текущий exe.
#[tauri::command]
fn create_shortcut() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| format!("не удалось найти exe: {e}"))?;
    let workdir = exe
        .parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| "у exe нет папки".to_string())?;
    log(&format!("shortcut exe={}", exe.display()));
    #[cfg(target_os = "windows")]
    {
        let script = shortcut_script(&exe, &workdir);
        let output = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                &script,
            ])
            .output()
            .map_err(|e| format!("powershell: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("powershell: {}", stderr.trim()));
        }
        let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if path.is_empty() || !Path::new(&path).is_file() {
            return Err(format!("ярлык не появился: {path}"));
        }
        log(&format!("shortcut created: {path}"));
        return Ok(path);
    }
    #[allow(unreachable_code)]
    Err("ярлыки поддерживаются только на Windows".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            system_locale,
            detect_game,
            probe_game,
            payload_status,
            ensure_payload,
            create_shortcut,
            status_mod,
            install_mod,
            update_mod,
            uninstall_mod,
            verify_mod,
            launch_game,
            open_folder,
            open_url
        ])
        .run(tauri::generate_context!())
        .expect("ошибка запуска NeonTranslatorDX Manager");
}

// ---------------------------------------------------------------------------
// CLI: поддержка и E2E (в реальную игру без явного пути не ходит)
// ---------------------------------------------------------------------------

/// Payload для CLI: явный `--payload`, папка рядом с exe или скачивание в кэш.
/// `--status/--verify/--uninstall` сюда не ходят — им сеть не нужна.
fn cli_ensure_payload(explicit: Option<&str>) -> Result<PathBuf, String> {
    let mut last = String::new();
    let dir = tauri::async_runtime::block_on(payload::ensure(&exe_dir(), explicit, |progress| {
        let phase = progress.phase.clone();
        if phase == "extract" {
            if last != phase {
                eprintln!("распаковка пакета…");
                last = phase;
            }
        } else if let Some(total) = progress.total {
            let percent = progress.downloaded * 100 / total.max(1);
            if percent % 10 == 0 && last != format!("download {percent}") {
                eprintln!(
                    "скачивание: {} / {} МБ ({percent}%)",
                    progress.downloaded / 1_048_576,
                    total / 1_048_576
                );
                last = format!("download {percent}");
            }
        }
    }))?;
    println!("payload: {}", dir.display());
    Ok(dir)
}

/// `--install <game> [lang]`: поставить мод из payload (по умолчанию `ru`).
pub fn cli_install(game: &str, lang: &str, payload_arg: Option<String>) -> i32 {
    let payload = match cli_ensure_payload(payload_arg.as_deref()) {
        Ok(dir) => dir,
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            return 1;
        }
    };
    match install::install(Path::new(game), &payload, lang) {
        Ok(result) => {
            println!(
                "установлено: {} файлов, записано {}, язык {}, версия {}",
                result.files.len(),
                result.copied,
                result.lang,
                result.payload_version.as_deref().unwrap_or("-")
            );
            println!("манифест: {}", result.manifest_path);
            0
        }
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            1
        }
    }
}

/// `--update <game>`: обновить установленное из payload (кэш/рядом с exe).
pub fn cli_update(game: &str, payload_arg: Option<String>) -> i32 {
    let payload = match cli_ensure_payload(payload_arg.as_deref()) {
        Ok(dir) => dir,
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            return 1;
        }
    };
    match install::update(Path::new(game), &payload) {
        Ok(result) => {
            println!(
                "обновлено: язык {}, версия {}, записано {}, пропущено {}, удалено {}",
                result.lang,
                result.payload_version.as_deref().unwrap_or("-"),
                result.copied,
                result.skipped,
                result.removed_stale.len()
            );
            for path in &result.removed_stale {
                println!("  удалено: {path}");
            }
            0
        }
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            1
        }
    }
}

/// `--status <game>`: напечатать статус и код 0/2.
pub fn cli_status(game: &str) -> i32 {
    match status::status(Path::new(game)) {
        Ok(result) => {
            println!(
                "установлен: {}, версия: {}, язык: {}, файлов: {}, целостность: {} (нет {}, изменено {})",
                result.installed,
                result.version.as_deref().unwrap_or("-"),
                result.lang.as_deref().unwrap_or("-"),
                result.files,
                result.integrity.state,
                result.integrity.missing,
                result.integrity.modified
            );
            if result.installed && result.integrity.state == "ok" {
                0
            } else {
                2
            }
        }
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            1
        }
    }
}

/// `--uninstall <game>`: удалить поставленное из CLI.
pub fn cli_uninstall(game: &str) -> i32 {
    match uninstall::uninstall(Path::new(game)) {
        Ok(result) => {
            // user-config.json — осознанно сохранённые настройки, не ошибка.
            let leftovers: Vec<&String> = result
                .kept
                .iter()
                .filter(|p| !p.ends_with("user-config.json"))
                .collect();
            println!(
                "удалено {}, оставлено {}, папок {}, манифест удалён: {}",
                result.deleted.len(),
                result.kept.len(),
                result.removed_dirs.len(),
                result.manifest_deleted
            );
            for path in &result.kept {
                if path.ends_with("user-config.json") {
                    println!("  настройки сохранены: {path}");
                } else {
                    println!("  оставлено: {path}");
                }
            }
            if leftovers.is_empty() {
                0
            } else {
                2
            }
        }
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            1
        }
    }
}

/// `--shortcut`: создать ярлык на рабочем столе (та же команда, что кнопка UI).
pub fn cli_shortcut() -> i32 {
    match create_shortcut() {
        Ok(path) => {
            println!("ярлык: {path}");
            0
        }
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            1
        }
    }
}

/// `--verify <game>`: сверить установку с манифестом из CLI.
pub fn cli_verify(game: &str) -> i32 {
    match verify::verify(Path::new(game)) {
        Ok(result) => {
            println!(
                "установлен: {}, цел: {}, проверено: {}, нет: {}, изменено: {}, лишних: {}",
                result.installed,
                result.ok,
                result.checked,
                result.missing.len(),
                result.modified.len(),
                result.unlisted.len()
            );
            for path in &result.missing {
                println!("  нет: {path}");
            }
            for item in &result.modified {
                println!("  изменён: {}", item.path);
            }
            if result.ok {
                0
            } else {
                2
            }
        }
        Err(error) => {
            eprintln!("ОШИБКА: {error}");
            1
        }
    }
}

fn copy_tree(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_tree(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// `--selftest [payload]`: E2E собранного бинаря во временной папке:
/// install → status(ok) → update меньшим payload (лишний файл удалён) →
/// verify(ok) → uninstall(пусто). Реальную игру не трогает.
pub fn selftest(payload_arg: Option<String>) -> i32 {
    let payload = match cli_ensure_payload(payload_arg.as_deref()) {
        Ok(dir) => dir,
        Err(error) => {
            eprintln!("SELFTEST FAIL: payload: {error}");
            return 1;
        }
    };
    if let Err(e) = install::validate_payload(&payload) {
        eprintln!("SELFTEST FAIL: payload: {e}");
        return 1;
    }

    let root = std::env::temp_dir().join(format!("ntdx-manager-selftest-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let work = root.join("payload");
    if let Err(e) = copy_tree(&payload, &work) {
        eprintln!("SELFTEST FAIL: copy payload: {e}");
        let _ = fs::remove_dir_all(&root);
        return 1;
    }
    let game = root.join("game");
    let data = game
        .join(neon_manager_core::GAME_DATA_FOLDER)
        .join("Managed");
    if let Err(e) = fs::create_dir_all(&data) {
        eprintln!("SELFTEST FAIL: temp: {e}");
        let _ = fs::remove_dir_all(&root);
        return 1;
    }
    let _ = fs::write(
        game.join(format!("{}.exe", neon_manager_core::GAME_FOLDER)),
        b"selftest",
    );
    let _ = fs::write(data.join("Assembly-CSharp.dll"), b"selftest");

    println!("SELFTEST dir: {}", game.display());
    println!(
        "SELFTEST payload: {} (копия во временной папке)",
        payload.display()
    );

    let langs = install::available_langs(&work);
    let lang = if langs.iter().any(|l| l == "ru") {
        "ru"
    } else {
        langs.first().map(String::as_str).unwrap_or("en")
    };
    let expected_version = install::read_payload_info(&work).version;

    let fail = |stage: &str, error: String| -> i32 {
        eprintln!("SELFTEST FAIL: {stage}: {error}");
        let _ = fs::remove_dir_all(&root);
        1
    };

    // 1. Установка.
    let install_result = match install::install(&game, &work, lang) {
        Ok(result) => result,
        Err(e) => return fail("install", e.wire()),
    };
    println!(
        "SELFTEST install: {} файлов, {} записано, язык {}",
        install_result.files.len(),
        install_result.copied,
        install_result.lang
    );

    // 2. Статус: установлен, версия пакета, целостность ok.
    let status_ok = match status::status(&game) {
        Ok(result) => result,
        Err(e) => return fail("status", e.wire()),
    };
    if !status_ok.installed || status_ok.integrity.state != "ok" {
        return fail(
            "status",
            format!(
                "installed={} state={}",
                status_ok.installed, status_ok.integrity.state
            ),
        );
    }
    if status_ok.version != expected_version {
        return fail(
            "status",
            format!("версия {:?} != {:?}", status_ok.version, expected_version),
        );
    }
    println!(
        "SELFTEST status: installed, version {}, lang {}, files {}, integrity ok",
        status_ok.version.as_deref().unwrap_or("-"),
        status_ok.lang.as_deref().unwrap_or("-"),
        status_ok.files
    );

    // 3. Обновление меньшим пакетом: убираем один словарь.
    let mod_path = work
        .join(neon_manager_core::MODS_FOLDER)
        .join(neon_manager_core::MOD_FOLDER);
    let mut dats: Vec<String> = fs::read_dir(&mod_path)
        .map(|entries| {
            entries
                .flatten()
                .map(|entry| entry.file_name().to_string_lossy().to_string())
                .filter(|name| name.starts_with("patch_") && name.ends_with(".dat"))
                .collect()
        })
        .unwrap_or_default();
    dats.sort();
    let Some(removed_name) = dats.last().cloned() else {
        return fail("update", "в payload нет patch_*.dat".to_string());
    };
    if let Err(e) = fs::remove_file(mod_path.join(&removed_name)) {
        return fail("update", format!("{removed_name}: {e}"));
    }
    // Версию пакета сдвигаем, чтобы статус показал новую.
    let update_version = format!(
        "{}.1",
        expected_version.clone().unwrap_or_else(|| "0".to_string())
    );
    let _ = fs::write(
        work.join(neon_manager_core::PAYLOAD_INFO),
        format!(
            "{{\"version\":\"{}\",\"langs\":{}}}\n",
            update_version,
            serde_json::to_string(&install::available_langs(&work)).unwrap_or_else(|_| "[]".into())
        ),
    );
    let expected_stale = format!(
        "{}/{}/{}",
        neon_manager_core::MODS_FOLDER,
        neon_manager_core::MOD_FOLDER,
        removed_name
    );

    let update_result = match install::update(&game, &work) {
        Ok(result) => result,
        Err(e) => return fail("update", e.wire()),
    };
    if !update_result.removed_stale.contains(&expected_stale) {
        return fail(
            "update",
            format!("лишний файл не удалён: {:?}", update_result.removed_stale),
        );
    }
    if update_result.payload_version.as_deref() != Some(update_version.as_str()) {
        return fail(
            "update",
            format!("версия {:?}", update_result.payload_version),
        );
    }
    println!(
        "SELFTEST update: удалён {}, записано {}, пропущено {}, версия {}",
        expected_stale, update_result.copied, update_result.skipped, update_version
    );

    // 4. Повторный прогон идемпотентен.
    let again = match install::update(&game, &work) {
        Ok(result) => result,
        Err(e) => return fail("update-again", e.wire()),
    };
    if again.copied != 0 || !again.removed_stale.is_empty() {
        return fail(
            "update-again",
            format!("copied={} removed={:?}", again.copied, again.removed_stale),
        );
    }
    println!("SELFTEST update again: 0 записей (идемпотентно)");

    // 5. Целостность и статус после обновления.
    let verified = match verify::verify(&game) {
        Ok(result) => result,
        Err(e) => return fail("verify", e.wire()),
    };
    if !verified.ok {
        return fail("verify", format!("{:?}", verified));
    }
    println!("SELFTEST verify: OK ({} файлов)", verified.checked);

    // 6. Удаление: пусто, маркеры игры целы.
    let removed = match uninstall::uninstall(&game) {
        Ok(result) => result,
        Err(e) => return fail("uninstall", e.wire()),
    };
    println!(
        "SELFTEST uninstall: удалено {}, папок {}",
        removed.deleted.len(),
        removed.removed_dirs.len()
    );
    let leftovers: Vec<String> = [
        game.join(neon_manager_core::LOADER),
        game.join(neon_manager_core::MODS_FOLDER),
        neon_manager_core::manifest_path(&game),
    ]
    .iter()
    .filter(|path| path.exists())
    .map(|path| path.display().to_string())
    .collect();
    let game_intact = game
        .join(format!("{}.exe", neon_manager_core::GAME_FOLDER))
        .is_file();

    let _ = fs::remove_dir_all(&root);
    if !leftovers.is_empty() || !game_intact {
        eprintln!("SELFTEST FAIL: остатки {leftovers:?}, игра цела: {game_intact}");
        return 1;
    }
    println!("SELFTEST PASS: после удаления пусто, файлы игры целы");
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn powershell_quotes_apostrophes() {
        assert_eq!(ps_quote(r"C:\Games\O'Brien"), r"'C:\Games\O''Brien'");
    }

    #[test]
    fn shortcut_script_points_at_current_exe() {
        let exe = Path::new(r"C:\Users\demo\Downloads\NeonTranslatorDXManager-2026.12.05.exe");
        let dir = Path::new(r"C:\Users\demo\Downloads");
        let script = shortcut_script(exe, dir);
        assert!(script.contains(
            r"$lnk.TargetPath = 'C:\Users\demo\Downloads\NeonTranslatorDXManager-2026.12.05.exe';"
        ));
        assert!(script.contains(r"$lnk.WorkingDirectory = 'C:\Users\demo\Downloads';"));
        assert!(script.contains("$lnk.Save();"));
        assert!(script.contains("NeonTranslatorDX Manager.lnk"));
    }
}
