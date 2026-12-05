//! Миграция со старого NSIS-менеджера (`%LOCALAPPDATA%\NeonTranslatorDX Manager`).
//!
//! После перехода на портативный exe старая установка остаётся: каталог,
//! `uninstall.exe`, ярлык в меню «Пуск» и запись в списке приложений.
//! Запущенная по привычке, она показывает устаревшие тексты (F9) и держит
//! распакованный `payload/` (~21 МБ). Модуль только описывает старую установку
//! и умеет убрать её файлы; тихий запуск `uninstall.exe /S` и реестр — в
//! Tauri-слое (там же, где `winreg`).

use std::fs;
use std::path::{Path, PathBuf};

/// Имя каталога старого установщика (= NSIS product name).
pub const LEGACY_FOLDER: &str = "NeonTranslatorDX Manager";

/// Имя ярлыка старого менеджера (рабочий стол и меню «Пуск»).
pub const SHORTCUT_NAME: &str = "NeonTranslatorDX Manager.lnk";

/// Найденная старая установка. `present` — есть каталог, ярлык или uninstaller.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LegacyInstall {
    pub dir: PathBuf,
    pub uninstaller: Option<PathBuf>,
    pub shortcuts: Vec<PathBuf>,
    pub present: bool,
}

/// Что реально удалось удалить / что осталось (для лога и UI).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LegacyCleanup {
    pub removed: Vec<String>,
    pub failed: Vec<String>,
}

/// Каталог старой установки: `%LOCALAPPDATA%\NeonTranslatorDX Manager`.
pub fn legacy_dir(local_appdata: &Path) -> PathBuf {
    local_appdata.join(LEGACY_FOLDER)
}

/// Ярлыки старого менеджера в меню «Пуск» (оба варианта раскладки NSIS).
pub fn start_menu_shortcuts(appdata: &Path) -> Vec<PathBuf> {
    let programs = appdata
        .join("Microsoft")
        .join("Windows")
        .join("Start Menu")
        .join("Programs");
    vec![
        programs.join(SHORTCUT_NAME),
        programs.join(LEGACY_FOLDER).join(SHORTCUT_NAME),
    ]
}

/// `uninstall.exe` старой установки (NSIS пишет имя в нижнем регистре; на
/// Windows регистр не важен, но проверяем оба, чтобы тест шёл и на Linux).
pub fn uninstaller(dir: &Path) -> Option<PathBuf> {
    ["uninstall.exe", "Uninstall.exe"]
        .iter()
        .map(|name| dir.join(name))
        .find(|path| path.is_file())
}

/// Описать старую установку по каталогу и списку ярлыков.
pub fn detect(dir: &Path, shortcuts: &[PathBuf]) -> LegacyInstall {
    let uninstaller = uninstaller(dir);
    let present = dir.is_dir() || shortcuts.iter().any(|path| path.is_file());
    LegacyInstall {
        dir: dir.to_path_buf(),
        uninstaller,
        shortcuts: shortcuts.to_vec(),
        present,
    }
}

/// Убрать файлы старой установки: каталог (вместе с `payload/`), ярлыки и
/// опустевшую папку в «Пуск». Ошибки не скрываем — они попадают в `failed`.
pub fn cleanup(dir: &Path, shortcuts: &[PathBuf]) -> LegacyCleanup {
    let mut result = LegacyCleanup::default();
    if dir.exists() {
        match fs::remove_dir_all(dir) {
            Ok(()) => result.removed.push(dir.display().to_string()),
            Err(error) => result.failed.push(format!("{}: {error}", dir.display())),
        }
    }
    for shortcut in shortcuts {
        if !shortcut.exists() {
            continue;
        }
        match fs::remove_file(shortcut) {
            Ok(()) => result.removed.push(shortcut.display().to_string()),
            Err(error) => result
                .failed
                .push(format!("{}: {error}", shortcut.display())),
        }
    }
    // Пустая папка «NeonTranslatorDX Manager» в меню «Пуск» — мусор после ярлыка.
    if let Some(parent) = shortcuts
        .first()
        .and_then(|shortcut| shortcut.parent())
        .filter(|parent| parent.file_name().and_then(|name| name.to_str()) == Some(LEGACY_FOLDER))
    {
        let _ = fs::remove_dir(parent);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TempDir;

    fn touch(path: &Path) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, b"x").unwrap();
    }

    #[test]
    fn finds_legacy_folder_uninstaller_and_shortcuts() {
        let tmp = TempDir::new("legacy-detect");
        let dir = tmp.path().join("NeonTranslatorDX Manager");
        fs::create_dir_all(dir.join("payload/mods")).unwrap();
        touch(&dir.join("uninstall.exe"));
        let programs = tmp.path().join("Programs");
        let shortcuts = vec![programs.join(SHORTCUT_NAME)];
        touch(&shortcuts[0]);

        let install = detect(&dir, &shortcuts);
        assert!(install.present);
        assert_eq!(install.uninstaller, Some(dir.join("uninstall.exe")));
        assert_eq!(install.shortcuts, shortcuts);
    }

    #[test]
    fn no_legacy_install_is_not_present() {
        let tmp = TempDir::new("legacy-none");
        let dir = tmp.path().join("NeonTranslatorDX Manager");
        let shortcuts = vec![tmp.path().join(SHORTCUT_NAME)];
        let install = detect(&dir, &shortcuts);
        assert!(!install.present);
        assert!(install.uninstaller.is_none());
    }

    #[test]
    fn cleanup_removes_folder_payload_and_shortcut() {
        let tmp = TempDir::new("legacy-cleanup");
        let dir = tmp.path().join("NeonTranslatorDX Manager");
        fs::create_dir_all(dir.join("payload")).unwrap();
        touch(&dir.join("payload/dwmapi.dll"));
        touch(&dir.join("uninstall.exe"));
        let programs = tmp.path().join("Programs");
        let shortcut = programs.join(LEGACY_FOLDER).join(SHORTCUT_NAME);
        touch(&shortcut);

        let result = cleanup(&dir, &[shortcut.clone()]);
        assert!(result.failed.is_empty(), "{result:?}");
        assert!(!dir.exists(), "каталог старого менеджера должен исчезнуть");
        assert!(!shortcut.exists());
        assert!(
            !shortcut.parent().unwrap().exists(),
            "пустая папка в «Пуск»"
        );
        assert!(result.removed.len() >= 2);
    }

    #[test]
    fn cleanup_of_missing_paths_is_quiet() {
        let tmp = TempDir::new("legacy-missing");
        let dir = tmp.path().join("NeonTranslatorDX Manager");
        let shortcut = tmp.path().join(SHORTCUT_NAME);
        let result = cleanup(&dir, &[shortcut]);
        assert!(result.failed.is_empty());
        assert!(result.removed.is_empty());
    }
}
