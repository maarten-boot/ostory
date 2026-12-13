//! Move a file or folder to the desktop's trash / recycle bin (delete in the tree, S-FUN-57).
//! No extra crate (the `trash` crate is unmaintained): each platform's own API, through crates Tauri
//! already ships — Linux GIO `g_file_trash`, Windows `SHFileOperationW` with undo, macOS
//! `NSFileManager trashItemAtURL`.

use std::path::Path;

/// Move `path` (file or folder, absolute) to the trash. Nothing is deleted for good.
pub fn to_trash(path: &Path) -> Result<(), String> {
    if !path.is_absolute() {
        return Err("trash: path must be absolute".into());
    }
    imp(path).map_err(|e| format!("could not move {} to the trash: {e}", path.display()))
}

#[cfg(target_os = "linux")]
fn imp(path: &Path) -> Result<(), String> {
    use gio::prelude::FileExt;
    // GIO follows the freedesktop.org trash spec (home trash or the volume's .Trash-UID); a file
    // system without a trash gives an error instead of deleting.
    gio::File::for_path(path)
        .trash(gio::Cancellable::NONE)
        .map_err(|e| e.to_string())
}

#[cfg(windows)]
fn imp(path: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::{
        SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT,
        FOF_WANTNUKEWARNING, FO_DELETE, SHFILEOPSTRUCTW,
    };
    // pFrom is a list of NUL-terminated names ending with an extra NUL
    let mut from: Vec<u16> = path.as_os_str().encode_wide().collect();
    if from.contains(&0) {
        return Err("path contains NUL".into());
    }
    from.extend([0, 0]);
    let mut op = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: from.as_ptr(),
        // ALLOWUNDO = recycle bin; WANTNUKEWARNING asks before a permanent delete (volume without a bin)
        fFlags: (FOF_ALLOWUNDO
            | FOF_NOCONFIRMATION
            | FOF_NOERRORUI
            | FOF_SILENT
            | FOF_WANTNUKEWARNING) as u16,
        ..Default::default()
    };
    // SAFETY: `op` is fully initialised; `from` outlives the call.
    let r = unsafe { SHFileOperationW(&mut op) };
    if r != 0 {
        return Err(format!("SHFileOperation error {r:#x}"));
    }
    if op.fAnyOperationsAborted != 0 {
        return Err("cancelled".into());
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn imp(path: &Path) -> Result<(), String> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let s = path.to_str().ok_or("path is not UTF-8")?;
    let url = NSURL::fileURLWithPath(&NSString::from_str(s));
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, None)
        .map_err(|e| e.localizedDescription().to_string())
}

#[cfg(not(any(target_os = "linux", windows, target_os = "macos")))]
fn imp(_path: &Path) -> Result<(), String> {
    Err("no trash support on this platform".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// Real trash on the test machine (CI: Linux, Windows, macOS runners). Uses a folder under the
    /// home directory, because /tmp is often on a file system without a trash.
    /// Opt-in (`cargo test -- --ignored trash::`): it really fills the user's trash. CI runs it on
    /// all three OS (T-DEL-02).
    #[test]
    #[ignore]
    fn moves_file_and_folder_to_trash() {
        let home = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(std::path::PathBuf::from)
            .expect("home directory");
        let base = home.join(format!(".ost-ory-trash-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("folder/sub")).unwrap();
        fs::write(base.join("file.md"), "x").unwrap();
        fs::write(base.join("folder/sub/y.md"), "y").unwrap();
        match to_trash(&base.join("file.md")) {
            Ok(()) => {
                assert!(!base.join("file.md").exists());
                to_trash(&base.join("folder")).unwrap();
                assert!(!base.join("folder").exists());
            }
            // headless Linux without a session may lack the trash backend; say so, do not fail
            Err(e) if cfg!(target_os = "linux") && e.contains("not supported") => {
                eprintln!("skipped: {e}")
            }
            Err(e) => panic!("{e}"),
        }
        assert!(to_trash(Path::new("relative")).is_err());
        let _ = fs::remove_dir_all(&base);
    }
}
