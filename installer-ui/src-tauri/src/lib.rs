//! Tauri-слой менеджера: команды и прогресс. Вся логика — в `neon-manager-core`
//! (её юнит-тесты гоняются без окна и без Tauri).
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use neon_manager_core::detect::{self, GameCheck, GameInfo};
use neon_manager_core::fsutil;
use neon_manager_core::install::{self, InstallProgress, InstallResult};
use neon_manager_core::legacy;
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

/// Имя копии в профиле. Именно с пробелом: диспетчер задач и Проводник
/// показывают «NeonTranslatorDX Manager», а не безликое «Manager» (BUG-0064).
const MANAGER_COPY_NAME: &str = "NeonTranslatorDX Manager.exe";

/// Имя копии прошлых сборок: убираем, чтобы в профиле не жили две копии
/// (удалить запущенную нельзя — дочистим при следующем старте).
const LEGACY_MANAGER_COPY_NAME: &str = "Manager.exe";

/// Куда портативный exe копирует себя:
/// `%LOCALAPPDATA%\NeonTranslatorDX\NeonTranslatorDX Manager.exe`.
/// Ярлык указывает на копию, поэтому чистка `Downloads` его не ломает.
fn manager_copy_path() -> PathBuf {
    payload::cache_base().join(MANAGER_COPY_NAME)
}

fn legacy_manager_copy_path() -> PathBuf {
    payload::cache_base().join(LEGACY_MANAGER_COPY_NAME)
}

/// Убрать копию под старым именем, если она не запущена (Windows не даёт
/// удалить работающий exe — тогда просто оставляем до следующего старта).
fn remove_legacy_manager_copy(current: &Path) {
    let legacy = legacy_manager_copy_path();
    if !legacy.is_file() || same_file(current, &legacy) {
        return;
    }
    match fs::remove_file(&legacy) {
        Ok(()) => log(&format!(
            "manager copy legacy removed: {}",
            legacy.display()
        )),
        Err(error) => log(&format!(
            "manager copy legacy NOT removed {}: {error}",
            legacy.display()
        )),
    }
}

/// Одинаковый ли это файл (Windows: без учёта регистра; сравнение канонических
/// путей, чтобы `C:\X` и `c:\x` считались одним).
fn same_file(a: &Path, b: &Path) -> bool {
    if a == b {
        return true;
    }
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(left), Ok(right)) => {
            let norm = |path: &Path| path.to_string_lossy().to_lowercase();
            norm(&left) == norm(&right)
        }
        _ => false,
    }
}

/// Результат самокопирования (UI показывает одну строку без модалок).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagerCopyStatus {
    /// Куда сохранена копия (или куда пытались сохранить).
    pub path: String,
    /// Копия только что создана/обновлена.
    pub copied: bool,
    /// Копия уже была и совпадает по sha256.
    pub up_to_date: bool,
    /// Текст ошибки, если скопировать не удалось.
    pub error: Option<String>,
}

/// Переписать уже существующий ярлык на рабочем столе так, чтобы он вёл на
/// копию. Мёртвый ярлык из `Downloads` чинится сам; новый не создаётся.
fn repair_existing_shortcut(exe: &Path) {
    #[cfg(not(target_os = "windows"))]
    let _ = exe;
    #[cfg(target_os = "windows")]
    {
        let Some(workdir) = exe.parent() else {
            return;
        };
        let script = format!(
            concat!(
                "$ws = New-Object -ComObject WScript.Shell;\n",
                "$desktop = [Environment]::GetFolderPath('Desktop');\n",
                "$path = Join-Path $desktop 'NeonTranslatorDX Manager.lnk';\n",
                "if (Test-Path -LiteralPath $path) {{\n",
                "  $lnk = $ws.CreateShortcut($path);\n",
                "  $lnk.TargetPath = {exe};\n",
                "  $lnk.WorkingDirectory = {workdir};\n",
                "  $lnk.IconLocation = {exe};\n",
                "  $lnk.Save();\n",
                "  Write-Output $path;\n",
                "}}\n"
            ),
            exe = ps_quote(&exe.display().to_string()),
            workdir = ps_quote(&workdir.display().to_string()),
        );
        let output = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                &script,
            ])
            .output();
        if let Ok(output) = output {
            let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !path.is_empty() {
                log(&format!("shortcut repaired: {path}"));
            }
        }
    }
}

/// Скопировать текущий exe в `%LOCALAPPDATA%\NeonTranslatorDX\NeonTranslatorDX Manager.exe`
/// (atomic: `.part` → rename). Запуск из самой копии и одинаковый sha256 —
/// без работы. Ошибка не валит менеджер: UI предупредит «не удаляйте exe».
/// Сразу после копии снимаем `Zone.Identifier`: файл из `Downloads` несёт
/// Mark-of-the-Web, и без этого ярлык снова показал бы предупреждение Windows
/// (BUG-0062).
fn install_manager_copy() -> ManagerCopyStatus {
    let target = manager_copy_path();
    let target_text = target.display().to_string();
    let Ok(current) = std::env::current_exe() else {
        return ManagerCopyStatus {
            path: target_text,
            copied: false,
            up_to_date: false,
            error: Some("не удалось определить путь текущего exe".to_string()),
        };
    };
    if same_file(&current, &target) {
        // Запуск из копии: старый MotW мог остаться от прошлой сборки.
        fsutil::strip_motw(&target);
        remove_legacy_manager_copy(&current);
        return ManagerCopyStatus {
            path: target_text,
            copied: false,
            up_to_date: true,
            error: None,
        };
    }
    let same_bytes = match (fsutil::sha256_file(&current), fsutil::sha256_file(&target)) {
        (Ok(left), Ok(right)) => left == right,
        _ => false,
    };
    if same_bytes {
        fsutil::strip_motw(&target);
        remove_legacy_manager_copy(&current);
        repair_existing_shortcut(&target);
        return ManagerCopyStatus {
            path: target_text,
            copied: false,
            up_to_date: true,
            error: None,
        };
    }
    match fsutil::copy_atomic(&current, &target) {
        Ok(()) => {
            let motw_removed = fsutil::strip_motw(&target);
            log(&format!(
                "manager copy: {} (motw removed: {motw_removed})",
                target.display()
            ));
            remove_legacy_manager_copy(&current);
            repair_existing_shortcut(&target);
            ManagerCopyStatus {
                path: target_text,
                copied: true,
                up_to_date: false,
                error: None,
            }
        }
        Err(error) => {
            log(&format!(
                "manager copy FAILED {}: {error}",
                target.display()
            ));
            ManagerCopyStatus {
                path: target_text,
                copied: false,
                up_to_date: false,
                error: Some(error.to_string()),
            }
        }
    }
}

/// Создать (или обновить) копию себя при старте.
#[tauri::command]
fn ensure_manager_copy() -> ManagerCopyStatus {
    install_manager_copy()
}

/// Старая установка NSIS: каталог, uninstaller, ярлык «Пуск», реестр.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyManagerStatus {
    pub present: bool,
    pub dir: String,
    pub uninstaller: Option<String>,
}

/// Итог удаления старого менеджера.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyRemoveResult {
    pub removed: Vec<String>,
    pub failed: Vec<String>,
    pub uninstaller_started: bool,
}

fn local_appdata() -> PathBuf {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
}

fn appdata() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| local_appdata().join("Roaming"))
}

fn legacy_paths() -> (PathBuf, Vec<PathBuf>) {
    (
        legacy::legacy_dir(&local_appdata()),
        legacy::start_menu_shortcuts(&appdata()),
    )
}

#[cfg(windows)]
fn legacy_registry_key() -> Option<winreg::RegKey> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;
    const KEY: &str =
        "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NeonTranslatorDX Manager";
    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        if let Ok(key) = RegKey::predef(hive).open_subkey(KEY) {
            return Some(key);
        }
    }
    None
}

#[cfg(not(windows))]
fn legacy_registry_key() -> Option<()> {
    None
}

/// Удалить запись старого менеджера из списка приложений (HKCU; HKLM — если
/// прав хватит). Возвращает число удалённых ключей.
#[cfg(windows)]
fn delete_legacy_registry() -> usize {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;
    const KEY: &str =
        "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NeonTranslatorDX Manager";
    let mut removed = 0;
    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        if RegKey::predef(hive).delete_subkey_all(KEY).is_ok() {
            removed += 1;
        }
    }
    removed
}

#[cfg(not(windows))]
fn delete_legacy_registry() -> usize {
    0
}

/// Найти старую установку при старте (ничего не удаляем — только сообщаем).
#[tauri::command]
fn legacy_manager_status() -> LegacyManagerStatus {
    let (dir, shortcuts) = legacy_paths();
    let found = legacy::detect(&dir, &shortcuts);
    let present = found.present || legacy_registry_key().is_some();
    if present {
        log(&format!("legacy manager found: {}", dir.display()));
    }
    LegacyManagerStatus {
        present,
        dir: dir.display().to_string(),
        uninstaller: found
            .uninstaller
            .as_ref()
            .map(|path| path.display().to_string()),
    }
}

/// Тихий запуск `uninstall.exe /S` и ожидание до 60 с (NSIS может работать
/// из временной копии, поэтому после выхода процесса ждём исчезновения папки).
fn run_legacy_uninstaller(exe: &Path) -> Result<(), String> {
    let mut child = std::process::Command::new(exe)
        .arg("/S")
        .current_dir(exe.parent().unwrap_or_else(|| Path::new(".")))
        .spawn()
        .map_err(|error| format!("{}: {error}", exe.display()))?;
    let wait_until = Instant::now() + Duration::from_secs(60);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < wait_until => {
                std::thread::sleep(Duration::from_millis(200));
            }
            Ok(None) => {
                let _ = child.kill();
                break;
            }
            Err(_) => break,
        }
    }
    // NSIS uninstaller удаляет себя в конце; даём ему несколько секунд.
    let dir = exe.parent().unwrap_or_else(|| Path::new("."));
    let vanish_until = Instant::now() + Duration::from_secs(30);
    while dir.exists() && Instant::now() < vanish_until {
        std::thread::sleep(Duration::from_millis(200));
    }
    Ok(())
}

/// Убрать старый менеджер: uninstaller `/S`, затем остатки каталога и ярлыков,
/// запись в списке приложений и старое распакованное `payload/` версии до
/// портативного менеджера. Молча не удаляем — команду зовёт только кнопка UI.
#[tauri::command]
fn remove_legacy_manager() -> LegacyRemoveResult {
    let (dir, shortcuts) = legacy_paths();
    let found = legacy::detect(&dir, &shortcuts);
    let mut result = LegacyRemoveResult {
        removed: Vec::new(),
        failed: Vec::new(),
        uninstaller_started: false,
    };
    if let Some(uninstaller) = found.uninstaller.as_deref() {
        result.uninstaller_started = true;
        if let Err(error) = run_legacy_uninstaller(uninstaller) {
            result.failed.push(error);
        }
    }
    let cleaned = legacy::cleanup(&dir, &shortcuts);
    result.removed.extend(cleaned.removed);
    result.failed.extend(cleaned.failed);
    let registry_removed = delete_legacy_registry();
    if registry_removed > 0 {
        result
            .removed
            .push("реестр: NeonTranslatorDX Manager".to_string());
    }
    // До версионного кэша старый бандл мог оставить `\NeonTranslatorDX\payload`.
    let old_cache_payload = payload::cache_base().join("payload");
    if old_cache_payload.exists() {
        match fs::remove_dir_all(&old_cache_payload) {
            Ok(()) => result.removed.push(old_cache_payload.display().to_string()),
            Err(error) => result
                .failed
                .push(format!("{}: {error}", old_cache_payload.display())),
        }
    }
    log(&format!(
        "legacy remove: removed={} failed={} uninstaller={}",
        result.removed.len(),
        result.failed.len(),
        result.uninstaller_started
    ));
    result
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

/// Куда должен вести ярлык: сохранённая копия в профиле (её не унесёт чистка
/// `Downloads`), а если копии нет — текущий exe.
fn shortcut_target() -> PathBuf {
    let copy = manager_copy_path();
    if copy.is_file() {
        return copy;
    }
    std::env::current_exe().unwrap_or(copy)
}

/// Путь уже существующего ярлыка на рабочем столе (None — нет или не Windows).
/// Нужен, чтобы UI после перезапуска показывал «Ярлык создан», а не кнопку.
fn existing_shortcut() -> Option<String> {
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
    #[cfg(target_os = "windows")]
    {
        let output = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                concat!(
                    "$desktop = [Environment]::GetFolderPath('Desktop');\n",
                    "$path = Join-Path $desktop 'NeonTranslatorDX Manager.lnk';\n",
                    "if (Test-Path -LiteralPath $path) { Write-Output $path }\n"
                ),
            ])
            .output()
            .ok()?;
        let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if path.is_empty() {
            None
        } else {
            Some(path)
        }
    }
}

/// `shortcut_status`: путь существующего ярлыка (или null).
#[tauri::command]
fn shortcut_status() -> Option<String> {
    existing_shortcut()
}

/// Создать ярлык на рабочем столе, указывающий на копию в профиле (BUG-0055).
#[tauri::command]
fn create_shortcut() -> Result<String, String> {
    let exe = shortcut_target();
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
            ensure_manager_copy,
            legacy_manager_status,
            remove_legacy_manager,
            create_shortcut,
            shortcut_status,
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
            if result.deleted.is_empty() && result.removed_dirs.is_empty() && result.kept.is_empty()
            {
                println!("нечего удалять: мод не установлен и остатков нет");
                return 0;
            }
            println!(
                "удалено {}, оставлено {}, папок {}, манифест удалён: {}",
                result.deleted.len(),
                result.kept.len(),
                result.removed_dirs.len(),
                result.manifest_deleted
            );
            for path in &result.kept {
                println!("  оставлено: {path}");
            }
            if result.kept.is_empty() {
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

/// `--manager-copy`: скопировать exe в профиль (та же команда, что при старте).
pub fn cli_manager_copy() -> i32 {
    let status = install_manager_copy();
    if let Some(error) = status.error {
        eprintln!("ОШИБКА копирования: {error}");
        return 1;
    }
    println!(
        "менеджер: {}{}",
        status.path,
        if status.copied {
            " (скопирован)"
        } else {
            " (актуален)"
        }
    );
    0
}

/// `--legacy-status`: есть ли старый NSIS-менеджер (для E2E/поддержки).
pub fn cli_legacy_status() -> i32 {
    let status = legacy_manager_status();
    println!(
        "старый менеджер: {}{}",
        if status.present {
            "найден"
        } else {
            "не найден"
        },
        status
            .uninstaller
            .as_deref()
            .map(|path| format!(" ({path})"))
            .unwrap_or_default()
    );
    if status.present {
        2
    } else {
        0
    }
}

/// `--remove-old-manager`: тихо снести старый NSIS-менеджер (для E2E/поддержки).
pub fn cli_remove_legacy_manager() -> i32 {
    let result = remove_legacy_manager();
    for path in &result.removed {
        println!("удалено: {path}");
    }
    for error in &result.failed {
        eprintln!("не удалось: {error}");
    }
    if result.failed.is_empty() {
        println!("старый менеджер удалён");
        0
    } else {
        2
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
    fn manager_copy_name_is_human_readable() {
        assert_eq!(
            manager_copy_path()
                .file_name()
                .and_then(|name| name.to_str()),
            Some(MANAGER_COPY_NAME)
        );
        assert_eq!(MANAGER_COPY_NAME, "NeonTranslatorDX Manager.exe");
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
