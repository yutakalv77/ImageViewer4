use std::path::{Path, PathBuf};

/// Returns true if the given path points to an existing Windows shortcut (`.lnk`) file.
pub(crate) fn is_shortcut_file(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("lnk"))
            .unwrap_or(false)
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum ShortcutTargetKind {
    Directory(PathBuf),
    Zip(PathBuf),
    Image(PathBuf),
    Broken { is_dir: bool },
}

/// Resolves a `.lnk` chain without requiring the final target to exist.
/// Returns `Ok(target_path)` if all intermediate links were read, or `Err(msg)` if reading failed or depth exceeded.
fn resolve_shortcut_chain(path: &Path) -> Result<PathBuf, String> {
    const MAX_SHORTCUT_DEPTH: usize = 5;

    let mut current = path.to_path_buf();
    let mut depth = 0;

    while is_shortcut_file(&current) {
        if depth >= MAX_SHORTCUT_DEPTH {
            return Err(format!("Shortcut resolution exceeded maximum depth: {}", path.display()));
        }
        let target = resolve_shortcut_target(&current)?;
        current = target;
        depth += 1;
    }

    Ok(current)
}

/// Resolves a path if it is a `.lnk` shortcut file, following chained shortcuts up to a safe depth.
/// Non-shortcut paths are returned as-is.
pub(crate) fn resolve_directory_or_shortcut(path: &Path) -> Result<PathBuf, String> {
    if !is_shortcut_file(path) {
        return Ok(path.to_path_buf());
    }

    let target = resolve_shortcut_chain(path)?;
    if !target.exists() {
        return Err(format!("Shortcut target does not exist: {}", target.display()));
    }

    Ok(target)
}

/// Classifies a `.lnk` shortcut file for directory listing.
/// Returns `None` for non-supported targets (such as `.txt` or `.exe` files).
pub(crate) fn classify_shortcut_target(path: &Path) -> Option<ShortcutTargetKind> {
    if !is_shortcut_file(path) {
        return None;
    }

    let target = resolve_shortcut_chain(path).ok()?;
    if target.exists() {
        if target.is_dir() {
            return Some(ShortcutTargetKind::Directory(target));
        }
        if crate::zip_handler::is_zip_file(&target) {
            return Some(ShortcutTargetKind::Zip(target));
        }
        if crate::is_image(&target) {
            return Some(ShortcutTargetKind::Image(target));
        }
        return None;
    }

    // Broken link: include if it looks like an image, archive, or folder (no extension)
    if crate::is_image(&target) || crate::zip_handler::is_zip_file(&target) {
        return Some(ShortcutTargetKind::Broken { is_dir: false });
    }
    if target.extension().is_none() {
        return Some(ShortcutTargetKind::Broken { is_dir: true });
    }

    None
}

#[cfg(windows)]
mod windows_com {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use windows_sys::core::GUID;
    use windows_sys::Win32::Foundation::{BOOL, S_FALSE, S_OK};
    use windows_sys::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };

    pub(super) const CLSID_SHELL_LINK: GUID = GUID {
        data1: 0x00021401,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };

    pub(super) const IID_ISHELL_LINK_W: GUID = GUID {
        data1: 0x000214F9,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };

    pub(super) const IID_IPERSIST_FILE: GUID = GUID {
        data1: 0x0000010b,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };

    #[repr(C)]
    pub(super) struct IUnknownVtbl {
        pub(super) query_interface:
            unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> i32,
        pub(super) add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
        pub(super) release: unsafe extern "system" fn(*mut c_void) -> u32,
    }

    #[repr(C)]
    pub(super) struct IPersistFileVtbl {
        pub(super) base: IUnknownVtbl,
        pub(super) get_class_id: unsafe extern "system" fn(*mut c_void, *mut GUID) -> i32,
        pub(super) is_dirty: unsafe extern "system" fn(*mut c_void) -> i32,
        pub(super) load: unsafe extern "system" fn(*mut c_void, *const u16, u32) -> i32,
        pub(super) save: unsafe extern "system" fn(*mut c_void, *const u16, BOOL) -> i32,
        pub(super) save_completed: unsafe extern "system" fn(*mut c_void, *const u16) -> i32,
        pub(super) get_cur_file: unsafe extern "system" fn(*mut c_void, *mut *mut u16) -> i32,
    }

    #[repr(C)]
    pub(super) struct IShellLinkWVtbl {
        pub(super) base: IUnknownVtbl,
        pub(super) get_path:
            unsafe extern "system" fn(*mut c_void, *mut u16, i32, *mut c_void, u32) -> i32,
        pub(super) get_id_list: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> i32,
        pub(super) set_id_list: unsafe extern "system" fn(*mut c_void, *const c_void) -> i32,
        pub(super) get_description: unsafe extern "system" fn(*mut c_void, *mut u16, i32) -> i32,
        pub(super) set_description: unsafe extern "system" fn(*mut c_void, *const u16) -> i32,
        pub(super) get_working_directory:
            unsafe extern "system" fn(*mut c_void, *mut u16, i32) -> i32,
        pub(super) set_working_directory: unsafe extern "system" fn(*mut c_void, *const u16) -> i32,
        pub(super) get_arguments: unsafe extern "system" fn(*mut c_void, *mut u16, i32) -> i32,
        pub(super) set_arguments: unsafe extern "system" fn(*mut c_void, *const u16) -> i32,
        pub(super) get_hotkey: unsafe extern "system" fn(*mut c_void, *mut u16) -> i32,
        pub(super) set_hotkey: unsafe extern "system" fn(*mut c_void, u16) -> i32,
        pub(super) get_show_cmd: unsafe extern "system" fn(*mut c_void, *mut i32) -> i32,
        pub(super) set_show_cmd: unsafe extern "system" fn(*mut c_void, i32) -> i32,
        pub(super) get_icon_location:
            unsafe extern "system" fn(*mut c_void, *mut u16, i32, *mut i32) -> i32,
        pub(super) set_icon_location:
            unsafe extern "system" fn(*mut c_void, *const u16, i32) -> i32,
        pub(super) set_relative_path:
            unsafe extern "system" fn(*mut c_void, *const u16, u32) -> i32,
        pub(super) resolve: unsafe extern "system" fn(*mut c_void, *mut c_void, u32) -> i32,
        pub(super) set_path: unsafe extern "system" fn(*mut c_void, *const u16) -> i32,
    }

    #[repr(C)]
    pub(super) struct ComInterface<V> {
        pub(super) lp_vtbl: *const V,
    }

    pub(super) struct ComGuard {
        should_uninit: bool,
    }

    impl ComGuard {
        pub(super) fn new() -> Self {
            unsafe {
                let hr = CoInitializeEx(
                    std::ptr::null_mut(),
                    (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32,
                );
                Self {
                    should_uninit: hr == S_OK || hr == S_FALSE,
                }
            }
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.should_uninit {
                unsafe {
                    CoUninitialize();
                }
            }
        }
    }

    pub(super) struct ComPtr(pub(super) *mut c_void);

    impl Drop for ComPtr {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let unknown = self.0 as *mut ComInterface<IUnknownVtbl>;
                    ((*(*unknown).lp_vtbl).release)(self.0);
                }
            }
        }
    }

    pub(super) fn to_wide_null(path: &Path) -> Vec<u16> {
        path.as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub(super) fn create_shell_link() -> Result<(ComPtr, ComPtr), String> {
        let mut shell_link_raw: *mut c_void = std::ptr::null_mut();
        let hr = unsafe {
            CoCreateInstance(
                &CLSID_SHELL_LINK,
                std::ptr::null_mut(),
                CLSCTX_INPROC_SERVER,
                &IID_ISHELL_LINK_W,
                &mut shell_link_raw,
            )
        };
        if hr < 0 || shell_link_raw.is_null() {
            return Err(format!(
                "CoCreateInstance(ShellLink) failed with hr=0x{:08x}",
                hr as u32
            ));
        }
        let shell_link = ComPtr(shell_link_raw);

        let mut persist_file_raw: *mut c_void = std::ptr::null_mut();
        let hr_qi = unsafe {
            let sl = shell_link.0 as *mut ComInterface<IShellLinkWVtbl>;
            ((*(*sl).lp_vtbl).base.query_interface)(
                shell_link.0,
                &IID_IPERSIST_FILE,
                &mut persist_file_raw,
            )
        };
        if hr_qi < 0 || persist_file_raw.is_null() {
            return Err(format!(
                "QueryInterface(IPersistFile) failed with hr=0x{:08x}",
                hr_qi as u32
            ));
        }
        let persist_file = ComPtr(persist_file_raw);

        Ok((shell_link, persist_file))
    }
}

#[cfg(windows)]
pub(crate) fn resolve_shortcut_target(path: &Path) -> Result<PathBuf, String> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::System::Com::STGM_READ;
    use windows_com::{
        create_shell_link, to_wide_null, ComGuard, ComInterface, IPersistFileVtbl, IShellLinkWVtbl,
    };

    let _com_guard = ComGuard::new();
    let (shell_link, persist_file) = create_shell_link()?;

    let wide_path = to_wide_null(path);
    let hr_load = unsafe {
        let pf = persist_file.0 as *mut ComInterface<IPersistFileVtbl>;
        ((*(*pf).lp_vtbl).load)(persist_file.0, wide_path.as_ptr(), STGM_READ)
    };
    if hr_load < 0 {
        return Err(format!("IPersistFile::Load failed with hr=0x{:08x}", hr_load as u32));
    }

    let mut buffer = vec![0u16; 32768];
    let hr_path = unsafe {
        let sl = shell_link.0 as *mut ComInterface<IShellLinkWVtbl>;
        ((*(*sl).lp_vtbl).get_path)(
            shell_link.0,
            buffer.as_mut_ptr(),
            buffer.len() as i32,
            std::ptr::null_mut(),
            0,
        )
    };
    if hr_path < 0 {
        return Err(format!("IShellLinkW::GetPath failed with hr=0x{:08x}", hr_path as u32));
    }

    let len = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    if len == 0 {
        return Err("Shortcut does not have a file system target".to_string());
    }

    let target = OsString::from_wide(&buffer[..len]);
    Ok(PathBuf::from(target))
}

#[cfg(not(windows))]
pub(crate) fn resolve_shortcut_target(_path: &Path) -> Result<PathBuf, String> {
    Err("Shortcut resolution is only supported on Windows".to_string())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[cfg(windows)]
    pub(crate) fn create_windows_shortcut_for_test(lnk_path: &Path, target_path: &Path) {
        create_windows_shortcut(lnk_path, target_path);
    }

    #[cfg(windows)]
    fn create_windows_shortcut(lnk_path: &Path, target_path: &Path) {
        use windows_com::{
            create_shell_link, to_wide_null, ComGuard, ComInterface, IPersistFileVtbl,
            IShellLinkWVtbl,
        };

        let _com_guard = ComGuard::new();
        let (shell_link, persist_file) = create_shell_link().expect("create_shell_link failed");

        let wide_target = to_wide_null(target_path);
        let hr_set = unsafe {
            let sl = shell_link.0 as *mut ComInterface<IShellLinkWVtbl>;
            ((*(*sl).lp_vtbl).set_path)(shell_link.0, wide_target.as_ptr())
        };
        assert!(hr_set >= 0, "SetPath failed: 0x{:08x}", hr_set as u32);

        let wide_lnk = to_wide_null(lnk_path);
        let hr_save = unsafe {
            let pf = persist_file.0 as *mut ComInterface<IPersistFileVtbl>;
            ((*(*pf).lp_vtbl).save)(persist_file.0, wide_lnk.as_ptr(), 1)
        };
        assert!(hr_save >= 0, "IPersistFile::Save failed: 0x{:08x}", hr_save as u32);
    }

    #[test]
    fn test_is_shortcut_file() {
        let dir = tempdir().unwrap();
        let lnk_file = dir.path().join("folder.lnk");
        let upper_lnk = dir.path().join("FOLDER.LNK");
        let txt_file = dir.path().join("note.txt");
        let sub_dir = dir.path().join("sub.lnk");

        fs::write(&lnk_file, b"").unwrap();
        fs::write(&upper_lnk, b"").unwrap();
        fs::write(&txt_file, b"").unwrap();
        fs::create_dir(&sub_dir).unwrap();

        assert!(is_shortcut_file(&lnk_file));
        assert!(is_shortcut_file(&upper_lnk));
        assert!(!is_shortcut_file(&txt_file));
        assert!(!is_shortcut_file(&sub_dir));
    }

    #[test]
    fn test_resolve_directory_or_shortcut_non_shortcut() {
        let dir = tempdir().unwrap();
        let sub_dir = dir.path().join("photos");
        fs::create_dir(&sub_dir).unwrap();

        let resolved = resolve_directory_or_shortcut(&sub_dir).unwrap();
        assert_eq!(resolved, sub_dir);
    }

    #[cfg(windows)]
    #[test]
    fn test_resolve_directory_or_shortcut_folder_lnk() {
        let dir = tempdir().unwrap();
        let target_dir = dir.path().join("ターゲットフォルダ");
        fs::create_dir(&target_dir).unwrap();

        let lnk_path = dir.path().join("shortcut_to_folder.lnk");
        create_windows_shortcut(&lnk_path, &target_dir);

        let resolved = resolve_directory_or_shortcut(&lnk_path).unwrap();
        assert_eq!(resolved, target_dir);
    }

    #[cfg(windows)]
    #[test]
    fn test_resolve_directory_or_shortcut_broken_lnk() {
        let dir = tempdir().unwrap();
        let missing_dir = dir.path().join("non_existent_folder");
        let lnk_path = dir.path().join("broken.lnk");
        create_windows_shortcut(&lnk_path, &missing_dir);

        let result = resolve_directory_or_shortcut(&lnk_path);
        assert!(result.is_err());
    }

    #[cfg(windows)]
    #[test]
    fn test_resolve_directory_or_shortcut_chained_lnk() {
        let dir = tempdir().unwrap();
        let target_dir = dir.path().join("final_folder");
        fs::create_dir(&target_dir).unwrap();

        let lnk1 = dir.path().join("first.lnk");
        let lnk2 = dir.path().join("second.lnk");
        create_windows_shortcut(&lnk1, &target_dir);
        create_windows_shortcut(&lnk2, &lnk1);

        let resolved = resolve_directory_or_shortcut(&lnk2).unwrap();
        assert_eq!(resolved, target_dir);
    }

    #[cfg(windows)]
    #[test]
    fn test_classify_shortcut_target_variants() {
        let dir = tempdir().unwrap();
        let sub_dir = dir.path().join("album");
        let img_file = dir.path().join("photo.jpg");
        let txt_file = dir.path().join("note.txt");
        let missing_dir = dir.path().join("missing_album");
        let missing_img = dir.path().join("missing.png");

        fs::create_dir(&sub_dir).unwrap();
        fs::write(&img_file, b"").unwrap();
        fs::write(&txt_file, b"").unwrap();

        let lnk_dir = dir.path().join("dir.lnk");
        let lnk_img = dir.path().join("img.lnk");
        let lnk_txt = dir.path().join("txt.lnk");
        let lnk_broken_dir = dir.path().join("broken_dir.lnk");
        let lnk_broken_img = dir.path().join("broken_img.lnk");

        create_windows_shortcut(&lnk_dir, &sub_dir);
        create_windows_shortcut(&lnk_img, &img_file);
        create_windows_shortcut(&lnk_txt, &txt_file);
        create_windows_shortcut(&lnk_broken_dir, &missing_dir);
        create_windows_shortcut(&lnk_broken_img, &missing_img);

        assert_eq!(classify_shortcut_target(&lnk_dir), Some(ShortcutTargetKind::Directory(sub_dir)));
        assert_eq!(classify_shortcut_target(&lnk_img), Some(ShortcutTargetKind::Image(img_file)));
        assert_eq!(classify_shortcut_target(&lnk_txt), None);
        assert_eq!(classify_shortcut_target(&lnk_broken_dir), Some(ShortcutTargetKind::Broken { is_dir: true }));
        assert_eq!(classify_shortcut_target(&lnk_broken_img), Some(ShortcutTargetKind::Broken { is_dir: false }));
    }
}
