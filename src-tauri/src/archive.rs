//! S-FUN-55: export a project as `.zip` / `.tar.gz`, import such an archive into a new folder.
//! Unpacking is done here, not by the crates' `extract`/`unpack`: every entry is checked like a
//! project path (S-FUN-31), only regular files and folders are written (never links), files are
//! created with `create_new` (nothing is overwritten), and limits count the bytes actually written.

use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

/// Import limits (zip bombs, huge archives).
pub const MAX_ENTRIES: usize = 100_000;
pub const MAX_FILE: u64 = 512 * 1024 * 1024;
pub const MAX_TOTAL: u64 = 4 * 1024 * 1024 * 1024;

/// Folder names never exported (version history, S-FUN-17 later).
const SKIP_DIRS: [&str; 1] = [".git"];
const MANIFEST: &str = "ostory.toml";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Zip,
    TarGz,
}

/// Format from the file name: `.zip`, `.tar.gz`, `.tgz` (case-insensitive).
pub fn format_of(path: &Path) -> Result<Format, String> {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if name.ends_with(".zip") {
        Ok(Format::Zip)
    } else if name.ends_with(".tar.gz") || name.ends_with(".tgz") {
        Ok(Format::TarGz)
    } else {
        Err("archive name must end in .zip, .tar.gz or .tgz".into())
    }
}

/// Archive file name without its archive extension.
fn archive_stem(path: &Path) -> String {
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let lower = name.to_ascii_lowercase();
    for ext in [".tar.gz", ".tgz", ".zip"] {
        if lower.ends_with(ext) {
            return name[..name.len() - ext.len()].to_string();
        }
    }
    name.to_string()
}

#[derive(Debug, Default, Serialize)]
pub struct Report {
    pub files: usize,
    pub folders: usize,
    pub bytes: u64,
    pub warnings: Vec<String>,
}

// ---------- names ----------

fn windows_device(seg: &str) -> bool {
    let base = seg.split('.').next().unwrap_or("").to_ascii_lowercase();
    matches!(base.as_str(), "con" | "prn" | "aux" | "nul")
        || ((base.starts_with("com") || base.starts_with("lpt"))
            && base.len() == 4
            && base.as_bytes()[3].is_ascii_digit()
            && base.as_bytes()[3] != b'0')
}

/// One archive entry name → project-relative path, or why it is refused. Stricter than
/// `project::check_rel`: also names Windows or macOS cannot hold (`<>"|?*`, control characters,
/// trailing dot/space, device names), so an imported project works on every platform.
pub fn check_entry_name(name: &str) -> Result<String, String> {
    let bad = |why: &str| Err(format!("archive entry {name:?}: {why}"));
    if name.is_empty() || name.starts_with('/') {
        return bad("absolute or empty path");
    }
    for seg in name.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." {
            return bad("empty, \".\" or \"..\" path segment");
        }
        if let Some(c) = seg
            .chars()
            .find(|&c| (c as u32) < 0x20 || c == '\u{7f}' || "\\:<>\"|?*".contains(c))
        {
            return bad(&format!("character not allowed (U+{:04X})", c as u32));
        }
        if seg.ends_with('.') || seg.ends_with(' ') {
            return bad("name ends with a dot or space");
        }
        if windows_device(seg) {
            return bad("Windows device name");
        }
    }
    crate::project::check_rel(name).map_err(|e| format!("archive entry {name:?}: {e}"))?;
    Ok(name.to_string())
}

/// Folder name for an imported project (like New project, S-FUN-34).
pub fn safe_folder_name(name: &str) -> String {
    let mut s: String = name
        .chars()
        .map(|c| {
            if (c as u32) < 0x20 || "\\/:*?\"<>|".contains(c) || c.is_whitespace() {
                '-'
            } else {
                c
            }
        })
        .collect();
    s = s.trim_matches(|c| c == '.' || c == '-').to_string();
    if s.is_empty() {
        s = "imported-story".into();
    }
    if windows_device(&s) {
        s.push('-');
    }
    s
}

// ---------- time ----------

/// Days since 1970-01-01 → (year, month, day), proleptic Gregorian (H. Hinnant's algorithm).
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

#[cfg(test)]
fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = i64::from(if m > 2 { m - 3 } else { m + 9 });
    let doy = (153 * mp + 2) / 5 + i64::from(d) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// File time → zip time. Zip (DOS) times have no time zone and are usually local time; Ost-ory writes
/// UTC (no time-zone data in the app) and does not take zip times on import. Zip holds 1980..2107;
/// outside that the zip default is used.
fn zip_time(t: SystemTime) -> Option<zip::DateTime> {
    let secs = t.duration_since(UNIX_EPOCH).ok()?.as_secs() as i64;
    let (y, mo, d) = civil_from_days(secs.div_euclid(86_400));
    let s = secs.rem_euclid(86_400);
    zip::DateTime::from_date_and_time(
        u16::try_from(y).ok()?,
        mo as u8,
        d as u8,
        (s / 3600) as u8,
        (s / 60 % 60) as u8,
        (s % 60) as u8,
    )
    .ok()
}

// ---------- export ----------

enum Item {
    Dir(String, SystemTime),
    File(String, PathBuf, u64, SystemTime),
}

/// Walk the project: folders and regular files, sorted; `.git` and links/special files skipped.
fn collect(
    root: &Path,
    dir: &Path,
    rel: &str,
    out: &mut Vec<Item>,
    warn: &mut Vec<String>,
) -> Result<(), String> {
    let mut names: Vec<_> = fs::read_dir(dir)
        .map_err(|e| format!("{}: {e}", dir.display()))?
        .filter_map(|e| e.ok())
        .collect();
    names.sort_by_key(|e| e.file_name());
    for e in names {
        let Some(name) = e.file_name().to_str().map(str::to_string) else {
            warn.push(format!(
                "skipped (name is not UTF-8): {}",
                e.path().display()
            ));
            continue;
        };
        let r = if rel.is_empty() {
            name.clone()
        } else {
            format!("{rel}/{name}")
        };
        let meta = fs::symlink_metadata(e.path()).map_err(|e2| format!("{r}: {e2}"))?;
        if meta.file_type().is_symlink() {
            warn.push(format!("skipped link: {r}"));
        } else if meta.is_dir() {
            if rel.is_empty() && SKIP_DIRS.contains(&name.as_str()) {
                continue;
            }
            out.push(Item::Dir(r.clone(), meta.modified().unwrap_or(UNIX_EPOCH)));
            collect(root, &e.path(), &r, out, warn)?;
        } else if meta.is_file() {
            let mtime = meta.modified().unwrap_or(UNIX_EPOCH);
            out.push(Item::File(r, e.path(), meta.len(), mtime));
        } else {
            warn.push(format!("skipped special file: {r}"));
        }
    }
    let _ = root;
    Ok(())
}

/// Export the project at `root` to `target` (format from its name). Written to a temporary file
/// next to the target, then renamed.
pub fn export(root: &Path, target: &Path) -> Result<Report, String> {
    let format = format_of(target)?;
    let root = root
        .canonicalize()
        .map_err(|e| format!("project folder: {e}"))?;
    if !target.is_absolute() {
        return Err("export target must be an absolute path".into());
    }
    let parent = target
        .parent()
        .ok_or("export target has no folder")?
        .canonicalize()
        .map_err(|e| format!("export folder: {e}"))?;
    if parent.starts_with(&root) {
        return Err("the archive cannot be written inside the project folder".into());
    }
    let top = root
        .file_name()
        .and_then(|n| n.to_str())
        .map(safe_folder_name)
        .unwrap_or_else(|| "story".into());
    let mut report = Report::default();
    let mut items = Vec::new();
    collect(&root, &root, "", &mut items, &mut report.warnings)?;

    let file_name = target.file_name().ok_or("export target has no file name")?;
    let tmp = parent.join(format!(".{}.ostory-tmp", file_name.to_string_lossy()));
    let result = (|| -> Result<(), String> {
        let f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| format!("{}: {e}", tmp.display()))?;
        match format {
            Format::Zip => write_zip(f, &top, &items, &mut report)?,
            Format::TarGz => write_targz(f, &top, &items, &mut report)?,
        }
        fs::rename(&tmp, parent.join(file_name)).map_err(|e| format!("rename: {e}"))
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map(|()| report)
}

fn write_zip(f: File, top: &str, items: &[Item], report: &mut Report) -> Result<(), String> {
    use zip::write::SimpleFileOptions;
    let err = |e: zip::result::ZipError| e.to_string();
    let mut z = zip::ZipWriter::new(f);
    let dir_opts = SimpleFileOptions::default().unix_permissions(0o755);
    z.add_directory(format!("{top}/"), dir_opts).map_err(err)?;
    for item in items {
        match item {
            Item::Dir(r, mtime) => {
                let o = match zip_time(*mtime) {
                    Some(t) => dir_opts.last_modified_time(t),
                    None => dir_opts,
                };
                z.add_directory(format!("{top}/{r}/"), o).map_err(err)?;
                report.folders += 1;
            }
            Item::File(r, path, len, mtime) => {
                let mut o = SimpleFileOptions::default()
                    .compression_method(zip::CompressionMethod::Deflated)
                    .unix_permissions(0o644)
                    .large_file(*len >= u64::from(u32::MAX));
                if let Some(t) = zip_time(*mtime) {
                    o = o.last_modified_time(t);
                }
                z.start_file(format!("{top}/{r}"), o).map_err(err)?;
                let n = io::copy(
                    &mut File::open(path).map_err(|e| format!("{r}: {e}"))?,
                    &mut z,
                )
                .map_err(|e| format!("{r}: {e}"))?;
                report.files += 1;
                report.bytes += n;
            }
        }
    }
    let f = z.finish().map_err(err)?;
    f.sync_all().map_err(|e| e.to_string())
}

fn write_targz(f: File, top: &str, items: &[Item], report: &mut Report) -> Result<(), String> {
    let gz = flate2::write::GzEncoder::new(f, flate2::Compression::default());
    let mut t = tar::Builder::new(gz);
    t.mode(tar::HeaderMode::Deterministic);
    let header = |kind: tar::EntryType, size: u64, mode: u32, mtime: u64| {
        let mut h = tar::Header::new_gnu();
        h.set_entry_type(kind);
        h.set_size(size);
        h.set_mode(mode);
        h.set_mtime(mtime);
        h.set_uid(0);
        h.set_gid(0);
        h
    };
    let e = |e: io::Error| e.to_string();
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mut h = header(tar::EntryType::Directory, 0, 0o755, now);
    t.append_data(&mut h, format!("{top}/"), io::empty())
        .map_err(e)?;
    for item in items {
        match item {
            Item::Dir(r, mtime) => {
                let secs = mtime
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                let mut h = header(tar::EntryType::Directory, 0, 0o755, secs);
                t.append_data(&mut h, format!("{top}/{r}/"), io::empty())
                    .map_err(e)?;
                report.folders += 1;
            }
            Item::File(r, path, _, mtime) => {
                let f = File::open(path).map_err(|e2| format!("{r}: {e2}"))?;
                // size from the open file, so a file changing between walk and write stays consistent
                let len = f.metadata().map_err(|e2| format!("{r}: {e2}"))?.len();
                let secs = mtime
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                let mut h = header(tar::EntryType::Regular, len, 0o644, secs);
                t.append_data(&mut h, format!("{top}/{r}"), f.take(len))
                    .map_err(|e2| format!("{r}: {e2}"))?;
                report.files += 1;
                report.bytes += len;
            }
        }
    }
    let gz = t.into_inner().map_err(e)?;
    let f = gz.finish().map_err(e)?;
    f.sync_all().map_err(e)
}

// ---------- import ----------

/// Writes checked entries below `base` (a fresh temporary folder), counting limits.
struct Unpacker {
    base: PathBuf,
    entries: usize,
    total: u64,
    seen: HashSet<String>,
    dirs: HashSet<String>,
    files: HashSet<String>,
    report: Report,
}

impl Unpacker {
    fn new(base: PathBuf) -> Self {
        Self {
            base,
            entries: 0,
            total: 0,
            seen: HashSet::new(),
            dirs: HashSet::new(),
            files: HashSet::new(),
            report: Report::default(),
        }
    }

    fn count(&mut self) -> Result<(), String> {
        self.entries += 1;
        if self.entries > MAX_ENTRIES {
            return Err(format!("archive has more than {MAX_ENTRIES} entries"));
        }
        Ok(())
    }

    /// Case-folded key: names that differ only in case are one name on Windows/macOS.
    fn key(rel: &str) -> String {
        rel.to_lowercase()
    }

    fn dir(&mut self, rel: &str) -> Result<(), String> {
        let rel = check_entry_name(rel)?;
        self.make_dirs(&rel)
    }

    fn make_dirs(&mut self, rel: &str) -> Result<(), String> {
        let mut acc = String::new();
        for seg in rel.split('/') {
            if !acc.is_empty() {
                acc.push('/');
            }
            acc.push_str(seg);
            let k = Self::key(&acc);
            if self.files.contains(&k) {
                return Err(format!("archive entry {acc:?} is both a file and a folder"));
            }
            if self.dirs.insert(k) {
                fs::create_dir(self.base.join(&acc)).map_err(|e| format!("{acc}: {e}"))?;
                self.report.folders += 1;
            }
        }
        Ok(())
    }

    fn file(
        &mut self,
        rel: &str,
        data: &mut dyn Read,
        mtime: Option<SystemTime>,
    ) -> Result<(), String> {
        let rel = check_entry_name(rel)?;
        let k = Self::key(&rel);
        if !self.seen.insert(k.clone()) || self.dirs.contains(&k) {
            return Err(format!("archive entry {rel:?} appears twice (names differing only in case count as the same)"));
        }
        if let Some((parent, _)) = rel.rsplit_once('/') {
            self.make_dirs(parent)?;
        }
        self.files.insert(k);
        let path = self.base.join(&rel);
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|e| format!("{rel}: {e}"))?;
        let n =
            io::copy(&mut data.take(MAX_FILE + 1), &mut f).map_err(|e| format!("{rel}: {e}"))?;
        if n > MAX_FILE {
            return Err(format!("{rel}: file larger than {} MiB", MAX_FILE >> 20));
        }
        self.total += n;
        if self.total > MAX_TOTAL {
            return Err(format!(
                "archive unpacks to more than {} GiB",
                MAX_TOTAL >> 30
            ));
        }
        if let Some(t) = mtime {
            let _ = f.set_modified(t);
        }
        self.report.files += 1;
        self.report.bytes += n;
        Ok(())
    }

    fn skip(&mut self, rel: &str, what: &str) {
        self.report.warnings.push(format!("skipped {what}: {rel}"));
    }
}

/// Unix file type bits of a zip entry's mode: 0 when absent.
const S_IFMT: u32 = 0o170_000;
const S_IFREG: u32 = 0o100_000;
const S_IFDIR: u32 = 0o040_000;

fn unpack_zip(archive: &Path, u: &mut Unpacker) -> Result<(), String> {
    let f = File::open(archive).map_err(|e| format!("{}: {e}", archive.display()))?;
    let mut z = zip::ZipArchive::new(f).map_err(|e| format!("not a readable zip archive: {e}"))?;
    if z.len() > MAX_ENTRIES {
        return Err(format!("archive has more than {MAX_ENTRIES} entries"));
    }
    for i in 0..z.len() {
        u.count()?;
        let mut e = z.by_index(i).map_err(|e| format!("zip entry {i}: {e}"))?;
        let name = e
            .name()
            .map_err(|e| format!("zip entry {i}: {e}"))?
            .into_owned();
        if e.encrypted() {
            return Err(format!("archive entry {name:?} is encrypted"));
        }
        let kind = e.unix_mode().map(|m| m & S_IFMT).unwrap_or(0);
        let rel = name.strip_suffix('/').unwrap_or(&name).to_string();
        if e.is_symlink() {
            u.skip(&rel, "link");
        } else if e.is_dir() || kind == S_IFDIR {
            u.dir(&rel)?;
        } else if kind != 0 && kind != S_IFREG {
            u.skip(&rel, "special file");
        } else {
            match e.compression() {
                zip::CompressionMethod::Stored | zip::CompressionMethod::Deflated => {}
                m => {
                    return Err(format!(
                        "archive entry {name:?}: compression {m:?} not supported"
                    ))
                }
            }
            u.file(&rel, &mut e, None)?; // zip times are local time of unknown zone: not taken
        }
    }
    Ok(())
}

fn unpack_targz(archive: &Path, u: &mut Unpacker) -> Result<(), String> {
    let f = File::open(archive).map_err(|e| format!("{}: {e}", archive.display()))?;
    let mut t = tar::Archive::new(flate2::read::GzDecoder::new(io::BufReader::new(f)));
    let entries = t
        .entries()
        .map_err(|e| format!("not a readable tar.gz archive: {e}"))?;
    for e in entries {
        u.count()?;
        let mut e = e.map_err(|e| format!("not a readable tar.gz archive: {e}"))?;
        let raw = e.path_bytes().into_owned();
        let name =
            String::from_utf8(raw).map_err(|_| "archive entry name is not UTF-8".to_string())?;
        // `tar -czf x.tgz .` writes "./a/b": the leading "./" is harmless
        let mut rel = name.as_str();
        while let Some(r) = rel.strip_prefix("./") {
            rel = r;
        }
        let rel = rel.strip_suffix('/').unwrap_or(rel).to_string();
        let kind = e.header().entry_type();
        if rel.is_empty() || rel == "." {
            if kind.is_dir() {
                continue; // the archive's own "./"
            }
            return Err(format!("archive entry {name:?}: empty path"));
        }
        let mtime = e
            .header()
            .mtime()
            .ok()
            .map(|s| UNIX_EPOCH + Duration::from_secs(s));
        match kind {
            tar::EntryType::Directory => u.dir(&rel)?,
            tar::EntryType::Regular | tar::EntryType::Continuous => u.file(&rel, &mut e, mtime)?,
            tar::EntryType::Symlink | tar::EntryType::Link => u.skip(&rel, "link"),
            tar::EntryType::Char | tar::EntryType::Block | tar::EntryType::Fifo => {
                u.skip(&rel, "special file")
            }
            other => u.skip(&rel, &format!("entry of type {other:?}")),
        }
    }
    Ok(())
}

/// Import `archive` into a new folder in `parent`; returns the new project folder.
pub fn import(archive: &Path, parent: &Path) -> Result<(PathBuf, Report), String> {
    let format = format_of(archive)?;
    if !archive.is_absolute() || !parent.is_absolute() {
        return Err("archive and target folder must be absolute paths".into());
    }
    let parent = parent
        .canonicalize()
        .map_err(|e| format!("target folder: {e}"))?;
    if !parent.is_dir() {
        return Err("target is not a folder".into());
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = parent.join(format!(".ostory-import-{}-{stamp}", std::process::id()));
    fs::create_dir(&tmp).map_err(|e| format!("{}: {e}", tmp.display()))?;
    let result = (|| -> Result<(PathBuf, Report), String> {
        let mut u = Unpacker::new(tmp.clone());
        match format {
            Format::Zip => unpack_zip(archive, &mut u)?,
            Format::TarGz => unpack_targz(archive, &mut u)?,
        }
        // project root: ostory.toml at the top, or one top folder holding it
        let (src, name) = if tmp.join(MANIFEST).is_file() {
            (tmp.clone(), archive_stem(archive))
        } else {
            let tops: Vec<_> = fs::read_dir(&tmp)
                .map_err(|e| e.to_string())?
                .filter_map(|e| e.ok())
                .collect();
            match tops.as_slice() {
                [one] if one.path().join(MANIFEST).is_file() => {
                    (one.path(), one.file_name().to_string_lossy().into_owned())
                }
                _ => {
                    return Err(format!(
                        "not an Ost-ory project archive: expected {MANIFEST} at the top or in one top folder"
                    ))
                }
            }
        };
        let target = parent.join(safe_folder_name(&name));
        if fs::symlink_metadata(&target).is_ok() {
            return Err(format!("{} already exists", target.display()));
        }
        fs::rename(&src, &target).map_err(|e| format!("{}: {e}", target.display()))?;
        Ok((target, u.report))
    })();
    let _ = fs::remove_dir_all(&tmp);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ost-ory-arc-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }

    fn sample_project(base: &Path) -> PathBuf {
        let p = base.join("My Story");
        fs::create_dir_all(p.join("story/ch1")).unwrap();
        fs::create_dir_all(p.join("picture")).unwrap();
        fs::create_dir_all(p.join(".git/objects")).unwrap();
        fs::create_dir_all(p.join("sheet")).unwrap(); // empty folder kept
        fs::write(p.join("ostory.toml"), "format = 1\nname = \"My Story\"\n").unwrap();
        fs::write(p.join("story/ch1/intro.md"), "# Über\n").unwrap();
        fs::write(p.join("picture/a.png"), [0u8, 1, 2, 255]).unwrap();
        fs::write(p.join(".gitattributes"), "* text=auto eol=lf\n").unwrap();
        fs::write(p.join(".git/HEAD"), "ref: x\n").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink("/etc/passwd", p.join("story/link.md")).unwrap();
        p
    }

    fn tree(root: &Path) -> Vec<String> {
        let mut out = Vec::new();
        fn walk(root: &Path, d: &Path, out: &mut Vec<String>) {
            for e in fs::read_dir(d).unwrap() {
                let e = e.unwrap();
                let r = e
                    .path()
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/");
                if e.file_type().unwrap().is_dir() {
                    out.push(format!("{r}/"));
                    walk(root, &e.path(), out);
                } else {
                    out.push(r);
                }
            }
        }
        walk(root, root, &mut out);
        out.sort();
        out
    }

    #[test]
    fn names() {
        for ok in [
            "a",
            "story/ch1/intro.md",
            "über/ß.md",
            ".ostory/cache/x",
            "a b/c",
        ] {
            assert!(check_entry_name(ok).is_ok(), "{ok}");
        }
        for bad in [
            "",
            "/etc/passwd",
            "../x",
            "a/../../x",
            "a//b",
            "./a",
            "a/.",
            "C:/x",
            "C:x",
            "a\\b",
            "a/b:c",
            "a<b",
            "a|b",
            "a?b",
            "a*b",
            "a\"b",
            "a\u{1}b",
            "a/b.",
            "a/b ",
            "con",
            "NUL.txt",
            "x/com1.md",
            "lpt9",
        ] {
            assert!(check_entry_name(bad).is_err(), "{bad:?}");
        }
        assert!(check_entry_name("com0").is_ok());
        assert!(check_entry_name("console.md").is_ok());
        assert_eq!(safe_folder_name("My Story"), "My-Story");
        assert_eq!(safe_folder_name("..x:y.."), "x-y");
        assert_eq!(safe_folder_name("con"), "con-");
        assert_eq!(safe_folder_name("..."), "imported-story");
        assert_eq!(archive_stem(Path::new("/a/B.Tar.GZ")), "B");
        assert_eq!(format_of(Path::new("x.TGZ")), Ok(Format::TarGz));
        assert!(format_of(Path::new("x.tar")).is_err());
    }

    #[test]
    fn dates_round_trip() {
        for (y, m, d) in [
            (1970, 1, 1),
            (1980, 1, 1),
            (2000, 2, 29),
            (2026, 12, 13),
            (2107, 12, 31),
        ] {
            assert_eq!(civil_from_days(days_from_civil(y, m, d)), (y, m, d));
        }
        let t = UNIX_EPOCH + Duration::from_secs(1_797_179_869); // 2026-12-13
        let z = zip_time(t).unwrap();
        assert_eq!((z.year(), z.month(), z.day()), (2026, 12, 13));
        assert!(zip_time(UNIX_EPOCH).is_none()); // before 1980
    }

    #[test]
    fn export_import_round_trip_both_formats() {
        let base = tmpdir("rt");
        let p = sample_project(&base);
        let out = base.join("out");
        fs::create_dir(&out).unwrap();
        for name in ["b.zip", "b.tar.gz"] {
            let target = out.join(name);
            let r = export(&p, &target).unwrap();
            assert_eq!(r.files, 4, "{name}");
            #[cfg(unix)]
            assert!(
                r.warnings.iter().any(|w| w.contains("story/link.md")),
                "{name}"
            );
            let dest = base.join(format!("in-{name}"));
            fs::create_dir(&dest).unwrap();
            let (root, rep) = import(&target, &dest).unwrap();
            assert_eq!(root, dest.join("My-Story"));
            assert_eq!(rep.files, 4);
            assert_eq!(
                tree(&root),
                [
                    ".gitattributes",
                    "ostory.toml",
                    "picture/",
                    "picture/a.png",
                    "sheet/",
                    "story/",
                    "story/ch1/",
                    "story/ch1/intro.md"
                ]
            );
            assert_eq!(
                fs::read(root.join("picture/a.png")).unwrap(),
                [0u8, 1, 2, 255]
            );
            assert_eq!(
                fs::read_to_string(root.join("story/ch1/intro.md")).unwrap(),
                "# Über\n"
            );
            // no temp folders left
            assert_eq!(fs::read_dir(&dest).unwrap().count(), 1);
            // second import: target exists
            assert!(import(&target, &dest)
                .unwrap_err()
                .contains("already exists"));
            assert_eq!(fs::read_dir(&dest).unwrap().count(), 1);
        }
        assert_eq!(fs::read_dir(&out).unwrap().count(), 2); // no temp files
        assert!(export(&p, &p.join("x.zip"))
            .unwrap_err()
            .contains("inside the project"));
        assert!(export(&p, &out.join("x.rar")).is_err());
        let _ = fs::remove_dir_all(&base);
    }

    // ---- hostile archives ----

    fn zip_with(entries: &[(&str, &[u8], Option<u32>)]) -> Vec<u8> {
        use zip::write::SimpleFileOptions;
        let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, data, mode) in entries {
            let mut o =
                SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
            if let Some(m) = mode {
                o = o.unix_permissions(*m);
            }
            if name.ends_with('/') {
                z.add_directory(*name, o).unwrap();
            } else {
                z.start_file(*name, o).unwrap();
                z.write_all(data).unwrap();
            }
        }
        z.finish().unwrap().into_inner()
    }

    /// Two entries with the same name (the writer refuses that, so rename one in the bytes).
    fn dup_zip() -> Vec<u8> {
        let mut b = zip_with(&[("p/ostory.toml", M, None), ("p/ostory.tomX", M, None)]);
        let (from, to) = (b"ostory.tomX", b"ostory.toml");
        for i in 0..=b.len() - from.len() {
            if &b[i..i + from.len()] == from {
                b[i..i + from.len()].copy_from_slice(to);
            }
        }
        b
    }

    fn tgz_with(entries: &[(&str, &[u8], tar::EntryType, Option<&str>)]) -> Vec<u8> {
        let gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        let mut t = tar::Builder::new(gz);
        for (name, data, kind, link) in entries {
            let mut h = tar::Header::new_gnu();
            h.set_entry_type(*kind);
            h.set_size(data.len() as u64);
            h.set_mode(0o644);
            // raw name bytes, so "../" and absolute names reach the reader as written
            let n = name.as_bytes();
            h.as_old_mut().name[..n.len()].copy_from_slice(n);
            if let Some(l) = link {
                h.set_link_name(l).unwrap();
            }
            h.set_cksum();
            t.append(&h, *data).unwrap();
        }
        t.into_inner().unwrap().finish().unwrap()
    }

    fn try_import(base: &Path, file: &str, bytes: &[u8]) -> Result<(PathBuf, Report), String> {
        let a = base.join(file);
        fs::write(&a, bytes).unwrap();
        let dest = base.join(format!("dest-{file}"));
        fs::create_dir(&dest).unwrap();
        let r = import(&a, &dest);
        let left: Vec<_> = fs::read_dir(&dest)
            .unwrap()
            .filter_map(|e| e.ok())
            .collect();
        if r.is_err() {
            assert!(left.is_empty(), "{file}: leftovers after failed import");
        }
        r
    }

    const M: &[u8] = b"format = 1\nname = \"x\"\n";

    #[test]
    fn hostile_zip_archives_refused() {
        let base = tmpdir("hz");
        let cases: Vec<(&str, Vec<u8>, &str)> = vec![
            (
                "slip.zip",
                zip_with(&[("p/ostory.toml", M, None), ("p/../../evil", b"x", None)]),
                "..",
            ),
            (
                "abs.zip",
                zip_with(&[("p/ostory.toml", M, None), ("/tmp/evil", b"x", None)]),
                "absolute",
            ),
            (
                "drive.zip",
                zip_with(&[("p/ostory.toml", M, None), ("C:/evil", b"x", None)]),
                "not allowed",
            ),
            (
                "bs.zip",
                zip_with(&[("p/ostory.toml", M, None), ("p\\..\\evil", b"x", None)]),
                "not allowed",
            ),
            (
                "case.zip",
                zip_with(&[
                    ("p/ostory.toml", M, None),
                    ("p/A.md", b"1", None),
                    ("p/a.md", b"2", None),
                ]),
                "twice",
            ),
            (
                "filedir.zip",
                zip_with(&[
                    ("p/ostory.toml", M, None),
                    ("p/x", b"1", None),
                    ("p/x/y", b"2", None),
                ]),
                "both",
            ),
            (
                "noproj.zip",
                zip_with(&[("p/readme.md", b"x", None)]),
                "not an Ost-ory project",
            ),
            (
                "two.zip",
                zip_with(&[("p/ostory.toml", M, None), ("q/ostory.toml", M, None)]),
                "not an Ost-ory project",
            ),
            (
                "dev.zip",
                zip_with(&[("p/ostory.toml", M, None), ("p/aux.md", b"x", None)]),
                "device",
            ),
        ];
        for (file, bytes, want) in cases {
            let e = try_import(&base, file, &bytes).unwrap_err();
            assert!(e.contains(want), "{file}: {e}");
        }
        assert!(!base.parent().unwrap().join("evil").exists());
        // duplicate names in a zip: the zip reader keeps one entry per name, nothing is written twice
        let (root, rep) = try_import(&base, "dup.zip", &dup_zip()).unwrap();
        assert_eq!(
            (rep.files, tree(&root)),
            (1, vec!["ostory.toml".to_string()])
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn zip_links_and_special_files_skipped() {
        let base = tmpdir("zl");
        let bytes = {
            use zip::write::SimpleFileOptions;
            let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
            let o = SimpleFileOptions::default();
            z.start_file("p/ostory.toml", o).unwrap();
            z.write_all(M).unwrap();
            z.add_symlink("p/link", "/etc/passwd", o).unwrap();
            z.add_symlink("p/up", "../..", o).unwrap();
            z.start_file("p/ok.md", o).unwrap();
            z.write_all(b"ok").unwrap();
            z.finish().unwrap().into_inner()
        };
        let (root, rep) = try_import(&base, "l.zip", &bytes).unwrap();
        assert_eq!(tree(&root), ["ok.md", "ostory.toml"]);
        assert_eq!(rep.warnings.len(), 2, "{:?}", rep.warnings);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn hostile_tar_archives_refused_or_skipped() {
        use tar::EntryType as T;
        let base = tmpdir("ht");
        for (file, bytes, want) in [
            (
                "slip.tgz",
                tgz_with(&[
                    ("p/ostory.toml", M, T::Regular, None),
                    ("p/../../evil", b"x", T::Regular, None),
                ]),
                "..",
            ),
            (
                "abs.tgz",
                tgz_with(&[
                    ("p/ostory.toml", M, T::Regular, None),
                    ("/tmp/evil", b"x", T::Regular, None),
                ]),
                "absolute",
            ),
            (
                "case.tgz",
                tgz_with(&[
                    ("p/ostory.toml", M, T::Regular, None),
                    ("p/A", b"1", T::Regular, None),
                    ("p/a", b"2", T::Regular, None),
                ]),
                "twice",
            ),
        ] {
            let e = try_import(&base, file, &bytes).unwrap_err();
            assert!(e.contains(want), "{file}: {e}");
        }
        // links never written, even when a later file goes "through" them
        let bytes = tgz_with(&[
            ("./", b"", T::Directory, None),
            ("./p/ostory.toml", M, T::Regular, None),
            ("./p/l", b"", T::Symlink, Some("/tmp")),
            ("./p/h", b"", T::Link, Some("/etc/passwd")),
            ("./p/dev", b"", T::Char, None),
            ("./p/ok.md", b"ok", T::Regular, None),
        ]);
        let (root, rep) = try_import(&base, "links.tar.gz", &bytes).unwrap();
        assert_eq!(tree(&root), ["ok.md", "ostory.toml"]);
        assert_eq!(rep.warnings.len(), 3, "{:?}", rep.warnings);
        let bytes = tgz_with(&[
            ("p/ostory.toml", M, T::Regular, None),
            ("p/l", b"", T::Symlink, Some("/tmp")),
            ("p/l/evil", b"x", T::Regular, None),
        ]);
        let (root, _) = try_import(&base, "through.tgz", &bytes).unwrap();
        assert!(root.join("l").is_dir() && !root.join("l").is_symlink()); // a real folder, not the link target
        assert!(!Path::new("/tmp/evil").exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn limits_count_written_bytes() {
        let base = tmpdir("lim");
        // a deflate "bomb": 600 MiB of zeros compresses to well under 1 MiB
        let a = base.join("bomb.zip");
        {
            use zip::write::SimpleFileOptions;
            let mut z = zip::ZipWriter::new(File::create(&a).unwrap());
            let o = SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .large_file(true);
            z.start_file("p/ostory.toml", o).unwrap();
            z.write_all(M).unwrap();
            z.start_file("p/zeros", o).unwrap();
            let chunk = vec![0u8; 1 << 20];
            for _ in 0..600 {
                z.write_all(&chunk).unwrap();
            }
            z.finish().unwrap();
        }
        assert!(fs::metadata(&a).unwrap().len() < 4 << 20);
        let dest = base.join("d");
        fs::create_dir(&dest).unwrap();
        let e = import(&a, &dest).unwrap_err();
        assert!(e.contains("larger than 512 MiB"), "{e}");
        assert_eq!(fs::read_dir(&dest).unwrap().count(), 0);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn too_many_entries() {
        let base = tmpdir("many");
        let mut entries: Vec<(String, &[u8], Option<u32>)> =
            vec![("p/ostory.toml".into(), M, None)];
        for i in 0..MAX_ENTRIES {
            entries.push((format!("p/d/{i}/"), b"", None));
        }
        let refs: Vec<(&str, &[u8], Option<u32>)> = entries
            .iter()
            .map(|(n, d, m)| (n.as_str(), *d, *m))
            .collect();
        let e = try_import(&base, "many.zip", &zip_with(&refs)).unwrap_err();
        assert!(e.contains("more than 100000 entries"), "{e}");
        let _ = fs::remove_dir_all(&base);
    }
}
