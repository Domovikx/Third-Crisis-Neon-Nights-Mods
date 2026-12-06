//! Единый пакет релиза (`NeonTranslatorDX-Full-v<V>.7z`) — скачивание по
//! требованию и кэш.
//!
//! Exe менеджера остаётся маленьким: словари не вшиты. При первом
//! «Установить» пакет скачивается с GitHub Releases (докачка по Range,
//! прогресс в UI), сверяется по sha256 и распаковывается в
//! `%LOCALAPPDATA%\NeonTranslatorDX\payload-<V>\` (temp → rename).
//!
//! Тот же архив ставится руками: в корне `dwmapi.dll`, `mods/NeonTranslatorDX/`,
//! `payload.json`, `README-INSTALL.md`, `fomod/`. Установка в игру копирует
//! только лоадер и папку мода (`install::should_install`).
//!
//! Источники по приоритету:
//!   1. явный `--payload <dir>` / `payload_dir` из UI;
//!   2. папка `payload/` рядом с exe (dev и ручная установка — без сети);
//!   3. скачанный кэш;
//!   4. скачивание (только `ensure`).
//!
//! Схема повторяет проверенный менеджер TSSR: `download_impl` с докачкой и
//! `sevenz_rust` вместо внешнего `7z.exe`.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::Serialize;

use neon_manager_core::fsutil::sha256_file;
use neon_manager_core::install::{self, validate_payload};

/// Репозиторий, откуда берутся релизы.
pub const REPO: &str = "Domovikx/Third-Crisis-Neon-Nights-Mods";

/// Прогресс скачивания/распаковки (уходит в UI событием `payload-progress`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PayloadProgress {
    /// `download` или `extract`.
    pub phase: String,
    pub downloaded: u64,
    pub total: Option<u64>,
    /// Что делаем прямо сейчас (имя ассета или путь кэша).
    pub path: String,
}

/// `2026.12.5` → `2026.12.05`: semver-версия Cargo и версия артефактов — один
/// день; в имени ассета день двузначный, как у пакета и тега.
pub fn normalize_version(raw: &str) -> String {
    let mut parts = raw.split('.');
    let (Some(year), Some(month), Some(day)) = (parts.next(), parts.next(), parts.next()) else {
        return raw.trim().to_string();
    };
    if parts.next().is_some() {
        return raw.trim().to_string();
    }
    let month_num = month.parse::<u32>().unwrap_or(0);
    let day_num = day.parse::<u32>().unwrap_or(0);
    if month_num == 0 || day_num == 0 {
        return raw.trim().to_string();
    }
    format!("{year}.{month_num:02}.{day_num:02}")
}

/// Версия пакета, который умеет этот exe.
pub fn payload_version() -> String {
    match option_env!("TCNN_PAYLOAD_VERSION") {
        Some(raw) if !raw.is_empty() => normalize_version(raw),
        _ => normalize_version(env!("CARGO_PKG_VERSION")),
    }
}

/// Имя ассета: `NeonTranslatorDX-Full-v2026.12.06.7z` (публичное имя релиза).
pub fn payload_asset(version: &str) -> String {
    format!("NeonTranslatorDX-Full-v{version}.7z")
}

/// База ссылки: env (тесты/локальный сервер) → собранная константа → GitHub.
pub fn base_url(version: &str) -> String {
    for key in ["TCNN_PAYLOAD_BASE_URL"] {
        if let Ok(value) = std::env::var(key) {
            let value = value.trim().trim_end_matches('/').to_string();
            if !value.is_empty() {
                return value;
            }
        }
    }
    if let Some(value) = option_env!("TCNN_PAYLOAD_BASE_URL") {
        let value = value.trim().trim_end_matches('/');
        if !value.is_empty() {
            return value.to_string();
        }
    }
    format!("https://github.com/{REPO}/releases/download/v{version}")
}

/// Полная ссылка на ассет пакета.
pub fn payload_url(version: &str) -> String {
    format!("{}/{}", base_url(version), payload_asset(version))
}

/// База кэша: `%LOCALAPPDATA%\NeonTranslatorDX` (иначе temp).
pub fn cache_base() -> PathBuf {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("NeonTranslatorDX")
}

/// Куда распаковывается пакет версии `version`.
pub fn cache_dir_for(base: &Path, version: &str) -> PathBuf {
    base.join(format!("payload-{version}"))
}

/// Кэш текущей версии (путь может ещё не существовать).
pub fn cache_payload_dir() -> PathBuf {
    cache_dir_for(&cache_base(), &payload_version())
}

/// Явный путь: папка должна быть валидным payload'ом.
pub fn explicit_payload(dir: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(dir);
    validate_payload(&path)
        .map(|_| path)
        .map_err(|error| error.wire())
}

/// Папка `payload/` рядом с exe (и dev-дерево) — без сети.
pub fn local_payload(exe_dir: &Path) -> Option<PathBuf> {
    install::payload_candidates(exe_dir)
        .into_iter()
        .find(|candidate| validate_payload(candidate).is_ok())
}

/// Разрешённый payload без скачивания: явный → рядом с exe → кэш.
pub fn resolve(exe_dir: &Path, explicit: Option<&str>) -> Result<PathBuf, String> {
    if let Some(dir) = explicit {
        return explicit_payload(dir);
    }
    if let Some(dir) = local_payload(exe_dir) {
        return Ok(dir);
    }
    let cached = cache_payload_dir();
    if validate_payload(&cached).is_ok() {
        return Ok(cached);
    }
    Err(format!(
        "payload-missing: {}",
        install::payload_dir(exe_dir).display()
    ))
}

/// Скачать `url` в `dest` с докачкой (Range) и прогрессом.
pub async fn download_impl<F: FnMut(u64, Option<u64>)>(
    url: &str,
    dest: &Path,
    mut on_progress: F,
) -> Result<u64, String> {
    if let Some(dir) = dest.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    let mut have = fs::metadata(dest).map(|m| m.len()).unwrap_or(0);
    let client = reqwest::Client::builder()
        .user_agent("neontranslatordx-manager/1")
        .build()
        .map_err(|e| e.to_string())?;

    // Докачка: если файл уже полный, сервер отвечает 416 — начинаем заново.
    let mut restarted = false;
    loop {
        let mut request = client.get(url);
        if have > 0 {
            request = request.header("Range", format!("bytes={have}-"));
        }
        let response = request.send().await.map_err(|e| format!("{url}: {e}"))?;
        let status = response.status();

        if status == reqwest::StatusCode::RANGE_NOT_SATISFIABLE && !restarted {
            let _ = fs::remove_file(dest);
            have = 0;
            restarted = true;
            continue;
        }
        if !status.is_success() {
            return Err(format!("HTTP {status} для {url}"));
        }
        if have > 0 && status != reqwest::StatusCode::PARTIAL_CONTENT {
            have = 0;
        }

        let total = response.content_length().map(|len| len + have);
        let mut file = OpenOptions::new()
            .create(true)
            .write(true)
            .append(have > 0)
            .truncate(have == 0)
            .open(dest)
            .map_err(|e| format!("{}: {e}", dest.display()))?;

        let mut stream = response.bytes_stream();
        let mut downloaded = have;
        let started = Instant::now();
        let mut last_emit = Instant::now();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| e.to_string())?;
            file.write_all(&chunk).map_err(|e| e.to_string())?;
            downloaded += chunk.len() as u64;
            if last_emit.elapsed() > Duration::from_millis(120) {
                on_progress(downloaded, total);
                last_emit = Instant::now();
            }
        }
        file.flush().map_err(|e| e.to_string())?;
        on_progress(downloaded, total.or(Some(downloaded)));
        let secs = started.elapsed().as_secs_f64().max(0.001);
        println!(
            "download: {downloaded} байт за {:.1} с ({:.1} МБ/с) -> {}",
            secs,
            (downloaded as f64 / 1_048_576.0) / secs,
            dest.display()
        );
        return Ok(downloaded);
    }
}

/// Первый токен файла `.sha256` (`<hex>  <имя>` или просто `<hex>`).
pub fn parse_sha256(text: &str) -> Result<String, String> {
    let token = text
        .lines()
        .next()
        .unwrap_or("")
        .trim()
        .split_whitespace()
        .next()
        .unwrap_or("");
    if token.len() == 64 && token.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(token.to_ascii_lowercase())
    } else {
        Err(format!("странный sha256 в файле: {text:.80}"))
    }
}

/// Ожидаемый sha256: env/сборка → рядом с ассетом (`<url>.sha256`).
pub async fn expected_sha256(url: &str) -> Result<String, String> {
    if let Ok(value) = std::env::var("TCNN_PAYLOAD_SHA256") {
        if !value.trim().is_empty() {
            return parse_sha256(&value);
        }
    }
    if let Some(value) = option_env!("TCNN_PAYLOAD_SHA256") {
        if !value.trim().is_empty() {
            return parse_sha256(value);
        }
    }
    let sidecar = format!("{url}.sha256");
    let client = reqwest::Client::builder()
        .user_agent("neontranslatordx-manager/1")
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get(&sidecar)
        .send()
        .await
        .map_err(|e| format!("{sidecar}: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("HTTP {} для {sidecar}", response.status()));
    }
    let text = response.text().await.map_err(|e| e.to_string())?;
    parse_sha256(&text)
}

fn swap_dir(staged: &Path, target: &Path) -> Result<(), String> {
    let trash = target.with_file_name(format!(
        "{}.old-{}",
        target
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "payload".to_string()),
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&trash);
    let existed = target.exists();
    if existed {
        fs::rename(target, &trash).map_err(|e| format!("{}: {e}", target.display()))?;
    }
    match fs::rename(staged, target) {
        Ok(()) => {
            if existed {
                let _ = fs::remove_dir_all(&trash);
            }
            Ok(())
        }
        Err(error) => {
            if existed {
                let _ = fs::rename(&trash, target);
            }
            Err(format!("{}: {error}", target.display()))
        }
    }
}

/// Распаковать архив в кэш версии (temp → rename, повторный запуск заменяет).
pub fn extract_to_cache(archive: &Path, base: &Path, version: &str) -> Result<PathBuf, String> {
    fs::create_dir_all(base).map_err(|e| format!("{}: {e}", base.display()))?;
    let target = cache_dir_for(base, version);
    let staged = base.join(format!("payload-{version}.tmp-{}", std::process::id()));
    let _ = fs::remove_dir_all(&staged);
    fs::create_dir_all(&staged).map_err(|e| format!("{}: {e}", staged.display()))?;

    let unpack = sevenz_rust::decompress_file(archive, &staged)
        .map_err(|e| format!("payload-extract: {}: {e}", archive.display()));
    if let Err(error) = unpack {
        let _ = fs::remove_dir_all(&staged);
        return Err(error);
    }

    // Архив может быть упакован и «как есть», и с корневой папкой `payload/`.
    let root = if validate_payload(&staged).is_ok() {
        staged.clone()
    } else {
        let nested = fs::read_dir(&staged)
            .ok()
            .into_iter()
            .flatten()
            .flatten()
            .filter(|entry| entry.path().is_dir())
            .map(|entry| entry.path())
            .find(|dir| validate_payload(dir).is_ok());
        match nested {
            Some(dir) => dir,
            None => {
                let _ = fs::remove_dir_all(&staged);
                return Err(format!(
                    "payload-extract: в архиве нет dwmapi.dll и mods/NeonTranslatorDX/"
                ));
            }
        }
    };

    let result = swap_dir(&root, &target);
    if root != staged {
        let _ = fs::remove_dir_all(&staged);
    }
    result.map_err(|e| format!("payload-extract: {e}"))?;
    Ok(target)
}

/// Скачать, проверить и распаковать пакет. Уже лежащий валидный кэш не трогаем.
pub async fn ensure<F: FnMut(PayloadProgress)>(
    exe_dir: &Path,
    explicit: Option<&str>,
    mut on_progress: F,
) -> Result<PathBuf, String> {
    if let Some(dir) = explicit {
        return explicit_payload(dir);
    }
    if let Some(dir) = local_payload(exe_dir) {
        return Ok(dir);
    }
    let version = payload_version();
    let cached = cache_dir_for(&cache_base(), &version);
    if validate_payload(&cached).is_ok() {
        return Ok(cached);
    }

    let base = cache_base();
    fs::create_dir_all(&base).map_err(|e| format!("payload-download: {}: {e}", base.display()))?;
    let asset = payload_asset(&version);
    let url = payload_url(&version);
    let archive = base.join(format!("{asset}.part"));
    on_progress(PayloadProgress {
        phase: "download".into(),
        downloaded: fs::metadata(&archive).map(|m| m.len()).unwrap_or(0),
        total: None,
        path: asset.clone(),
    });
    download_impl(&url, &archive, |downloaded, total| {
        on_progress(PayloadProgress {
            phase: "download".into(),
            downloaded,
            total,
            path: asset.clone(),
        })
    })
    .await
    .map_err(|e| format!("payload-download: {e}"))?;

    let expected = expected_sha256(&url)
        .await
        .map_err(|e| format!("payload-download: {e}"))?;
    let actual = sha256_file(&archive).map_err(|e| format!("payload-download: {}", e.wire()))?;
    if actual != expected {
        let _ = fs::remove_file(&archive);
        return Err(format!(
            "payload-download: sha256 не совпал ({actual} != {expected}) — файл повреждён, повторите"
        ));
    }

    let size = fs::metadata(&archive).map(|m| m.len()).unwrap_or(0);
    on_progress(PayloadProgress {
        phase: "extract".into(),
        downloaded: size,
        total: Some(size),
        path: asset,
    });
    let result = extract_to_cache(&archive, &base, &version);
    if let Err(error) = fs::remove_file(&archive) {
        println!("extract: не удалось удалить {}: {error}", archive.display());
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "ntdx-payload-{tag}-{}-{}",
            std::process::id(),
            Instant::now().elapsed().as_nanos()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn fake_payload(root: &Path) {
        fs::create_dir_all(root.join("mods/NeonTranslatorDX/fonts")).unwrap();
        fs::write(root.join("payload.json"), r#"{"version":"2026.12.05"}"#).unwrap();
        fs::write(root.join("dwmapi.dll"), b"loader").unwrap();
        fs::write(
            root.join("mods/NeonTranslatorDX/NeonTranslatorDX.dll"),
            b"runtime",
        )
        .unwrap();
        fs::write(root.join("mods/NeonTranslatorDX/patch_ru.dat"), b"{}").unwrap();
        fs::write(
            root.join("mods/NeonTranslatorDX/fonts/NotoSansSC.ttf"),
            b"font",
        )
        .unwrap();
    }

    #[test]
    fn version_is_normalized_for_asset_names() {
        assert_eq!(normalize_version("2026.12.5"), "2026.12.05");
        assert_eq!(normalize_version("2026.1.9"), "2026.01.09");
        assert_eq!(normalize_version("2026.12.05"), "2026.12.05");
        assert_eq!(normalize_version("garbage"), "garbage");
        assert_eq!(payload_asset("2026.12.05"), "NeonTranslatorDX-Full-v2026.12.05.7z");
    }

    #[test]
    fn cache_dir_is_versioned() {
        let base = Path::new(r"C:\Users\demo\AppData\Local\NeonTranslatorDX");
        assert_eq!(
            cache_dir_for(base, "2026.12.05"),
            base.join("payload-2026.12.05")
        );
    }

    #[test]
    fn sha256_sidecar_accepts_hex_and_sha256sum_format() {
        let hex = "a".repeat(64);
        assert_eq!(parse_sha256(&hex).unwrap(), hex);
        assert_eq!(
            parse_sha256(&format!("{hex}  NeonTranslatorDX-Full-v2026.12.05.7z\n")).unwrap(),
            hex
        );
        assert!(parse_sha256("not-a-hash").is_err());
        assert!(parse_sha256(&"z".repeat(64)).is_err());
    }

    #[test]
    fn sha256_file_matches_known_vector() {
        let dir = temp_dir("sha");
        let file = dir.join("abc.txt");
        fs::write(&file, b"abc").unwrap();
        assert_eq!(
            sha256_file(&file).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn extracts_archive_atomically_and_replaces_previous_cache() {
        let dir = temp_dir("extract");
        let src = dir.join("src");
        fake_payload(&src);
        let archive = dir.join("payload-test.7z");
        sevenz_rust::compress_to_path(&src, &archive).unwrap();

        let base = dir.join("cache");
        let first = extract_to_cache(&archive, &base, "2026.12.05").unwrap();
        assert!(
            validate_payload(&first).is_ok(),
            "распакованный payload должен быть валидным"
        );
        assert!(first
            .join("mods/NeonTranslatorDX/fonts/NotoSansSC.ttf")
            .is_file());
        assert!(!base.join("payload-2026.12.05.tmp-1").exists());

        // Второй прогон (например, после сброса кэша) заменяет папку целиком.
        fs::write(first.join("stale.txt"), b"old").unwrap();
        let second = extract_to_cache(&archive, &base, "2026.12.05").unwrap();
        assert_eq!(first, second);
        assert!(!second.join("stale.txt").exists());
        assert!(validate_payload(&second).is_ok());

        let leftovers: Vec<_> = fs::read_dir(&base)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.contains(".tmp-") || name.contains(".old-"))
            .collect();
        assert!(
            leftovers.is_empty(),
            "временные папки остались: {leftovers:?}"
        );
        let _ = fs::remove_dir_all(dir);
    }

    /// Опциональная проверка на РЕАЛЬНОМ solid-архиве релиза (7z -mx=9 -ms=on):
    /// `NTDX_SOLID_ARCHIVE=<путь> cargo test`.
    #[test]
    fn extracts_real_solid_archive_when_provided() {
        let Some(archive) = std::env::var_os("NTDX_SOLID_ARCHIVE") else {
            return;
        };
        let dir = temp_dir("solid");
        let base = dir.join("cache");
        let extracted =
            extract_to_cache(Path::new(&archive), &base, "2026.12.05").expect("solid 7z");
        assert!(validate_payload(&extracted).is_ok());
        assert!(extracted
            .join("mods/NeonTranslatorDX/patch_ru.dat")
            .is_file());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn extraction_rejects_archive_without_payload() {
        let dir = temp_dir("bad");
        let src = dir.join("src");
        fs::create_dir_all(&src).unwrap();
        fs::write(src.join("readme.txt"), b"nothing").unwrap();
        let archive = dir.join("bad.7z");
        sevenz_rust::compress_to_path(&src, &archive).unwrap();
        let err = extract_to_cache(&archive, &dir.join("cache"), "2026.12.05").unwrap_err();
        assert!(err.starts_with("payload-extract:"), "{err}");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn local_payload_wins_without_network() {
        let dir = temp_dir("local");
        let exe_dir = dir.join("app");
        let payload = exe_dir.join("payload");
        fake_payload(&payload);
        // `validate_payload` требует ровно лоадер + runtime — этого достаточно.
        assert_eq!(local_payload(&exe_dir).unwrap(), payload);
        static PROGRESS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let result = tauri::async_runtime::block_on(ensure(&exe_dir, None, |_| {
            PROGRESS.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        }))
        .unwrap();
        assert_eq!(result, payload);
        assert_eq!(PROGRESS.load(std::sync::atomic::Ordering::SeqCst), 0);
        let _ = fs::remove_dir_all(dir);
    }
}
