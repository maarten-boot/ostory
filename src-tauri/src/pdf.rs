//! S-FUN-14: export a story (Typst markup made by the frontend, `src/lib/typst.ts`) to PDF.
//! The Typst library compiles through an own `World` that holds only what the request carries:
//! the generated source and named in-memory pictures. No file system, no packages, no system
//! fonts (typst-assets only), so the PDF is the same on every OS and the source cannot reach
//! anything outside the request.

use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU16, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use typst::diag::{FileError, FileResult, PackageError, Severity, SourceDiagnostic};
use typst::foundations::{Bytes, Datetime};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World, WorldExt};
use typst_layout::PagedDocument;

use crate::archive::{civil_from_days, export_target, publish, shown, temp_name, TempPath};

/// Limits (Spec S-FUN-14).
pub const MAX_SOURCE: usize = 64 * 1024 * 1024;
pub const MAX_FILES_TOTAL: u64 = 512 * 1024 * 1024;
/// Typst interns every path for the life of the process (at most 65 535): file names are
/// `<n>.<ext>` with n below this, so repeated exports reuse the same ids.
pub const MAX_FILES: usize = 4096;
const EXTS: [&str; 6] = ["svg", "png", "jpg", "jpeg", "gif", "webp"];
/// Header of a request is JSON; bounded apart from the source it carries. C14-06: room for the
/// worst JSON escaping of a source at its limit (`\u00XX`, 6 bytes per byte), so the source limit
/// decides and gives its own message.
const MAX_HEADER: usize = 6 * MAX_SOURCE + 1024 * 1024;
/// C14-01: Typst interns every path it meets for the life of the process and panics past 65 535
/// ids while holding the interner lock (every later export would panic too). Paths in the source
/// stop the compile at the first missing file, but each `<image href>` inside an SVG is interned
/// before it is looked up, with no error: SVG image elements per request are limited, and file
/// ids above `ID_LIMIT` are refused (that export fails, the next ones are refused up front).
pub const MAX_SVG_IMAGES: usize = 1024;
const ID_LIMIT: u16 = 60_000;
/// Highest file id the World was asked for in this process.
static HIGH_ID: AtomicU16 = AtomicU16::new(0);
/// C14-09: one PDF export at a time (each takes a big stack and its pictures in memory).
static EXPORTING: Mutex<()> = Mutex::new(());
/// Typst recurses on nesting (deep lists or quotes in markdown): compile on a big stack.
const STACK: usize = 256 * 1024 * 1024;

const MAIN: &str = "/main.typ";
const BODY: &str = "/body.typ";

/// Fixed page setup (user 2026-12-13: A4, 2.5 cm, embedded fonts). The frontend's markup is
/// `body.typ`, so error positions there are the frontend's own lines.
const PREAMBLE: &str = r#"#set document(date: auto)
#set page(paper: "a4", margin: 2.5cm, numbering: "1")
#set text(font: "Libertinus Serif", size: 11pt, lang: "en")
#show raw: set text(font: "DejaVu Sans Mono")
#show math.equation: set text(font: "New Computer Modern Math")
#set par(justify: true)
#include "body.typ"
"#;

/// Request header, followed in the raw body by the bytes of `files` in order.
#[derive(Deserialize)]
struct Header {
    target: String,
    overwrite: bool,
    source: String,
    #[serde(default)]
    files: Vec<FileHead>,
}

#[derive(Deserialize)]
struct FileHead {
    name: String,
    size: u64,
}

/// A parsed export request.
#[derive(Debug)]
pub struct Job {
    pub target: String,
    pub overwrite: bool,
    pub source: String,
    pub files: Vec<(String, Vec<u8>)>,
}

#[derive(Serialize, Debug, Default)]
pub struct Report {
    pub path: String,
    pub pages: usize,
    pub bytes: u64,
    pub warnings: Vec<String>,
}

/// `<n>.<ext>`, n a decimal below `MAX_FILES` without leading zeros, ext from `EXTS`.
pub fn check_file_name(name: &str) -> Result<(), String> {
    let bad = || format!("bad picture name {name:?}");
    let (n, ext) = name.split_once('.').ok_or_else(bad)?;
    if !EXTS.contains(&ext)
        || n.is_empty()
        || n.len() > 4
        || !n.bytes().all(|b| b.is_ascii_digit())
        || (n.len() > 1 && n.starts_with('0'))
        || n.parse::<usize>().map_err(|_| bad())? >= MAX_FILES
    {
        return Err(bad());
    }
    Ok(())
}

/// Number of `<image` elements (also with a namespace prefix, `<svg:image`) in SVG bytes.
pub fn svg_images(data: &[u8]) -> usize {
    let mut n = 0;
    for (i, _) in data.iter().enumerate().filter(|(_, &b)| b == b'<') {
        let rest = &data[i + 1..];
        let name_end = rest
            .iter()
            .position(|b| !(b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b':')))
            .unwrap_or(rest.len());
        let name = &rest[..name_end];
        let local = name.rsplit(|&b| b == b':').next().unwrap_or(name);
        if local.eq_ignore_ascii_case(b"image") {
            n += 1;
        }
    }
    n
}

/// Raw body: u32 little-endian header length, JSON header, then the file bytes back to back.
pub fn parse(body: &[u8]) -> Result<Job, String> {
    let len = body
        .get(..4)
        .ok_or("PDF request too short")?
        .try_into()
        .map(u32::from_le_bytes)
        .map_err(|_| "PDF request too short")? as usize;
    if len > MAX_HEADER {
        return Err("PDF request header too large".into());
    }
    let head = body.get(4..4 + len).ok_or("PDF request truncated")?;
    let h: Header = serde_json::from_slice(head).map_err(|e| format!("PDF request: {e}"))?;
    if h.source.len() > MAX_SOURCE {
        return Err(format!(
            "story too large for PDF ({} MiB, limit {} MiB)",
            h.source.len() >> 20,
            MAX_SOURCE >> 20
        ));
    }
    if h.files.len() > MAX_FILES {
        return Err(format!("too many pictures (limit {MAX_FILES})"));
    }
    let total: u64 = h.files.iter().map(|f| f.size).fold(0, u64::saturating_add);
    if total > MAX_FILES_TOTAL {
        return Err(format!(
            "pictures too large for PDF (limit {} MiB in total)",
            MAX_FILES_TOTAL >> 20
        ));
    }
    let mut rest = &body[4 + len..];
    if rest.len() as u64 != total {
        return Err("PDF request: picture sizes do not match the data".into());
    }
    let mut files = Vec::with_capacity(h.files.len());
    let mut seen = std::collections::HashSet::new();
    let mut svg_imgs = 0;
    for f in h.files {
        check_file_name(&f.name)?;
        if !seen.insert(f.name.clone()) {
            return Err(format!("picture {:?} given twice", f.name));
        }
        let (data, tail) = rest.split_at(f.size as usize);
        if f.name.ends_with(".svg") {
            svg_imgs += svg_images(data);
            if svg_imgs > MAX_SVG_IMAGES {
                return Err(format!(
                    "the diagrams and SVG pictures hold too many embedded images (limit {MAX_SVG_IMAGES})"
                ));
            }
        }
        files.push((f.name, data.to_vec()));
        rest = tail;
    }
    Ok(Job {
        target: h.target,
        overwrite: h.overwrite,
        source: h.source,
        files,
    })
}

/// Fonts from typst-assets, parsed once.
static FONTS: LazyLock<(LazyHash<FontBook>, Vec<Font>)> = LazyLock::new(|| {
    let fonts: Vec<Font> = typst_assets::fonts()
        .flat_map(|data| Font::iter(Bytes::new(data)))
        .collect();
    (LazyHash::new(FontBook::from_fonts(&fonts)), fonts)
});

static LIBRARY: LazyLock<LazyHash<Library>> = LazyLock::new(|| LazyHash::new(Library::default()));

fn file_id(path: &str) -> FileId {
    RootedPath::new(
        VirtualRoot::Project,
        VirtualPath::new(path).expect("fixed path"),
    )
    .intern()
}

/// Date at `now` (seconds since 1970, UTC) shifted by `shift` seconds (Typst `today(offset:)`;
/// without an offset the UTC date: no time-zone data in the app).
fn date_at(now: i64, shift: i64) -> Option<Datetime> {
    // C14-08: a huge `today(offset:)` gives none, never an overflow (±34 000 years is plenty)
    let t = now
        .checked_add(shift)
        .filter(|t| t.unsigned_abs() < 1 << 40)?;
    let (y, m, d) = civil_from_days(t.div_euclid(86_400));
    Datetime::from_ymd(i32::try_from(y).ok()?, m as u8, d as u8)
}

struct StoryWorld {
    main: FileId,
    sources: HashMap<FileId, Source>,
    files: HashMap<FileId, Bytes>,
    /// Export time, seconds since 1970 (UTC).
    now: i64,
}

impl StoryWorld {
    fn new(source: String, files: Vec<(String, Vec<u8>)>, now: SystemTime) -> Self {
        let main = file_id(MAIN);
        let body = file_id(BODY);
        let mut sources = HashMap::new();
        sources.insert(main, Source::new(main, PREAMBLE.to_string()));
        sources.insert(body, Source::new(body, source));
        let files = files
            .into_iter()
            .map(|(name, data)| (file_id(&format!("/{name}")), Bytes::new(data)))
            .collect();
        let now = now
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        Self {
            main,
            sources,
            files,
            now,
        }
    }

    /// C14-01: ids above the limit are refused (see `ID_LIMIT`).
    fn spent(id: FileId) -> Option<FileError> {
        let n = id.into_raw().get();
        HIGH_ID.fetch_max(n, Ordering::Relaxed);
        (n > ID_LIMIT).then(|| {
            FileError::Other(Some(
                "too many file paths in this session; restart the app to export again".into(),
            ))
        })
    }

    fn denied(id: FileId) -> FileError {
        match id.get().root() {
            VirtualRoot::Package(_) => FileError::Package(PackageError::Other(Some(
                "packages are not available in PDF export".into(),
            ))),
            VirtualRoot::Project => {
                FileError::NotFound(PathBuf::from(id.get().vpath().get_with_slash()))
            }
        }
    }

    /// `path:line:column` of a diagnostic span, 1-based.
    fn place(&self, span: typst::syntax::DiagSpan) -> String {
        let Some(id) = span.id() else {
            return String::new();
        };
        let name = id
            .get()
            .vpath()
            .get_with_slash()
            .trim_start_matches('/')
            .to_string();
        let pos = self
            .range(span)
            .and_then(|r| self.sources.get(&id)?.lines().byte_to_line_column(r.start));
        match pos {
            Some((l, c)) => format!("{name}:{}:{}: ", l + 1, c + 1),
            None => format!("{name}: "),
        }
    }

    fn describe(&self, d: &SourceDiagnostic) -> String {
        let kind = match d.severity {
            Severity::Error => "error",
            Severity::Warning => "warning",
        };
        let mut s = format!("{}{kind}: {}", self.place(d.span), d.message);
        for h in &d.hints {
            s.push_str("\n  hint: ");
            s.push_str(&h.v);
        }
        s
    }
}

impl World for StoryWorld {
    fn library(&self) -> &LazyHash<Library> {
        &LIBRARY
    }
    fn book(&self) -> &LazyHash<FontBook> {
        &FONTS.0
    }
    fn main(&self) -> FileId {
        self.main
    }
    fn source(&self, id: FileId) -> FileResult<Source> {
        if let Some(e) = Self::spent(id) {
            return Err(e);
        }
        self.sources.get(&id).cloned().ok_or_else(|| {
            if self.files.contains_key(&id) {
                FileError::NotSource
            } else {
                Self::denied(id)
            }
        })
    }
    fn file(&self, id: FileId) -> FileResult<Bytes> {
        if let Some(e) = Self::spent(id) {
            return Err(e);
        }
        if let Some(s) = self.sources.get(&id) {
            return Ok(Bytes::from_string(s.clone()));
        }
        self.files.get(&id).cloned().ok_or_else(|| Self::denied(id))
    }
    fn font(&self, index: usize) -> Option<Font> {
        FONTS.1.get(index).cloned()
    }
    fn today(&self, offset: Option<typst::foundations::Duration>) -> Option<Datetime> {
        // `as` saturates for huge or NaN values (NaN → 0)
        date_at(self.now, offset.map(|o| o.seconds() as i64).unwrap_or(0))
    }
}

/// Compile the job's source to PDF bytes. Returns the page count, the PDF and warnings;
/// Typst errors come back as one message, one line per error.
pub fn compile(
    source: String,
    files: Vec<(String, Vec<u8>)>,
    now: SystemTime,
) -> Result<(usize, Vec<u8>, Vec<String>), String> {
    if HIGH_ID.load(Ordering::Relaxed) > ID_LIMIT {
        return Err("too many file paths in this session; restart the app to export again".into());
    }
    let run = move || {
        let r = compile_now(source, files, now);
        // C14-03: Typst's memo cache is process-wide; drop what this export left (as Typst's CLI)
        typst::comemo::evict(0);
        r
    };
    on_big_stack(run)?
}

/// Run `f` on an own thread with a big stack; a panic becomes an error.
fn on_big_stack<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    std::thread::Builder::new()
        .name("pdf-export".into())
        .stack_size(STACK)
        .spawn(f)
        .map_err(|e| format!("PDF export thread: {e}"))?
        .join()
        .map_err(|_| "PDF export failed (internal error in the Typst library)".to_string())
}

fn compile_now(
    source: String,
    files: Vec<(String, Vec<u8>)>,
    now: SystemTime,
) -> Result<(usize, Vec<u8>, Vec<String>), String> {
    {
        let world = StoryWorld::new(source, files, now);
        let warned = typst::compile::<PagedDocument>(&world);
        let mut warnings: Vec<String> = warned.warnings.iter().map(|d| world.describe(d)).collect();
        let doc = match warned.output {
            Ok(doc) => doc,
            Err(errs) => {
                let mut lines: Vec<String> = errs.iter().map(|d| world.describe(d)).collect();
                lines.append(&mut warnings);
                return Err(lines.join("\n"));
            }
        };
        let secs = world.now.rem_euclid(86_400);
        let (y, m, d) = civil_from_days(world.now.div_euclid(86_400));
        let stamp = Datetime::from_ymd_hms(
            y as i32,
            m as u8,
            d as u8,
            (secs / 3600) as u8,
            (secs / 60 % 60) as u8,
            (secs % 60) as u8,
        )
        .map(typst_pdf::Timestamp::new_utc);
        let options = typst_pdf::PdfOptions {
            timestamp: stamp,
            ..Default::default()
        };
        let pdf = typst_pdf::pdf(&doc, &options).map_err(|errs| {
            errs.iter()
                .map(|d| world.describe(d))
                .collect::<Vec<_>>()
                .join("\n")
        })?;
        Ok((doc.pages().len(), pdf, warnings))
    }
}

/// `.pdf` appended when the name lacks it (any case); then the target is no longer the name the
/// user confirmed in the dialog, so it must not replace an existing file.
pub fn with_pdf_ext(target: &Path, overwrite: bool) -> (PathBuf, bool) {
    let has = target
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("pdf"));
    if has {
        (target.to_path_buf(), overwrite)
    } else {
        let mut s = target.as_os_str().to_owned();
        // `book.` → `book.pdf`, not `book..pdf`
        s.push(if s.to_string_lossy().ends_with('.') {
            "pdf"
        } else {
            ".pdf"
        });
        (PathBuf::from(s), false)
    }
}

/// Whole export: check the target, compile, write to a hidden temporary file next to it, rename.
pub fn export(root: &Path, target: &Path, job: Job) -> Result<Report, String> {
    let _one = match EXPORTING.try_lock() {
        Ok(g) => g,
        Err(std::sync::TryLockError::Poisoned(p)) => p.into_inner(),
        Err(std::sync::TryLockError::WouldBlock) => {
            return Err("a PDF export is already running".into())
        }
    };
    let root = root
        .canonicalize()
        .map_err(|e| format!("project folder: {e}"))?;
    let (target, overwrite) = with_pdf_ext(target, job.overwrite);
    let dest = export_target(&root, &target, overwrite, "PDF")?;
    let parent = dest.parent().ok_or("export target has no folder")?;
    let (pages, pdf, warnings) = compile(job.source, job.files, SystemTime::now())?;
    let tmp = TempPath {
        path: parent.join(format!("{}.tmp", temp_name("pdf"))),
        dir: false,
    };
    let mut f = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp.path)
        .map_err(|e| format!("{}: {e}", tmp.path.display()))?;
    f.write_all(&pdf)
        .and_then(|_| f.sync_all())
        .map_err(|e| format!("{}: {e}", tmp.path.display()))?;
    drop(f);
    publish(&tmp, &dest, overwrite)?;
    Ok(Report {
        path: shown(&dest),
        pages,
        bytes: pdf.len() as u64,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ostory-pdf-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn body(header: &str, blobs: &[&[u8]]) -> Vec<u8> {
        let mut b = (header.len() as u32).to_le_bytes().to_vec();
        b.extend_from_slice(header.as_bytes());
        for x in blobs {
            b.extend_from_slice(x);
        }
        b
    }

    const SVG: &[u8] =
        br#"<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10"/></svg>"#;

    fn now() -> SystemTime {
        // 2026-12-14 12:00:00 UTC
        UNIX_EPOCH + std::time::Duration::from_secs(1_797_249_600)
    }

    #[test]
    fn names() {
        for ok in ["0.svg", "1.png", "4095.webp", "12.jpeg", "7.gif", "3.jpg"] {
            assert!(check_file_name(ok).is_ok(), "{ok}");
        }
        for bad in [
            "4096.png",
            "01.png",
            "a.png",
            ".png",
            "1.PNG",
            "1.pdf",
            "1.png.svg",
            "../1.png",
            "1",
            "",
            "-1.png",
            "1 .png",
            "99999.png",
        ] {
            assert!(check_file_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn parse_requests() {
        let h = r#"{"target":"/x/a.pdf","overwrite":false,"source":"= Hi","files":[{"name":"0.svg","size":3},{"name":"1.png","size":2}]}"#;
        let j = parse(&body(h, &[b"abc", b"de"])).unwrap();
        assert_eq!(
            j.files,
            vec![
                ("0.svg".into(), b"abc".to_vec()),
                ("1.png".into(), b"de".to_vec())
            ]
        );
        assert_eq!(j.source, "= Hi");
        // sizes vs data, duplicates, bad names, short, header length past the end
        assert!(parse(&body(h, &[b"abc", b"d"])).is_err());
        assert!(parse(&body(h, &[b"abc", b"def"])).is_err());
        let dup = r#"{"target":"t","overwrite":false,"source":"","files":[{"name":"0.svg","size":0},{"name":"0.svg","size":0}]}"#;
        assert!(parse(&body(dup, &[])).unwrap_err().contains("twice"));
        let bad = r#"{"target":"t","overwrite":false,"source":"","files":[{"name":"../0.svg","size":0}]}"#;
        assert!(parse(&body(bad, &[])).is_err());
        assert!(parse(&[1, 0]).is_err());
        assert!(parse(&[255, 255, 0, 0, b'{']).is_err());
        let huge = format!(
            r#"{{"target":"t","overwrite":false,"source":"","files":[{{"name":"0.svg","size":{}}}]}}"#,
            MAX_FILES_TOTAL + 1
        );
        assert!(parse(&body(&huge, &[])).unwrap_err().contains("too large"));
        let over = format!(
            r#"{{"target":"t","overwrite":false,"source":"","files":[{{"name":"0.svg","size":{}}},{{"name":"1.svg","size":{}}}]}}"#,
            u64::MAX,
            u64::MAX
        );
        assert!(parse(&body(&over, &[])).is_err());
    }

    #[test]
    fn compiles_text_and_pictures() {
        let src = "= Title\n\n#\"Some \\\"quoted\\\" text.\"\n\n#image(\"/0.svg\", width: 2cm)\n\n#pagebreak()\n\n#raw(\"fn main() {}\", lang: \"rust\", block: true)\n\n#datetime.today().display()\n";
        let (pages, pdf, warnings) =
            compile(src.into(), vec![("0.svg".into(), SVG.to_vec())], now()).unwrap();
        assert_eq!(pages, 2);
        assert!(pdf.starts_with(b"%PDF-"), "not a PDF");
        assert!(warnings.is_empty(), "{warnings:?}");
    }

    #[test]
    fn today_is_export_date() {
        let w = StoryWorld::new(String::new(), vec![], now());
        assert_eq!(w.today(None), Datetime::from_ymd(2026, 12, 14));
        assert_eq!(date_at(w.now, -13 * 3600), Datetime::from_ymd(2026, 12, 13));
        assert_eq!(date_at(w.now, 12 * 3600), Datetime::from_ymd(2026, 12, 15));
    }

    #[test]
    fn nothing_outside_the_request() {
        let world_files = vec![("0.png".into(), b"not a png".to_vec())];
        for (src, want) in [
            ("#read(\"/etc/passwd\")", "not found"),
            ("#image(\"/1.svg\")", "not found"),
            (
                "#import \"@preview/cetz:0.3.0\": *",
                "packages are not available",
            ),
            ("#include \"/main.typ\"", "cyclic"),
            ("#image(\"/0.png\")", "failed to decode"),
            ("#plugin(\"/0.png\")", ""),
        ] {
            let err = compile(src.into(), world_files.clone(), now()).unwrap_err();
            assert!(err.to_lowercase().contains(want), "{src}: {err}");
            assert!(
                err.contains("body.typ:1:"),
                "{src}: position missing: {err}"
            );
        }
    }

    /// T-PDF-01/02: the markup `src/lib/typst.ts` generates for its golden sample (written by its vitest with
    /// UPDATE_PDF_SAMPLE=1) compiles without errors or warnings: frontend and Rust checked end to end.
    #[test]
    fn frontend_sample_compiles() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("testdata/pdf-sample");
        let source = fs::read_to_string(dir.join("body.typ")).unwrap();
        let mut files = Vec::new();
        for e in fs::read_dir(&dir).unwrap() {
            let name = e.unwrap().file_name().into_string().unwrap();
            if name != "body.typ" {
                check_file_name(&name).unwrap();
                files.push((name.clone(), fs::read(dir.join(&name)).unwrap()));
            }
        }
        assert!(!files.is_empty());
        let (pages, pdf, warnings) =
            compile(source, files, now()).unwrap_or_else(|e| panic!("{e}"));
        assert_eq!(
            pages, 4,
            "book, chapter text, tall picture scaled to one page (C14-16), notes: page break before each direct sub-item"
        );
        assert!(pdf.starts_with(b"%PDF-"));
        assert!(warnings.is_empty(), "{warnings:?}");
        // To look at it: OSTORY_PDF_SAMPLE_OUT=/some/file.pdf cargo test frontend_sample
        if let Some(out) = std::env::var_os("OSTORY_PDF_SAMPLE_OUT") {
            fs::write(out, &pdf).unwrap();
        }
    }

    #[test]
    fn deep_nesting_does_not_overflow() {
        let src = format!("{}x{}", "#quote[".repeat(500), "]".repeat(500));
        // Either compiles or reports Typst's own nesting limit; never a crash.
        if let Err(e) = compile(src, vec![], now()) {
            assert!(!e.contains("internal error"), "{e}");
        }
        assert!(HIGH_ID.load(Ordering::Relaxed) > 0, "file ids are tracked");
    }

    /// C14-11: a panic on the compile thread becomes an error, the app goes on.
    #[test]
    fn panic_becomes_error() {
        let r: Result<(), String> = on_big_stack(|| panic!("boom"));
        assert!(r.unwrap_err().contains("internal error"));
    }

    /// C14-08: huge `today(offset:)` values give none, no overflow.
    #[test]
    fn today_huge_offsets() {
        let n = 1_797_249_600;
        assert_eq!(date_at(n, i64::MAX), None);
        assert_eq!(date_at(n, i64::MIN), None);
        assert_eq!(date_at(n, 1 << 41), None);
        let src = "#datetime.today(offset: 999999999999).display()\n#datetime.today(offset: -999999999999)";
        assert!(compile(src.into(), vec![], now()).is_err());
    }

    /// C14-01/06/11: limits of the request.
    #[test]
    fn request_limits() {
        // header length above the limit
        let mut b = ((MAX_HEADER + 1) as u32).to_le_bytes().to_vec();
        b.push(b'{');
        assert!(parse(&b).unwrap_err().contains("header too large"));
        // source above 64 MiB: the source limit decides, also when JSON escaping makes it bigger
        let big = format!(
            r#"{{"target":"t","overwrite":false,"source":"{}"}}"#,
            "\\n".repeat(MAX_SOURCE + 1)
        );
        assert!(big.len() > MAX_SOURCE + 1024 * 1024);
        assert!(parse(&body(&big, &[]))
            .unwrap_err()
            .contains("story too large"));
        // more than 4096 pictures
        let many: Vec<String> = (0..=MAX_FILES)
            .map(|i| format!(r#"{{"name":"{i}.png","size":0}}"#))
            .collect();
        let h = format!(
            r#"{{"target":"t","overwrite":false,"source":"","files":[{}]}}"#,
            many.join(",")
        );
        assert!(parse(&body(&h, &[]))
            .unwrap_err()
            .contains("too many pictures"));
        // SVG image elements, counted over all SVGs of the request
        let svg = |n: usize| {
            format!(
                r#"<svg xmlns="http://www.w3.org/2000/svg">{}</svg>"#,
                r#"<image href="a.png"/>"#.repeat(n)
            )
        };
        let (a, c) = (svg(600), svg(425));
        let h = format!(
            r#"{{"target":"t","overwrite":false,"source":"","files":[{{"name":"0.svg","size":{}}},{{"name":"1.svg","size":{}}}]}}"#,
            a.len(),
            c.len()
        );
        assert!(parse(&body(&h, &[a.as_bytes(), c.as_bytes()]))
            .unwrap_err()
            .contains("too many embedded images"));
        let ok = svg(424);
        let h = format!(
            r#"{{"target":"t","overwrite":false,"source":"","files":[{{"name":"0.svg","size":{}}},{{"name":"1.svg","size":{}}}]}}"#,
            a.len(),
            ok.len()
        );
        assert!(parse(&body(&h, &[a.as_bytes(), ok.as_bytes()])).is_ok());
        // a PNG is not scanned
        assert_eq!(
            svg_images(b"<image/><svg:image href='x'/><IMAGE><imagex/><g>image</g>"),
            3
        );
    }

    #[test]
    fn shown_paths() {
        assert_eq!(shown(Path::new(r"\\?\C:\x\a.pdf")), r"C:\x\a.pdf");
        assert_eq!(shown(Path::new(r"\\?\UNC\srv\s\a.pdf")), r"\\srv\s\a.pdf");
        assert_eq!(shown(Path::new("/x/a.pdf")), "/x/a.pdf");
    }

    #[test]
    fn pdf_names() {
        let p = |s: &str, o| with_pdf_ext(Path::new(s), o);
        assert_eq!(p("/x/a.pdf", true), (PathBuf::from("/x/a.pdf"), true));
        assert_eq!(p("/x/a.PDF", true), (PathBuf::from("/x/a.PDF"), true));
        assert_eq!(p("/x/a", true), (PathBuf::from("/x/a.pdf"), false));
        assert_eq!(p("/x/a.", true), (PathBuf::from("/x/a.pdf"), false));
        assert_eq!(p("/x/a.md", true), (PathBuf::from("/x/a.md.pdf"), false));
        assert_eq!(p("/x/.pdf", true), (PathBuf::from("/x/.pdf.pdf"), false));
    }

    #[test]
    fn export_writes_via_temp_and_refuses_project_and_existing() {
        let base = tmpdir("export");
        let root = base.join("proj");
        fs::create_dir_all(&root).unwrap();
        let job = |t: &Path, ow: bool| Job {
            target: t.display().to_string(),
            overwrite: ow,
            source: "Hello".into(),
            files: vec![],
        };
        let t = base.join("book");
        let r = export(&root, &t, job(&t, false)).unwrap();
        assert!(r.path.ends_with("book.pdf"), "{}", r.path);
        assert_eq!(r.pages, 1);
        assert!(fs::read(base.join("book.pdf"))
            .unwrap()
            .starts_with(b"%PDF-"));
        // appended `.pdf` never replaces, even with overwrite
        assert!(export(&root, &t, job(&t, true))
            .unwrap_err()
            .contains("already exists"));
        let t2 = base.join("book.PDF");
        // the same file only with overwrite (case-sensitive file systems: a different name)
        let _ = export(&root, &t2, job(&t2, true)).unwrap();
        let inside = root.join("x.pdf");
        assert!(export(&root, &inside, job(&inside, false))
            .unwrap_err()
            .contains("inside"));
        // failed compile leaves nothing behind
        let bad = Job {
            source: "#read(\"/x\")".into(),
            ..job(&base.join("bad.pdf"), false)
        };
        assert!(export(&root, &base.join("bad.pdf"), bad).is_err());
        let left: Vec<_> = fs::read_dir(&base)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.starts_with(".ostory"))
            .collect();
        assert!(left.is_empty(), "{left:?}");
        assert!(!base.join("bad.pdf").exists());

        // overwrite=true replaces an existing file
        let o = base.join("old.pdf");
        fs::write(&o, b"old").unwrap();
        export(&root, &o, job(&o, true)).unwrap();
        assert!(fs::read(&o).unwrap().starts_with(b"%PDF-"));
        // an existing folder: refused without overwrite, fails with it, nothing left
        let d = base.join("dir.pdf");
        fs::create_dir(&d).unwrap();
        assert!(export(&root, &d, job(&d, false))
            .unwrap_err()
            .contains("already exists"));
        assert!(export(&root, &d, job(&d, true)).is_err());
        assert!(d.is_dir());
        #[cfg(unix)]
        {
            // an existing link: refused without overwrite; with it the link is replaced, never followed
            let outside = base.join("outside.txt");
            fs::write(&outside, b"keep").unwrap();
            let l = base.join("link.pdf");
            std::os::unix::fs::symlink(&outside, &l).unwrap();
            assert!(export(&root, &l, job(&l, false))
                .unwrap_err()
                .contains("already exists"));
            export(&root, &l, job(&l, true)).unwrap();
            assert!(!fs::symlink_metadata(&l).unwrap().file_type().is_symlink());
            assert_eq!(fs::read(&outside).unwrap(), b"keep");
        }
        // C14-09: one export at a time
        {
            let _busy = EXPORTING.lock().unwrap();
            let t = base.join("busy.pdf");
            assert!(export(&root, &t, job(&t, false))
                .unwrap_err()
                .contains("already running"));
        }

        // C14-02: a file that appears after the check is never replaced without overwrite
        let late = base.join("late.pdf");
        let tmp = TempPath {
            path: base.join(".ostory-pdf-test.tmp"),
            dir: false,
        };
        fs::write(&tmp.path, b"new").unwrap();
        fs::write(&late, b"theirs").unwrap();
        assert!(publish(&tmp, &late, false)
            .unwrap_err()
            .contains("already exists"));
        assert_eq!(fs::read(&late).unwrap(), b"theirs");
        drop(tmp);
        let left: Vec<_> = fs::read_dir(&base)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.starts_with(".ostory"))
            .collect();
        assert!(left.is_empty(), "{left:?}");
        fs::remove_dir_all(&base).unwrap();
    }
}
