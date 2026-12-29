use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use encoding_rs::SHIFT_JIS;

mod shortcut;
mod thumbnail;
pub mod zip_handler;

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct EntryItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    #[serde(default)]
    pub is_archive: Option<bool>,
    pub thumbnail_path: Option<String>,
    #[serde(default)]
    pub size: Option<u64>,
    #[serde(default)]
    pub modified: Option<u64>,
    #[serde(default)]
    pub created: Option<u64>,
    #[serde(default)]
    pub is_shortcut: Option<bool>,
    #[serde(default)]
    pub target_path: Option<String>,
}

fn get_entry_metadata(entry: &fs::DirEntry) -> (Option<u64>, Option<u64>, Option<u64>) {
    if let Ok(meta) = entry.metadata() {
        let size = Some(meta.len());
        let modified = meta.modified().ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        let created = meta.created().ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        (size, modified, created)
    } else {
        (None, None, None)
    }
}

pub(crate) fn get_path_metadata(path: &Path) -> (Option<u64>, Option<u64>, Option<u64>) {
    if let Ok(meta) = fs::metadata(path) {
        let size = Some(meta.len());
        let modified = meta.modified().ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        let created = meta.created().ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        (size, modified, created)
    } else {
        (None, None, None)
    }
}

pub(crate) fn is_image(path: &Path) -> bool {
    const EXTENSIONS: [&str; 12] = [
        "jpg", "jpeg", "png", "gif", "webp", "bmp", "jfif", "avif", "tiff", "tif", "ico", "svg",
    ];
    if let Some(ext_str) = path.extension().and_then(|e| e.to_str()) {
        return EXTENSIONS.iter().any(|&e| ext_str.eq_ignore_ascii_case(e));
    }
    false
}

pub(crate) fn find_first_image_in_dir(dir_path: &Path) -> Option<String> {
    let entries = fs::read_dir(dir_path).ok()?;
    let mut first_image: Option<(String, PathBuf)> = None;
    let mut subdirs: Vec<(String, PathBuf)> = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let is_dir = entry.file_type().map(|ft| ft.is_dir()).unwrap_or_else(|_| path.is_dir());
        let key = path
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default();

        if !is_dir && is_image(&path) {
            if first_image.as_ref().map_or(true, |(cur_key, _)| key < *cur_key) {
                first_image = Some((key, path));
            }
        } else if is_dir {
            subdirs.push((key, path));
        }
    }

    if let Some((_, img)) = first_image {
        return Some(img.to_string_lossy().to_string());
    }

    subdirs.sort_by(|(a, _), (b, _)| a.cmp(b));
    for (_, subdir) in subdirs.into_iter().take(5) {
        if let Ok(sub_entries) = fs::read_dir(&subdir) {
            let mut sub_first: Option<(String, PathBuf)> = None;
            for sub_entry in sub_entries.flatten() {
                let sub_path = sub_entry.path();
                let is_file = sub_entry.file_type().map(|ft| ft.is_file()).unwrap_or_else(|_| sub_path.is_file());
                if is_file && is_image(&sub_path) {
                    let key = sub_path
                        .file_name()
                        .map(|n| n.to_string_lossy().to_lowercase())
                        .unwrap_or_default();
                    if sub_first.as_ref().map_or(true, |(cur_key, _)| key < *cur_key) {
                        sub_first = Some((key, sub_path));
                    }
                }
            }
            if let Some((_, img)) = sub_first {
                return Some(img.to_string_lossy().to_string());
            }
        }
    }
    None
}

#[derive(Serialize, Deserialize, Debug)]
pub struct DirectoryResult {
    pub entries: Vec<EntryItem>,
    pub path: String,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct ImageInfo {
    pub name: String,
    pub location: String,
    pub full_path: String,
    pub format: String,
    pub width: u32,
    pub height: u32,
    pub bpp: u32,
    pub size_bytes: u64,
    pub colors: Option<usize>,
    pub modified: String,
    pub order: String,
    pub load_time_ms: u64,
}

fn count_unique_colors(img: &image::DynamicImage) -> usize {
    // 24-bit RGB space = 2^24 bits = 2 MiB fixed bitset (avoids huge HashSet & buffer clones)
    const BITSET_WORDS: usize = 1 << 18;
    let mut seen = vec![0u64; BITSET_WORDS];

    let mut mark_rgb = |r: u8, g: u8, b: u8| {
        let idx = ((r as usize) << 16) | ((g as usize) << 8) | (b as usize);
        seen[idx >> 6] |= 1u64 << (idx & 63);
    };

    if let Some(rgb) = img.as_rgb8() {
        for pixel in rgb.pixels() {
            mark_rgb(pixel.0[0], pixel.0[1], pixel.0[2]);
        }
    } else if let Some(rgba) = img.as_rgba8() {
        for pixel in rgba.pixels() {
            mark_rgb(pixel.0[0], pixel.0[1], pixel.0[2]);
        }
    } else if let Some(luma) = img.as_luma8() {
        for pixel in luma.pixels() {
            let v = pixel.0[0];
            mark_rgb(v, v, v);
        }
    } else {
        let rgb = img.to_rgb8();
        for pixel in rgb.pixels() {
            mark_rgb(pixel.0[0], pixel.0[1], pixel.0[2]);
        }
    }

    seen.iter().map(|w| w.count_ones() as usize).sum()
}

fn get_image_order_in_folder(path: &Path) -> String {
    let (Some(parent), Some(target_name)) = (
        path.parent(),
        path.file_name().and_then(|n| n.to_str()),
    ) else {
        return "0 / 0".to_string();
    };
    let Ok(entries) = fs::read_dir(parent) else {
        return "0 / 0".to_string();
    };

    let target_lower = target_name.to_lowercase();
    let mut total: usize = 0;
    let mut less_than_target: usize = 0;
    let mut found = false;

    for entry in entries.flatten() {
        let p = entry.path();
        let is_file = entry.file_type().map(|ft| ft.is_file()).unwrap_or_else(|_| p.is_file());
        if !is_file || !is_image(&p) {
            continue;
        }
        total += 1;
        let Some(cand_name) = p.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let cand_lower = cand_name.to_lowercase();
        if !found && cand_lower == target_lower {
            found = true;
        } else if cand_lower < target_lower {
            less_than_target += 1;
        }
    }

    if found {
        format!("{} / {}", less_than_target + 1, total)
    } else {
        "0 / 0".to_string()
    }
}

fn format_label_from_reader(format_type: Option<image::ImageFormat>, path: &Path) -> String {
    if let Some(fmt) = format_type {
        format!("{:?}", fmt).to_uppercase()
    } else {
        path.extension()
            .and_then(|e| e.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("UNKNOWN")
            .to_uppercase()
    }
}

fn inspect_image_header<R: std::io::BufRead + std::io::Seek>(
    reader: image::io::Reader<R>,
) -> Result<(u32, u32, u32), image::ImageError> {
    use image::{ImageDecoder, ImageFormat};
    let fmt = reader.format();
    let inner = reader.into_inner();
    match fmt {
        Some(ImageFormat::Png) => {
            let d = image::codecs::png::PngDecoder::new(inner)?;
            let (w, h) = d.dimensions();
            Ok((w, h, d.color_type().bits_per_pixel() as u32))
        }
        Some(ImageFormat::Jpeg) => {
            let d = image::codecs::jpeg::JpegDecoder::new(inner)?;
            let (w, h) = d.dimensions();
            Ok((w, h, d.color_type().bits_per_pixel() as u32))
        }
        Some(ImageFormat::Gif) => {
            let d = image::codecs::gif::GifDecoder::new(inner)?;
            let (w, h) = d.dimensions();
            Ok((w, h, d.color_type().bits_per_pixel() as u32))
        }
        Some(ImageFormat::Bmp) => {
            let d = image::codecs::bmp::BmpDecoder::new(inner)?;
            let (w, h) = d.dimensions();
            Ok((w, h, d.color_type().bits_per_pixel() as u32))
        }
        Some(ImageFormat::WebP) => {
            let d = image::codecs::webp::WebPDecoder::new(inner)?;
            let (w, h) = d.dimensions();
            Ok((w, h, d.color_type().bits_per_pixel() as u32))
        }
        Some(ImageFormat::Tiff) => {
            let d = image::codecs::tiff::TiffDecoder::new(inner)?;
            let (w, h) = d.dimensions();
            Ok((w, h, d.color_type().bits_per_pixel() as u32))
        }
        Some(ImageFormat::Ico) => {
            let d = image::codecs::ico::IcoDecoder::new(inner)?;
            let (w, h) = d.dimensions();
            Ok((w, h, d.color_type().bits_per_pixel() as u32))
        }
        _ => {
            let mut r = image::io::Reader::new(inner);
            if let Some(f) = fmt {
                r.set_format(f);
            }
            let (w, h) = r.into_dimensions()?;
            Ok((w, h, 24))
        }
    }
}

#[tauri::command]
async fn get_image_info(path: String, calculate_colors: bool) -> Result<ImageInfo, String> {
    tauri::async_runtime::spawn_blocking(move || get_image_info_sync(path, calculate_colors))
        .await
        .map_err(|e| format!("Failed to join get_image_info task: {}", e))?
}

fn get_image_info_sync(path: String, calculate_colors: bool) -> Result<ImageInfo, String> {
    if zip_handler::is_zip_path(&path) {
        if let Some((zip_path, inner_path)) = zip_handler::parse_zip_path(&path) {
            if inner_path.is_empty() {
                return Err("Archive path does not specify an image entry".to_string());
            }
            let start_time = std::time::Instant::now();
            let (bytes, _mime) = zip_handler::read_zip_entry_bytes(&zip_path, &inner_path)?;

            let reader = image::io::Reader::new(std::io::Cursor::new(&bytes))
                .with_guessed_format()
                .map_err(|e| e.to_string())?;
            let format = format_label_from_reader(reader.format(), Path::new(&inner_path));

            let (width, height, bpp, colors) = if calculate_colors {
                let img = reader.decode().map_err(|e| e.to_string())?;
                (
                    img.width(),
                    img.height(),
                    img.color().bits_per_pixel() as u32,
                    Some(count_unique_colors(&img)),
                )
            } else {
                match inspect_image_header(reader) {
                    Ok((w, h, bpp)) => (w, h, bpp, None),
                    Err(_) => {
                        let img = image::load_from_memory(&bytes).map_err(|e| e.to_string())?;
                        (
                            img.width(),
                            img.height(),
                            img.color().bits_per_pixel() as u32,
                            None,
                        )
                    }
                }
            };
            let load_time_ms = start_time.elapsed().as_millis() as u64;
            let size_bytes = bytes.len() as u64;
            let name = Path::new(&inner_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| inner_path.clone());
            let location = format!("{} (ZIP)", zip_path.to_string_lossy());
            let modified = String::new();
            let order = String::new();

            return Ok(ImageInfo {
                name,
                location,
                full_path: path,
                format,
                width,
                height,
                bpp,
                size_bytes,
                colors,
                modified,
                order,
                load_time_ms,
            });
        }
    }

    let resolved_buf = shortcut::resolve_directory_or_shortcut(Path::new(&path))?;
    let p = resolved_buf.as_path();
    if !p.is_file() {
        return Err("Not a file".to_string());
    }

    let start_time = std::time::Instant::now();

    let name = Path::new(&path)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let location = Path::new(&path)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let full_path = resolved_buf.to_string_lossy().to_string();

    let img_reader = image::io::Reader::open(p)
        .map_err(|e| e.to_string())?
        .with_guessed_format()
        .map_err(|e| e.to_string())?;

    let format = format_label_from_reader(img_reader.format(), p);

    let (width, height, bpp, colors) = if calculate_colors {
        let img = img_reader.decode().map_err(|e| e.to_string())?;
        let (w, h) = (img.width(), img.height());
        let bits = img.color().bits_per_pixel() as u32;
        (w, h, bits, Some(count_unique_colors(&img)))
    } else {
        match inspect_image_header(img_reader) {
            Ok((w, h, bits)) => (w, h, bits, None),
            Err(_) => {
                let fallback_reader = image::io::Reader::open(p)
                    .map_err(|e| e.to_string())?
                    .with_guessed_format()
                    .map_err(|e| e.to_string())?;
                let img = fallback_reader.decode().map_err(|e| e.to_string())?;
                let (w, h) = (img.width(), img.height());
                let bits = img.color().bits_per_pixel() as u32;
                (w, h, bits, None)
            }
        }
    };

    let load_time_ms = start_time.elapsed().as_millis() as u64;

    let metadata = fs::metadata(p).map_err(|e| e.to_string())?;
    let size_bytes = metadata.len();
    
    let modified = metadata
        .modified()
        .map(|st| {
            let dt: chrono::DateTime<chrono::Local> = st.into();
            dt.format("%Y/%m/%d - %H:%M:%S").to_string()
        })
        .unwrap_or_else(|_| "-".to_string());

    let order = get_image_order_in_folder(p);

    Ok(ImageInfo {
        name,
        location,
        full_path,
        format,
        width,
        height,
        bpp,
        size_bytes,
        colors,
        modified,
        order,
        load_time_ms,
    })
}

#[tauri::command]
async fn get_directory_entries(app: tauri::AppHandle, path: String) -> Result<DirectoryResult, String> {
    tauri::async_runtime::spawn_blocking(move || get_directory_entries_sync(&app, path))
        .await
        .map_err(|e| format!("Failed to join get_directory_entries task: {}", e))?
}

fn get_directory_entries_sync(app: &tauri::AppHandle, path: String) -> Result<DirectoryResult, String> {
    let cache_dir = thumbnail::get_thumbnail_cache_dir(app).ok();
    list_directory_entries(&path, cache_dir.as_deref())
}

fn list_directory_entries(path: &str, cache_dir: Option<&Path>) -> Result<DirectoryResult, String> {
    let resolved_path_buf = if !zip_handler::is_zip_path(path) {
        shortcut::resolve_directory_or_shortcut(Path::new(path))?
    } else {
        PathBuf::from(path)
    };
    let resolved_path = resolved_path_buf.to_string_lossy().to_string();

    if zip_handler::is_zip_path(&resolved_path) {
        if let Some((zip_path, inner_path)) = zip_handler::parse_zip_path(&resolved_path) {
            // list_zip_entries already returns directories first, naturally sorted
            let entries = zip_handler::list_zip_entries(&zip_path, &inner_path, cache_dir)?;
            return Ok(DirectoryResult {
                entries,
                path: resolved_path,
            });
        }
    }

    let p = resolved_path_buf.as_path();
    let root = if p.is_file() {
        p.parent().ok_or("No parent directory")?
    } else {
        p
    };

    if !root.is_dir() {
        return Err("Not a directory".to_string());
    }

    let mut result = Vec::new();
    let entries = fs::read_dir(root).map_err(|e| format!("Failed to read directory: {}", e))?;
    for entry in entries.flatten() {
            let entry_path = entry.path();
            let is_dir = entry.file_type().map(|ft| ft.is_dir()).unwrap_or_else(|_| entry_path.is_dir());
            let name = entry_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            if is_dir {
                let (size, modified, created) = get_entry_metadata(&entry);
                let thumbnail_path = cache_dir
                    .and_then(|cdir| thumbnail::get_cached_folder_thumbnail_path(cdir, &entry_path, modified))
                    .map(|p| p.to_string_lossy().to_string());

                result.push(EntryItem {
                    name,
                    path: entry_path.to_string_lossy().to_string(),
                    is_dir: true,
                    is_archive: Some(false),
                    thumbnail_path,
                    size,
                    modified,
                    created,
                    is_shortcut: None,
                    target_path: None,
                });
            } else if shortcut::is_shortcut_file(&entry_path) {
                if let Some(kind) = shortcut::classify_shortcut_target(&entry_path) {
                    let entry_path_str = entry_path.to_string_lossy().to_string();
                    let (is_dir, is_archive, target_opt) = match kind {
                        shortcut::ShortcutTargetKind::Directory(t) => (true, Some(false), Some(t)),
                        shortcut::ShortcutTargetKind::Zip(t) => (false, Some(true), Some(t)),
                        shortcut::ShortcutTargetKind::Image(t) => (false, Some(false), Some(t)),
                        shortcut::ShortcutTargetKind::Broken { is_dir } => (is_dir, Some(false), None),
                    };
                    let (size, modified, created, thumbnail_path, target_path) = if let Some(ref target) = target_opt {
                        let (s, m, c) = get_path_metadata(target);
                        let thumb = if is_dir {
                            cache_dir
                                .and_then(|cdir| thumbnail::get_cached_folder_thumbnail_path(cdir, target, m))
                                .map(|p| p.to_string_lossy().to_string())
                        } else if is_archive == Some(true) {
                            cache_dir
                                .and_then(|cdir| thumbnail::get_cached_thumbnail_path(cdir, target, m, s, thumbnail::DEFAULT_THUMBNAIL_MAX_SIZE))
                                .map(|p| p.to_string_lossy().to_string())
                        } else {
                            let is_svg = target
                                .extension()
                                .and_then(|e| e.to_str())
                                .map(|e| e.eq_ignore_ascii_case("svg"))
                                .unwrap_or(false);
                            if is_svg {
                                Some(target.to_string_lossy().to_string())
                            } else {
                                cache_dir
                                    .and_then(|cdir| thumbnail::get_cached_image_thumbnail_path(cdir, target, m, s))
                                    .map(|p| p.to_string_lossy().to_string())
                            }
                        };
                        (s, m, c, thumb, Some(target.to_string_lossy().to_string()))
                    } else {
                        let (s, m, c) = get_entry_metadata(&entry);
                        (s, m, c, None, None)
                    };

                    result.push(EntryItem {
                        name,
                        path: entry_path_str,
                        is_dir,
                        is_archive,
                        thumbnail_path,
                        size,
                        modified,
                        created,
                        is_shortcut: Some(true),
                        target_path,
                    });
                }
            } else if zip_handler::is_zip_file(&entry_path) {
                let (size, modified, created) = get_entry_metadata(&entry);
                let thumbnail_path = cache_dir
                    .and_then(|cdir| thumbnail::get_cached_thumbnail_path(cdir, &entry_path, modified, size, thumbnail::DEFAULT_THUMBNAIL_MAX_SIZE))
                    .map(|p| p.to_string_lossy().to_string());

                result.push(EntryItem {
                    name,
                    path: entry_path.to_string_lossy().to_string(),
                    is_dir: false,
                    is_archive: Some(true),
                    thumbnail_path,
                    size,
                    modified,
                    created,
                    is_shortcut: None,
                    target_path: None,
                });
            } else if is_image(&entry_path) {
                let (size, modified, created) = get_entry_metadata(&entry);
                let is_svg = entry_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("svg"))
                    .unwrap_or(false);

                let thumbnail_path = if is_svg {
                    Some(entry_path.to_string_lossy().to_string())
                } else {
                    cache_dir
                        .and_then(|cdir| thumbnail::get_cached_image_thumbnail_path(cdir, &entry_path, modified, size))
                        .map(|p| p.to_string_lossy().to_string())
                };

                result.push(EntryItem {
                    name,
                    path: entry_path.to_string_lossy().to_string(),
                    is_dir: false,
                    is_archive: Some(false),
                    thumbnail_path,
                    size,
                    modified,
                    created,
                    is_shortcut: None,
                    target_path: None,
                });
            }
        }

    result.sort_by_cached_key(|e| (!e.is_dir, e.name.to_lowercase()));

    Ok(DirectoryResult {
        entries: result,
        path: root.to_string_lossy().to_string(),
    })
}

fn search_folders_in_dir(root_path: &str, query: &str, cache_dir: Option<&Path>) -> Result<Vec<EntryItem>, String> {
    let mut results = Vec::new();
    let root = Path::new(root_path);
    if !root.is_dir() {
        return Err("Root path is not a directory".to_string());
    }

    let query_lower = query.to_lowercase();
    search_recursive(root, &query_lower, 0, 3, cache_dir, &mut results);

    results.sort_by_cached_key(|a| a.name.to_lowercase());
    Ok(results)
}

#[tauri::command]
async fn search_folders(app: tauri::AppHandle, root_path: String, query: String) -> Result<Vec<EntryItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cache_dir = thumbnail::get_thumbnail_cache_dir(&app).ok();
        search_folders_in_dir(&root_path, &query, cache_dir.as_deref())
    })
    .await
    .map_err(|e| format!("Failed to join search_folders task: {}", e))?
}

fn search_recursive(
    dir: &Path,
    query: &String,
    depth: u32,
    max_depth: u32,
    cache_dir: Option<&Path>,
    results: &mut Vec<EntryItem>,
) {
    if depth > max_depth {
        return;
    }

    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let is_dir = entry.file_type().map(|ft| ft.is_dir()).unwrap_or_else(|_| path.is_dir());
            if is_dir {
                let name = path.file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();

                if name.to_lowercase().contains(query) {
                    let (size, modified, created) = get_entry_metadata(&entry);
                    let thumbnail_path = cache_dir
                        .and_then(|cdir| thumbnail::get_cached_folder_thumbnail_path(cdir, &path, modified))
                        .map(|p| p.to_string_lossy().to_string());
                    results.push(EntryItem {
                        name: name.clone(),
                        path: path.to_string_lossy().to_string(),
                        is_dir: true,
                        is_archive: Some(false),
                        thumbnail_path,
                        size,
                        modified,
                        created,
                        is_shortcut: None,
                        target_path: None,
                    });
                }
                
                search_recursive(&path, query, depth + 1, max_depth, cache_dir, results);
            }
        }
    }
}

#[cfg(windows)]
struct SearchContext {
    found: bool,
}

#[cfg(windows)]
unsafe extern "system" fn enum_windows_proc(hwnd: windows_sys::Win32::Foundation::HWND, lparam: windows_sys::Win32::Foundation::LPARAM) -> windows_sys::Win32::Foundation::BOOL {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetClassNameW;
    let mut class_name = [0u16; 256];
    let len = GetClassNameW(hwnd, class_name.as_mut_ptr(), class_name.len() as i32);
    if len > 0 {
        let name = String::from_utf16_lossy(&class_name[..len as usize]);
        if name.starts_with("EVERYTHING") {
            let context = &mut *(lparam as *mut SearchContext);
            context.found = true;
            return 0; // Stop enumeration
        }
    }
    1 // Continue enumeration
}

#[tauri::command]
fn check_everything_running() -> bool {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, FindWindowExW, HWND_MESSAGE};
        
        let mut context = SearchContext { found: false };
        
        unsafe {
            EnumWindows(Some(enum_windows_proc), &mut context as *mut _ as isize);
            if context.found {
                return true;
            }

            let classes = ["EVERYTHING_TASKBAR_NOTIFICATION_ID", "EVERYTHING_TASKBAR_NOTIFICATION_ID_1.5", "EVERYTHING"];
            for class in classes {
                let class_name: Vec<u16> = class.encode_utf16().chain(std::iter::once(0)).collect();
                let hwnd_msg = FindWindowExW(HWND_MESSAGE, std::ptr::null_mut(), class_name.as_ptr(), std::ptr::null());
                if hwnd_msg != std::ptr::null_mut() {
                    return true;
                }
            }
        }
        false
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Decodes CLI output bytes to a String, attempting strict UTF-8 first
/// and falling back to Shift-JIS (common on Japanese Windows).
fn decode_cli_output(bytes: &[u8]) -> String {
    match std::str::from_utf8(bytes) {
        Ok(valid_utf8) => valid_utf8.to_string(),
        Err(_) => {
            let (decoded_text, _, _) = SHIFT_JIS.decode(bytes);
            decoded_text.into_owned()
        }
    }
}

fn parse_everything_cli_output(stdout_text: &str, max_results: u32, cache_dir: Option<&Path>) -> Vec<EntryItem> {
    let mut results = Vec::new();
    for line in stdout_text.lines() {
        if results.len() >= max_results as usize {
            break;
        }

        let path_str: &str = line.trim();
        if path_str.is_empty() {
            continue;
        }
        let path = Path::new(path_str);

        if let Ok(meta) = fs::metadata(path) {
            if meta.is_dir() {
                let name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| path_str.to_string());
                let modified = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64);
                let created = meta
                    .created()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64);
                let thumbnail_path = cache_dir
                    .and_then(|cdir| thumbnail::get_cached_folder_thumbnail_path(cdir, path, modified))
                    .map(|p| p.to_string_lossy().to_string());
                results.push(EntryItem {
                    name,
                    path: path_str.to_string(),
                    is_dir: true,
                    is_archive: Some(false),
                    thumbnail_path,
                    size: None,
                    modified,
                    created,
                    is_shortcut: None,
                    target_path: None,
                });
            }
        }
    }
    results
}

#[tauri::command]
async fn search_everything(
    app: tauri::AppHandle,
    query: String,
    max_results: u32,
    cli_path: String,
) -> Result<Vec<EntryItem>, String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || {
            if !check_everything_running() {
                return Err("Everything is not running. Please start Everything client first.".to_string());
            }

            let cmd_path = if !cli_path.is_empty() {
                cli_path.clone()
            } else {
                "es.exe".to_string()
            };

            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;

            let result = std::process::Command::new(&cmd_path)
                .creation_flags(CREATE_NO_WINDOW)
                .arg("-n")
                .arg(max_results.to_string())
                .arg(format!("folder:{}", query))
                .output();

            match result {
                Ok(out) => {
                    let stdout_text = decode_cli_output(&out.stdout);
                    let stderr_text = decode_cli_output(&out.stderr);

                    if out.status.success() {
                        let cache_dir = thumbnail::get_thumbnail_cache_dir(&app).ok();
                        Ok(parse_everything_cli_output(&stdout_text, max_results, cache_dir.as_deref()))
                    } else {
                        Err(format!(
                            "Everything CLI error ({}): {}\nCommand: {} -n {} folder:{}",
                            out.status, stderr_text, cmd_path, max_results, query
                        ))
                    }
                }
                Err(e) => {
                    if e.kind() == std::io::ErrorKind::NotFound {
                        if cli_path.is_empty() {
                            Err("Everything CLI (es.exe) was not found in system PATH. Please install 'es.exe' or specify its path in settings.".to_string())
                        } else {
                            Err(format!("Specified Everything CLI path not found: {}\nError: {}", cli_path, e))
                        }
                    } else {
                        Err(format!("Failed to execute Everything CLI: {}\nCommand: {}", e, cmd_path))
                    }
                }
            }
        })
        .await
        .map_err(|e| format!("Failed to join search_everything task: {}", e))?
    }
    #[cfg(not(windows))]
    {
        let _ = (app, query, max_results, cli_path);
        Err("Everything search is only supported on Windows".to_string())
    }
}

fn rename_item(old_path: &Path, new_path: &Path) -> Result<(), String> {
    if new_path.exists()
        && old_path.to_string_lossy().to_lowercase() != new_path.to_string_lossy().to_lowercase()
    {
        return Err(format!("Destination already exists: {}", new_path.display()));
    }
    fs::rename(old_path, new_path).map_err(|e| e.to_string())
}

#[tauri::command]
fn rename_entry(old_path: String, new_path: String) -> Result<(), String> {
    rename_item(Path::new(&old_path), Path::new(&new_path))
}

pub(crate) fn trash_item(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Err(format!("File or directory does not exist: {}", path.display()));
    }
    trash::delete(path).map_err(|e| format!("Failed to move to trash: {}", e))
}

#[tauri::command]
async fn trash_entry(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || trash_item(Path::new(&path)))
        .await
        .map_err(|e| format!("Failed to join trash_entry task: {}", e))?
}


#[tauri::command]
async fn get_thumbnail(
    app: tauri::AppHandle,
    path: String,
    max_size: Option<u32>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thumbnail::get_or_create_thumbnail(&app, &path, max_size)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn clear_thumbnail_cache(app: tauri::AppHandle) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thumbnail::clear_thumbnail_cache(&app)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_thumbnail_cache_size(app: tauri::AppHandle) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thumbnail::get_thumbnail_cache_size(&app)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn start_background_thumbnails(
    app: tauri::AppHandle,
    manager: tauri::State<'_, Arc<thumbnail::ThumbnailManager>>,
    paths: Vec<String>,
    high_performance: bool,
) -> Result<u64, String> {
    let gen = thumbnail::run_background_thumbnails(
        app,
        manager.inner().clone(),
        paths,
        high_performance,
        None,
    )
    .await;
    Ok(gen)
}

#[tauri::command]
fn cancel_background_thumbnails(
    manager: tauri::State<'_, Arc<thumbnail::ThumbnailManager>>,
) -> Result<(), String> {
    manager.cancel();
    Ok(())
}

#[tauri::command]
async fn get_zip_image_data(path: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if let Some((zip_path, inner_path)) = zip_handler::parse_zip_path(&path) {
            if inner_path.is_empty() {
                return Err("Archive path does not specify an image entry".to_string());
            }
            let (bytes, _mime) = zip_handler::read_zip_entry_bytes(&zip_path, &inner_path)?;
            Ok(tauri::ipc::Response::new(bytes))
        } else {
            Err(format!("Not a valid ZIP path: {}", path))
        }
    })
    .await
    .map_err(|e| format!("Failed to join get_zip_image_data task: {}", e))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Arc::new(thumbnail::ThumbnailManager::new()))
        .plugin(tauri_plugin_window_state::Builder::new()
            .with_filename("window-state.json")
            .build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            get_directory_entries, 
            get_image_info,
            search_folders, 
            rename_entry,
            trash_entry,
            search_everything,
            check_everything_running,
            get_thumbnail,
            clear_thumbnail_cache,
            get_thumbnail_cache_size,
            start_background_thumbnails,
            cancel_background_thumbnails,
            get_zip_image_data
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_trash_item_non_existent() {
        let non_existent = Path::new("C:\\path\\does_not_exist_12345_test.xyz");
        let result = trash_item(non_existent);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("does not exist"));
    }

    #[test]
    fn test_trash_item_success() {
        let temp_dir = std::env::temp_dir();
        let test_file = temp_dir.join(format!(
            "image_viewer_trash_test_{}.tmp",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        {
            let mut file = fs::File::create(&test_file).expect("Failed to create temp file");
            file.write_all(b"test trash item").expect("Failed to write temp file");
        }
        assert!(test_file.exists());
        let result = trash_item(&test_file);
        assert!(result.is_ok(), "Failed to move file to trash: {:?}", result);
        assert!(!test_file.exists(), "File should no longer exist at original path");
    }

    #[test]
    fn test_count_unique_colors() {
        let mut rgb = image::RgbImage::new(2, 2);
        rgb.put_pixel(0, 0, image::Rgb([255, 0, 0]));
        rgb.put_pixel(1, 0, image::Rgb([255, 0, 0]));
        rgb.put_pixel(0, 1, image::Rgb([0, 255, 0]));
        rgb.put_pixel(1, 1, image::Rgb([0, 0, 255]));
        assert_eq!(count_unique_colors(&image::DynamicImage::ImageRgb8(rgb)), 3);

        let mut rgba = image::RgbaImage::new(2, 1);
        rgba.put_pixel(0, 0, image::Rgba([10, 20, 30, 0]));
        rgba.put_pixel(1, 0, image::Rgba([10, 20, 30, 255]));
        assert_eq!(count_unique_colors(&image::DynamicImage::ImageRgba8(rgba)), 1);

        let mut luma = image::GrayImage::new(2, 1);
        luma.put_pixel(0, 0, image::Luma([128]));
        luma.put_pixel(1, 0, image::Luma([200]));
        assert_eq!(count_unique_colors(&image::DynamicImage::ImageLuma8(luma)), 2);
    }

    #[test]
    fn test_decode_cli_output_utf8_and_shift_jis() {
        let utf8_text = "フォルダ名テスト日本語";
        assert_eq!(decode_cli_output(utf8_text.as_bytes()), utf8_text);

        let (sjis_bytes, _, had_errors) = SHIFT_JIS.encode("日本語テスト");
        assert!(!had_errors);
        assert_eq!(decode_cli_output(&sjis_bytes), "日本語テスト");
    }

    #[test]
    fn test_format_label_from_reader_unknown_fallback() {
        assert_eq!(format_label_from_reader(None, Path::new("photo.avif")), "AVIF");
        assert_eq!(format_label_from_reader(None, Path::new("noext")), "UNKNOWN");
        assert_eq!(format_label_from_reader(Some(image::ImageFormat::Png), Path::new("photo.jpg")), "PNG");
    }

    #[test]
    fn test_list_directory_entries_and_search_and_rename() {
        use std::io::Write;

        let dir = tempfile::tempdir().unwrap();
        let cache_dir = dir.path().join("cache");
        fs::create_dir_all(&cache_dir).unwrap();

        let root = dir.path().join("root");
        let sub_a = root.join("Alpha");
        let sub_b = root.join("Beta");
        fs::create_dir_all(&sub_a).unwrap();
        fs::create_dir_all(&sub_b).unwrap();

        let img_a = root.join("01.png");
        let img_b = root.join("02.jpg");
        let svg = root.join("vector.svg");
        let txt = root.join("ignore.txt");

        image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(4, 4, image::Rgb([1, 2, 3])))
            .save_with_format(&img_a, image::ImageFormat::Png)
            .unwrap();
        image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(4, 4, image::Rgb([4, 5, 6])))
            .save_with_format(&img_b, image::ImageFormat::Jpeg)
            .unwrap();
        fs::write(&svg, b"<svg/>").unwrap();
        fs::write(&txt, b"ignore").unwrap();

        let zip_path = root.join("pack.zip");
        {
            let file = fs::File::create(&zip_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            let mut png_bytes = Vec::new();
            image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(2, 2, image::Rgb([9, 9, 9])))
                .write_to(&mut std::io::Cursor::new(&mut png_bytes), image::ImageFormat::Png)
                .unwrap();
            zip.start_file("inner.png", options).unwrap();
            zip.write_all(&png_bytes).unwrap();
            zip.finish().unwrap();
        }

        // Directory listing returns dirs first, then images/zip/svg, ignoring txt
        let listed = list_directory_entries(&root.to_string_lossy(), Some(&cache_dir)).unwrap();
        assert_eq!(listed.path, root.to_string_lossy());
        let names: Vec<&str> = listed.entries.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["Alpha", "Beta", "01.png", "02.jpg", "pack.zip", "vector.svg"]);

        // Passing a file path opens its parent directory
        let listed_from_file = list_directory_entries(&img_a.to_string_lossy(), Some(&cache_dir)).unwrap();
        assert_eq!(listed_from_file.path, root.to_string_lossy());

        // Passing a ZIP path lists ZIP entries
        let listed_zip = list_directory_entries(&zip_path.to_string_lossy(), Some(&cache_dir)).unwrap();
        assert_eq!(listed_zip.entries.len(), 1);
        assert_eq!(listed_zip.entries[0].name, "inner.png");

        // Non-existent directory returns error
        assert!(list_directory_entries(&root.join("missing").to_string_lossy(), None).is_err());

        // search_folders_in_dir
        let found = search_folders_in_dir(&root.to_string_lossy(), "alp", Some(&cache_dir)).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "Alpha");
        assert!(search_folders_in_dir(&img_a.to_string_lossy(), "a", None).is_err());

        // parse_everything_cli_output
        let cli_out = format!(
            "\n{}\n{}\n{}\n",
            sub_a.to_string_lossy(),
            img_a.to_string_lossy(),
            root.join("non_existent_dir").to_string_lossy()
        );
        let ev_results = parse_everything_cli_output(&cli_out, 10, Some(&cache_dir));
        assert_eq!(ev_results.len(), 1);
        assert_eq!(ev_results[0].name, "Alpha");

        // rename_item
        let renamed_txt = root.join("renamed.txt");
        rename_item(&txt, &renamed_txt).unwrap();
        assert!(renamed_txt.exists());
        assert!(rename_item(&renamed_txt, &img_a).is_err());

        // get_image_info_sync (physical & zip & missing)
        let info_no_colors = get_image_info_sync(img_a.to_string_lossy().to_string(), false).unwrap();
        assert_eq!(info_no_colors.width, 4);
        assert_eq!(info_no_colors.colors, None);

        let info_with_colors = get_image_info_sync(img_a.to_string_lossy().to_string(), true).unwrap();
        assert_eq!(info_with_colors.colors, Some(1));
        assert_eq!(info_with_colors.order, "1 / 3");

        let zip_img = zip_handler::make_zip_path(&zip_path, "inner.png");
        let zip_info = get_image_info_sync(zip_img, true).unwrap();
        assert_eq!(zip_info.width, 2);
        assert_eq!(zip_info.colors, Some(1));

        assert!(get_image_info_sync(root.join("missing.png").to_string_lossy().to_string(), false).is_err());

        // Shortcut entries in directory listing (Windows)
        #[cfg(windows)]
        {
            let lnk_dir = root.join("link_to_alpha.lnk");
            let lnk_img = root.join("link_to_img.lnk");
            let lnk_broken = root.join("broken_img.lnk");
            shortcut::tests::create_windows_shortcut_for_test(&lnk_dir, &sub_a);
            shortcut::tests::create_windows_shortcut_for_test(&lnk_img, &img_a);
            shortcut::tests::create_windows_shortcut_for_test(&lnk_broken, &root.join("missing_pic.jpg"));

            let listed_with_links = list_directory_entries(&root.to_string_lossy(), Some(&cache_dir)).unwrap();
            let dir_link = listed_with_links.entries.iter().find(|e| e.name == "link_to_alpha.lnk").unwrap();
            assert!(dir_link.is_dir);
            assert_eq!(dir_link.is_shortcut, Some(true));
            assert_eq!(dir_link.target_path.as_deref(), Some(sub_a.to_string_lossy().as_ref()));

            let img_link = listed_with_links.entries.iter().find(|e| e.name == "link_to_img.lnk").unwrap();
            assert!(!img_link.is_dir);
            assert_eq!(img_link.is_shortcut, Some(true));
            assert_eq!(img_link.target_path.as_deref(), Some(img_a.to_string_lossy().as_ref()));

            let broken_link = listed_with_links.entries.iter().find(|e| e.name == "broken_img.lnk").unwrap();
            assert!(!broken_link.is_dir);
            assert_eq!(broken_link.is_shortcut, Some(true));
            assert_eq!(broken_link.target_path, None);
        }
    }
}

