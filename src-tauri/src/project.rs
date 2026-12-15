//! S-FUN-16, S-FUN-29..35: project folder, manifest `ostory.toml`, per-tab trees, path confinement.
//!
//! All project file access goes through [`safe_join`]: relative paths only, no `..`,
//! and the resolved path (symlinks followed) must stay inside the project root (S-FUN-31).

use serde::Serialize;
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::{
    fs,
    path::{Component, Path, PathBuf},
};
use toml_edit::{value, Array, DocumentMut, Item, Table};

pub const MANIFEST: &str = "ostory.toml";
/// Highest manifest `format` this build understands (S-FUN-30).
pub const FORMAT: i64 = 1;
/// Tab name → top-level folder (S-FUN-29).
pub const KINDS: [(&str, &str); 5] = [
    ("Story", "story"),
    ("Text", "text"),
    ("Picture", "picture"),
    ("Sheet", "sheet"),
    ("Code", "code"),
];
pub const CACHE_DIR: &str = ".ostory/cache";
pub const ORDER_FILE: &str = "_order";
pub const NAMES_SUFFIX: &str = ".names.toml";
const MAX_DEPTH: usize = 32;
const MAX_NODES: usize = 20_000;

const TEMPLATE: &str = r#"# Ost-ory project manifest (S-FUN-30). Hand-editable; comments are kept when the app saves.
format = 1
name = ""

# Per-project tab order/visibility; overrides the user's settings.json (S-UI-07).
# [tabs]
# order  = ["Story", "Text", "Picture", "Sheet", "Code"]
# hidden = []

[run]               # code execution (S-FUN-20)
timeout_s = 30
network = false

[vcs]               # auto-commit interval in minutes, 0 = off (S-FUN-22)
autocommit_min = 10
"#;

const GITATTRIBUTES: &str =
    "* text=auto eol=lf\n*.png binary\n*.jpg binary\n*.jpeg binary\n*.gif binary\n*.webp binary\n*.ico binary\n";

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Run {
    pub timeout_s: i64,
    pub network: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Vcs {
    pub autocommit_min: i64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Manifest {
    pub format: i64,
    pub name: String,
    /// Raw `[tabs]` table as JSON; normalised in the frontend like settings.json (S-UI-10).
    pub tabs: Option<Value>,
    pub run: Run,
    pub vcs: Vcs,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Node {
    /// Shown name: the file name (`Chapter 1.md`), or the folder name for a folder-only item.
    pub name: String,
    /// Project-relative path with `/` separators: the item's file if it has one
    /// (`story/intro/motivation.md`), else its folder.
    pub path: String,
    /// Has a folder of sub-items (expandable).
    pub dir: bool,
    /// `path` is a file with the item's own content.
    pub file: bool,
    /// Folder holding the sub-items, if any (S-FUN-56: `X.<ext>` and `X/` form one item).
    pub folder: Option<String>,
    pub children: Vec<Node>,
}

// ---------- path confinement (S-FUN-31) ----------

/// Syntactic check of a project-relative path: `/`-separated, every segment a plain name
/// (no empty, `.`, `..`, `\\`, `:` or NUL; `:` also blocks Windows drive prefixes).
pub fn check_rel(rel: &str) -> Result<PathBuf, String> {
    let bad_seg = |s: &str| s.is_empty() || s == "." || s == ".." || s.contains(['\\', ':', '\0']);
    if rel.starts_with('/') || rel.split('/').any(bad_seg) {
        return Err(format!("path not allowed: {rel:?}"));
    }
    let p = Path::new(rel);
    if p.is_absolute() || !p.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(format!("path not allowed: {rel:?}"));
    }
    Ok(p.to_path_buf())
}

/// Join `rel` to `root` and verify the result, after resolving symlinks of the deepest
/// existing ancestor, is still inside `root`. Dangling symlinks are rejected.
pub fn safe_join(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel = check_rel(rel)?;
    let croot = root
        .canonicalize()
        .map_err(|e| format!("project root: {e}"))?;
    let full = croot.join(&rel);
    let mut probe = full.clone();
    while fs::symlink_metadata(&probe).is_err() {
        if !probe.pop() {
            break;
        }
    }
    let resolved = probe
        .canonicalize()
        .map_err(|e| format!("cannot resolve {}: {e}", probe.display()))?;
    if !resolved.starts_with(&croot) {
        return Err(format!("path escapes project folder: {}", rel.display()));
    }
    Ok(full)
}

// ---------- manifest (S-FUN-30) ----------

fn item_to_json(item: &Item) -> Value {
    match item {
        Item::Value(v) => value_to_json(v),
        Item::Table(t) => Value::Object(
            t.iter()
                .map(|(k, v)| (k.to_string(), item_to_json(v)))
                .collect(),
        ),
        Item::ArrayOfTables(a) => Value::Array(
            a.iter()
                .map(|t| item_to_json(&Item::Table(t.clone())))
                .collect(),
        ),
        Item::None => Value::Null,
    }
}

fn value_to_json(v: &toml_edit::Value) -> Value {
    use toml_edit::Value as V;
    match v {
        V::String(s) => Value::String(s.value().clone()),
        V::Integer(i) => Value::from(*i.value()),
        V::Float(f) => serde_json::Number::from_f64(*f.value())
            .map(Value::Number)
            .unwrap_or(Value::Null),
        V::Boolean(b) => Value::Bool(*b.value()),
        V::Datetime(d) => Value::String(d.value().to_string()),
        V::Array(a) => Value::Array(a.iter().map(value_to_json).collect()),
        V::InlineTable(t) => Value::Object(
            t.iter()
                .map(|(k, v)| (k.to_string(), value_to_json(v)))
                .collect::<Map<_, _>>(),
        ),
    }
}

fn int_in(
    t: Option<&Item>,
    key: &str,
    lo: i64,
    hi: i64,
    default: i64,
    w: &mut Vec<String>,
    section: &str,
) -> i64 {
    match t.and_then(|t| t.get(key)) {
        None => default,
        Some(i) => match i.as_integer() {
            Some(n) if (lo..=hi).contains(&n) => n,
            _ => {
                w.push(format!(
                    "{MANIFEST}: {section}.{key} must be an integer {lo}..{hi}; using {default}"
                ));
                default
            }
        },
    }
}

/// Warn about keys of a table section that Ost-ory does not know (C3-09).
fn unknown_keys(t: Option<&Item>, section: &str, known: &[&str], w: &mut Vec<String>) {
    let Some(t) = t else { return };
    match t.as_table_like() {
        Some(tl) => {
            for (k, _) in tl.iter() {
                if !known.contains(&k) {
                    w.push(format!("{MANIFEST}: unknown key ignored: {section}.{k}"));
                }
            }
        }
        None => w.push(format!("{MANIFEST}: [{section}] must be a table; ignored")),
    }
}

/// Tolerant parse: invalid TOML or a too-new/invalid `format` is an error; everything else
/// falls back to defaults with a warning (like settings.json, S-UI-10).
pub fn parse_manifest(text: &str) -> Result<(Manifest, Vec<String>), String> {
    let doc: DocumentMut = text
        .parse()
        .map_err(|e| format!("{MANIFEST}: invalid TOML: {e}"))?;
    let mut w = Vec::new();

    let format = match doc.get("format") {
        None => {
            w.push(format!("{MANIFEST}: format missing; assuming {FORMAT}"));
            FORMAT
        }
        Some(i) => match i.as_integer() {
            Some(n) if n > FORMAT => {
                return Err(format!(
                    "project format {n} is newer than this Ost-ory supports ({FORMAT}); please update Ost-ory"
                ))
            }
            Some(n) if n >= 1 => n,
            _ => return Err(format!("{MANIFEST}: format must be a positive integer")),
        },
    };

    let name = match doc.get("name") {
        None => String::new(),
        Some(i) => match i.as_str() {
            Some(s) => s.trim().to_string(),
            None => {
                w.push(format!("{MANIFEST}: name must be a string; ignored"));
                String::new()
            }
        },
    };

    let tabs = match doc.get("tabs") {
        None => None,
        Some(i) if i.is_table_like() => Some(item_to_json(i)),
        Some(_) => {
            w.push(format!("{MANIFEST}: [tabs] must be a table; ignored"));
            None
        }
    };

    let run_t = doc.get("run");
    let run = Run {
        timeout_s: int_in(run_t, "timeout_s", 1, 3600, 30, &mut w, "run"),
        network: match run_t.and_then(|t| t.get("network")) {
            None => false,
            Some(i) => i.as_bool().unwrap_or_else(|| {
                w.push(format!(
                    "{MANIFEST}: run.network must be true/false; using false"
                ));
                false
            }),
        },
    };
    let vcs = Vcs {
        autocommit_min: int_in(doc.get("vcs"), "autocommit_min", 0, 1440, 10, &mut w, "vcs"),
    };

    if doc.get("tabs").is_some_and(|i| i.is_table_like()) {
        unknown_keys(doc.get("tabs"), "tabs", &["order", "hidden"], &mut w);
    }
    unknown_keys(run_t, "run", &["timeout_s", "network"], &mut w);
    unknown_keys(doc.get("vcs"), "vcs", &["autocommit_min"], &mut w);
    for (k, _) in doc.iter() {
        if !["format", "name", "tabs", "run", "vcs"].contains(&k) {
            w.push(format!("{MANIFEST}: unknown key ignored: {k}"));
        }
    }
    Ok((
        Manifest {
            format,
            name,
            tabs,
            run,
            vcs,
        },
        w,
    ))
}

/// Replace (or remove with `None`) the `[tabs]` table, keeping all other content and comments.
pub fn set_tabs(text: &str, tabs: Option<(&[String], &[String])>) -> Result<String, String> {
    let mut doc: DocumentMut = text
        .parse()
        .map_err(|e| format!("{MANIFEST}: invalid TOML: {e}"))?;
    match tabs {
        None => {
            doc.remove("tabs");
        }
        Some((order, hidden)) => {
            let mut t = Table::new();
            t["order"] = value(order.iter().collect::<Array>());
            t["hidden"] = value(hidden.iter().collect::<Array>());
            doc["tabs"] = Item::Table(t);
        }
    }
    Ok(doc.to_string())
}

pub fn new_manifest(name: &str) -> String {
    let mut doc: DocumentMut = TEMPLATE.parse().expect("template is valid TOML");
    doc["name"] = value(name);
    doc.to_string()
}

/// Atomic write (temp file + rename); content is UTF-8 with LF line endings (S-FUN-32).
pub fn atomic_write(path: &Path, content: &str) -> Result<(), String> {
    atomic_write_bytes(path, content.replace("\r\n", "\n").as_bytes())
}

/// Atomic write of raw bytes (temp file + rename); S-FUN-17 restore writes file versions as stored.
pub fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    // C3-18: temp = ".<full name>.tmp-ostory" (dot → hidden in tree; cannot hit a user file "x.tmp-ostory").
    let name = path
        .file_name()
        .ok_or_else(|| format!("{}: no file name", path.display()))?;
    let tmp = path.with_file_name(format!(".{}.tmp-ostory", name.to_string_lossy()));
    let r = fs::write(&tmp, bytes)
        .map_err(|e| format!("{}: {e}", tmp.display()))
        .and_then(|_| fs::rename(&tmp, path).map_err(|e| format!("{}: {e}", path.display())));
    if r.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    r
}

// ---------- create / open ----------

/// Create a new project in `dir` (must not exist or be empty).
pub fn create(dir: &Path, name: &str) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() || name.contains(['\n', '\r']) {
        return Err("project name must be a non-empty single line".into());
    }
    if dir.exists() {
        let mut it = fs::read_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        if it.next().is_some() {
            return Err(format!("folder is not empty: {}", dir.display()));
        }
    }
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    for (_, d) in KINDS {
        fs::create_dir_all(dir.join(d)).map_err(|e| e.to_string())?;
    }
    fs::create_dir_all(dir.join(CACHE_DIR)).map_err(|e| e.to_string())?;
    atomic_write(&dir.join(MANIFEST), &new_manifest(name))?;
    atomic_write(&dir.join(".gitattributes"), GITATTRIBUTES)?;
    atomic_write(&dir.join("story").join("start.md"), &format!("# {name}\n"))?;
    Ok(())
}

pub fn open(dir: &Path) -> Result<(PathBuf, Manifest, Vec<String>), String> {
    let root = dir
        .canonicalize()
        .map_err(|e| format!("{}: {e}", dir.display()))?;
    let text = match fs::read_to_string(root.join(MANIFEST)) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Err(format!(
                "not an Ost-ory project (no {MANIFEST}): {}",
                root.display()
            ))
        }
        Err(e) => return Err(format!("{MANIFEST}: {e}")),
    };
    let (mut m, w) = parse_manifest(&text)?;
    if m.name.is_empty() {
        m.name = root
            .file_name()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default();
    }
    Ok((root, m, w))
}

pub fn save_tabs(root: &Path, tabs: Option<(&[String], &[String])>) -> Result<(), String> {
    let path = safe_join(root, MANIFEST)?;
    let text = fs::read_to_string(&path).map_err(|e| format!("{MANIFEST}: {e}"))?;
    atomic_write(&path, &set_tabs(&text, tabs)?)
}

// ---------- text items (S-FUN-38) ----------

/// Largest text item the editor opens.
pub const MAX_TEXT: u64 = 5 * 1024 * 1024;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct TextItem {
    pub path: String,
    pub content: String,
    /// Fingerprint of the content on disk; passed back on save to detect outside changes.
    pub rev: String,
}

/// Content fingerprint (SipHash via std, stable within one app run; no extra crate).
pub fn rev_of(content: &str) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    content.hash(&mut h);
    format!("{:016x}-{}", h.finish(), content.len())
}

/// Full path of item `rel` (C13-17): item rules, inside the project, and no link in any existing
/// segment below the project folder — so it stays inside its tab folder.
pub(crate) fn item_path(root: &Path, rel: &str) -> Result<PathBuf, String> {
    check_item_rel(rel)?;
    let full = safe_join(root, rel)?;
    let mut probe = root
        .canonicalize()
        .map_err(|e| format!("project root: {e}"))?;
    for seg in rel.split('/') {
        probe.push(seg);
        match fs::symlink_metadata(&probe) {
            Ok(m) if m.file_type().is_symlink() => {
                return Err(format!("{rel}: path goes through a link; not an item"))
            }
            Ok(_) => {}
            Err(_) => break, // not there yet (new item)
        }
    }
    Ok(full)
}

/// Item must sit inside one of the tab folders, not be the folder itself, and not be a reserved file.
fn check_item_rel(rel: &str) -> Result<(), String> {
    check_rel(rel)?;
    let mut parts = rel.split('/');
    let top = parts.next().unwrap_or_default();
    if !KINDS.iter().any(|(_, d)| *d == top) || parts.next().is_none() {
        return Err(format!("not an item path: {rel:?}"));
    }
    // C3-06/C3-07: every segment, not only the last; same filter as the tree (S-FUN-33).
    for seg in rel.split('/').skip(1) {
        if seg.starts_with('.') || seg == ORDER_FILE || seg.ends_with(NAMES_SUFFIX) {
            return Err(format!("reserved name: {seg:?}"));
        }
    }
    Ok(())
}

/// Largest binary item (pictures) read for display (S-FUN-42).
pub const MAX_BYTES: u64 = 20 * 1024 * 1024;

/// Raw bytes of an item (raster pictures); same path rules as text items.
pub fn read_bytes(root: &Path, rel: &str) -> Result<Vec<u8>, String> {
    let p = item_path(root, rel)?;
    let meta = fs::metadata(&p).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => format!("{rel}: not found"),
        _ => format!("{rel}: {e}"),
    })?;
    if !meta.is_file() {
        return Err(format!("{rel}: not a file"));
    }
    if meta.len() > MAX_BYTES {
        return Err(format!(
            "{rel}: {} bytes, larger than {MAX_BYTES}; not opened",
            meta.len()
        ));
    }
    fs::read(&p).map_err(|e| format!("{rel}: {e}"))
}

pub fn read_text(root: &Path, rel: &str) -> Result<TextItem, String> {
    let p = item_path(root, rel)?;
    let meta = fs::metadata(&p).map_err(|e| match e.kind() {
        // Fixed text: the editor recognises it to recreate a file deleted outside (C3-04).
        std::io::ErrorKind::NotFound => format!("{rel}: not found"),
        _ => format!("{rel}: {e}"),
    })?;
    if !meta.is_file() {
        return Err(format!("{rel}: not a file"));
    }
    if meta.len() > MAX_TEXT {
        return Err(format!(
            "{rel}: {} bytes, larger than {MAX_TEXT}; not opened",
            meta.len()
        ));
    }
    let bytes = fs::read(&p).map_err(|e| format!("{rel}: {e}"))?;
    let content =
        String::from_utf8(bytes).map_err(|_| format!("{rel}: not UTF-8 text (binary file?)"))?;
    let rev = rev_of(&content);
    Ok(TextItem {
        path: rel.to_string(),
        content,
        rev,
    })
}

/// Save. `expected_rev`: rev from the last read/save; None = create, file must not exist.
/// If the file changed on disk since then, nothing is written and an error says so.
pub fn write_text(
    root: &Path,
    rel: &str,
    content: &str,
    expected_rev: Option<&str>,
) -> Result<String, String> {
    if content.len() as u64 > MAX_TEXT {
        return Err(format!("{rel}: content larger than {MAX_TEXT} bytes"));
    }
    let p = item_path(root, rel)?;
    let on_disk = match fs::read(&p) {
        Ok(b) => Some(String::from_utf8_lossy(&b).into_owned()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(format!("{rel}: {e}")),
    };
    match (expected_rev, &on_disk) {
        (None, Some(_)) => return Err(format!("{rel}: already exists")),
        (Some(_), None) => return Err(format!("{rel}: was deleted outside the app")),
        (Some(r), Some(d)) if rev_of(d) != r => {
            return Err(format!(
                "{rel}: changed outside the app since it was opened; not saved"
            ))
        }
        _ => {}
    }
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("{rel}: {e}"))?;
    }
    let text = content.replace("\r\n", "\n");
    atomic_write(&p, &text)?;
    Ok(rev_of(&text))
}

// ---------- trees (S-FUN-33) ----------

pub fn kind_dir(kind: &str) -> Result<&'static str, String> {
    KINDS
        .iter()
        .find(|(k, _)| *k == kind)
        .map(|(_, d)| *d)
        .ok_or_else(|| format!("unknown tab: {kind}"))
}

/// Tree for one tab. Missing folder → empty tree. Hidden (`.`), `_order`, `*.names.toml` and
/// symlinks are skipped; order from `_order` first, the rest alphabetically.
pub fn tree(root: &Path, kind: &str) -> Result<(Vec<Node>, Vec<String>), String> {
    let d = kind_dir(kind)?;
    let base = safe_join(root, d)?;
    let mut w = Vec::new();
    // C13-17: items never go through a link, the tab folder included
    if fs::symlink_metadata(&base).is_ok_and(|m| m.file_type().is_symlink()) {
        w.push(format!("{d}: is a link; not shown"));
        return Ok((vec![], w));
    }
    if !base.is_dir() {
        return Ok((vec![], w));
    }
    let mut count = 0;
    let lim = Limits {
        depth: MAX_DEPTH,
        nodes: MAX_NODES,
    };
    let nodes = walk(&base, d, 0, &lim, &mut count, &mut w);
    Ok((nodes, w))
}

/// Tree limits (S-FUN-33); parameter so tests can use small values.
struct Limits {
    depth: usize,
    nodes: usize,
}

fn read_order(dir: &Path, rel: &str, w: &mut Vec<String>) -> Vec<String> {
    let Ok(text) = fs::read_to_string(dir.join(ORDER_FILE)) else {
        return vec![];
    };
    let mut out: Vec<String> = Vec::new();
    for line in text.lines() {
        let l = line.trim();
        if l.is_empty() || l.starts_with('#') {
            continue;
        }
        if out.iter().any(|x| x == l) {
            w.push(format!("{rel}/{ORDER_FILE}: duplicate entry ignored: {l}"));
        } else {
            out.push(l.to_string());
        }
    }
    out
}

/// `depth` = folder levels below the tab folder; contents of level `lim.depth` folders are not listed.
fn walk(
    dir: &Path,
    rel: &str,
    depth: usize,
    lim: &Limits,
    count: &mut usize,
    w: &mut Vec<String>,
) -> Vec<Node> {
    if depth >= lim.depth {
        w.push(format!(
            "{rel}: deeper than {} levels; not shown",
            lim.depth
        ));
        return vec![];
    }
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(e) => {
            w.push(format!("{rel}: {e}"));
            return vec![];
        }
    };
    let items = list_items(entries, rel, w);
    let groups = pair_items(rel, items, w);
    let order = read_order(dir, rel, w);
    for o in &order {
        if !groups.iter().any(|g| g.matches(o)) {
            w.push(format!("{rel}/{ORDER_FILE}: unknown entry ignored: {o}"));
        }
    }
    let pos = |g: &TreeItem| order.iter().position(|o| g.matches(o));
    let mut groups = groups;
    groups.sort_by(|a, b| match (pos(a), pos(b)) {
        (Some(x), Some(y)) => x.cmp(&y),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => a
            .name()
            .to_lowercase()
            .cmp(&b.name().to_lowercase())
            .then(a.name().cmp(b.name())),
    });
    let mut out = Vec::new();
    for g in groups {
        if *count >= lim.nodes {
            w.push(format!("more than {} items; tree truncated", lim.nodes));
            break;
        }
        *count += 1;
        let folder = g.folder.as_ref().map(|f| format!("{rel}/{f}"));
        let children = match &g.folder {
            Some(f) => walk(
                &dir.join(f),
                &format!("{rel}/{f}"),
                depth + 1,
                lim,
                count,
                w,
            ),
            None => vec![],
        };
        let name = g.name().to_string();
        out.push(Node {
            path: format!("{rel}/{name}"),
            name,
            dir: g.folder.is_some(),
            file: g.file.is_some(),
            folder,
            children,
        });
    }
    out
}

/// The parts of item `rel` (S-FUN-56/57): its file and/or its folder, project-relative, paired
/// exactly as the tree pairs them (C13-18). `rel` is the node path: the file if the item has one,
/// else its folder.
pub fn item_parts(root: &Path, rel: &str) -> Result<Vec<String>, String> {
    let p = item_path(root, rel)?;
    let meta = fs::symlink_metadata(&p).map_err(|e| format!("{rel}: {e}"))?;
    if meta.file_type().is_symlink() {
        return Err(format!("{rel}: is a link; not an item"));
    }
    let (parent_rel, name) = rel.rsplit_once('/').ok_or("not an item path")?;
    let dir = p.parent().ok_or("no parent")?;
    let entries = fs::read_dir(dir).map_err(|e| format!("{parent_rel}: {e}"))?;
    let groups = pair_items(
        parent_rel,
        list_items(entries, parent_rel, &mut Vec::new()),
        &mut Vec::new(),
    );
    let g = groups
        .iter()
        .find(|g| g.file.as_deref() == Some(name) || g.folder.as_deref() == Some(name))
        .ok_or_else(|| format!("{rel}: not an item in the tree"))?;
    Ok(g.file
        .iter()
        .chain(g.folder.iter())
        .map(|n| format!("{parent_rel}/{n}"))
        .collect())
}

/// What a delete of item `rel` takes with it (C13-15): its parts and everything below its folder,
/// hidden files included, counted without following links (up to `MAX_COUNT`).
#[derive(Debug, Serialize, PartialEq)]
pub struct DeletePreview {
    pub parts: Vec<String>,
    pub files: usize,
    pub folders: usize,
    pub capped: bool,
}

const MAX_COUNT: usize = 100_000;

pub fn delete_preview(root: &Path, rel: &str) -> Result<DeletePreview, String> {
    let parts = item_parts(root, rel)?;
    let mut pv = DeletePreview {
        parts: parts.clone(),
        files: 0,
        folders: 0,
        capped: false,
    };
    fn count(d: &Path, pv: &mut DeletePreview) {
        let Ok(rd) = fs::read_dir(d) else { return };
        for e in rd.flatten() {
            if pv.files + pv.folders >= MAX_COUNT {
                pv.capped = true;
                return;
            }
            match e.file_type() {
                Ok(t) if t.is_dir() => {
                    pv.folders += 1;
                    count(&e.path(), pv);
                }
                _ => pv.files += 1,
            }
        }
    }
    for part in &parts {
        let p = item_path(root, part)?;
        if fs::symlink_metadata(&p)
            .map(|m| m.is_dir())
            .unwrap_or(false)
        {
            count(&p, &mut pv);
        }
    }
    Ok(pv)
}

/// Delete item `rel` (S-FUN-57): its file and its folder of sub-items go to the desktop's trash.
/// `expected`: the parts the user was asked about (C13-15); if the item changed since, nothing moves.
/// Returns the project-relative paths moved; on a failure the error names what already moved (C13-16).
pub fn delete_item(root: &Path, rel: &str, expected: &[String]) -> Result<Vec<String>, String> {
    let parts = item_parts(root, rel)?;
    if parts != expected {
        return Err(format!(
            "{rel} changed since the question ({} now); nothing moved",
            parts.join(" + ")
        ));
    }
    let paths = parts
        .iter()
        .map(|p| item_path(root, p))
        .collect::<Result<Vec<_>, _>>()?;
    let mut moved = Vec::new();
    // folder first: if the file then fails, the item is still shown (as its file) and can be retried
    for (part, path) in parts.iter().zip(&paths).rev() {
        if let Err(e) = crate::trash::to_trash(path) {
            return Err(if moved.is_empty() {
                e
            } else {
                format!("{e}; already moved to the trash: {}", moved.join(", "))
            });
        }
        moved.push(part.clone());
    }
    Ok(parts)
}

/// The entries of one folder the tree shows: (name, is folder). Shared by the tree and delete
/// (C13-18), so both pair the same way.
fn list_items(entries: fs::ReadDir, rel: &str, w: &mut Vec<String>) -> Vec<(String, bool)> {
    let mut items = Vec::new();
    for e in entries.flatten() {
        let Ok(name) = e.file_name().into_string() else {
            w.push(format!("{rel}: file name is not UTF-8; ignored"));
            continue;
        };
        if name.starts_with('.') || name == ORDER_FILE || name.ends_with(NAMES_SUFFIX) {
            continue;
        }
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_symlink() {
            w.push(format!("{rel}/{name}: symlink ignored"));
            continue;
        }
        items.push((name, ft.is_dir()));
    }
    items
}

/// One tree item: a file, a folder, or both (S-FUN-56).
struct TreeItem {
    file: Option<String>,
    folder: Option<String>,
}

impl TreeItem {
    fn name(&self) -> &str {
        self.file
            .as_deref()
            .or(self.folder.as_deref())
            .unwrap_or("")
    }
    /// `_order` may name the file or the folder.
    fn matches(&self, o: &str) -> bool {
        self.file.as_deref() == Some(o) || self.folder.as_deref() == Some(o)
    }
}

/// File name without its last extension (`a.b.md` → `a.b`); `None` without one.
pub fn item_stem(name: &str) -> Option<&str> {
    match name.rfind('.') {
        Some(i) if i > 0 => Some(&name[..i]),
        _ => None,
    }
}

/// Pair folder `X` with the one file `X.<ext>` at the same level (S-FUN-56). Several such files →
/// no pairing, warning.
fn pair_items(rel: &str, items: Vec<(String, bool)>, w: &mut Vec<String>) -> Vec<TreeItem> {
    let (dirs, files): (Vec<_>, Vec<_>) = items.into_iter().partition(|(_, d)| *d);
    let files: Vec<String> = files.into_iter().map(|(n, _)| n).collect();
    let mut used = HashSet::new();
    let mut out = Vec::new();
    for (d, _) in dirs {
        let mut matching: Vec<&String> = files
            .iter()
            .filter(|f| item_stem(f) == Some(d.as_str()))
            .collect();
        matching.sort();
        let file = match matching.as_slice() {
            [one] => {
                used.insert((*one).clone());
                Some((*one).clone())
            }
            [] => None,
            many => {
                let list: Vec<&str> = many.iter().map(|s| s.as_str()).collect();
                w.push(format!(
                    "{rel}/{d}: several files named {d}.*, none paired with the folder: {}",
                    list.join(", ")
                ));
                None
            }
        };
        out.push(TreeItem {
            file,
            folder: Some(d),
        });
    }
    for f in files {
        if !used.contains(&f) {
            out.push(TreeItem {
                file: Some(f),
                folder: None,
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ost-ory-prj-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn check_rel_rejects_escapes() {
        for bad in [
            "",
            "../x",
            "a/../../x",
            "/etc/passwd",
            "a\\b",
            "./a",
            "a/./b",
        ] {
            assert!(check_rel(bad).is_err(), "{bad}");
        }
        assert!(check_rel("story/intro/a.md").is_ok());
    }

    #[test]
    fn safe_join_confines_and_rejects_symlink_escape() {
        let root = tmpdir("join");
        fs::create_dir_all(root.join("story")).unwrap();
        assert!(safe_join(&root, "story/new.md").is_ok());
        assert!(safe_join(&root, "story/sub/deeper/new.md").is_ok());
        assert!(safe_join(&root, "../outside").is_err());
        #[cfg(unix)]
        {
            let outside = tmpdir("join-outside");
            std::os::unix::fs::symlink(&outside, root.join("story/link")).unwrap();
            assert!(safe_join(&root, "story/link/x.md").is_err());
            std::os::unix::fs::symlink("/nonexistent-ostory", root.join("dangling")).unwrap();
            assert!(safe_join(&root, "dangling").is_err());
        }
    }

    #[test]
    fn manifest_defaults_and_warnings() {
        let (m, w) = parse_manifest("format = 1\nname = \"X\"\n").unwrap();
        assert_eq!(m.name, "X");
        assert_eq!(
            m.run,
            Run {
                timeout_s: 30,
                network: false
            }
        );
        assert_eq!(m.vcs.autocommit_min, 10);
        assert!(m.tabs.is_none());
        assert!(w.is_empty());

        let (m, w) = parse_manifest(
            "name = 5\nbogus = 1\n[run]\ntimeout_s = 0\nnetwork = \"yes\"\n[vcs]\nautocommit_min = -1\n",
        )
        .unwrap();
        assert_eq!(m.format, 1);
        assert_eq!(m.run.timeout_s, 30);
        assert!(!m.run.network);
        assert_eq!(m.vcs.autocommit_min, 10);
        assert_eq!(w.len(), 6, "{w:?}");

        // C3-09: unknown keys inside sections, non-table section
        let (_, w) = parse_manifest(
            "format = 1\n[run]\nfoo = 1\n[vcs]\nbar = 2\n[tabs]\norder = []\nextra = 1\n",
        )
        .unwrap();
        assert_eq!(
            w,
            [
                "ostory.toml: unknown key ignored: tabs.extra",
                "ostory.toml: unknown key ignored: run.foo",
                "ostory.toml: unknown key ignored: vcs.bar"
            ]
        );
        let (_, w) = parse_manifest("format = 1\nrun = 5\n").unwrap();
        assert_eq!(w, ["ostory.toml: [run] must be a table; ignored"]);
    }

    #[test]
    fn manifest_format_errors() {
        assert!(parse_manifest("format = 2\n")
            .unwrap_err()
            .contains("newer"));
        assert!(parse_manifest("format = 0\n").is_err());
        assert!(parse_manifest("format = \"1\"\n").is_err());
        assert!(parse_manifest("not toml [").is_err());
    }

    #[test]
    fn manifest_tabs_as_json() {
        let (m, _) = parse_manifest(
            "format = 1\n[tabs]\norder = [\"Code\", \"Story\"]\nhidden = [\"Sheet\"]\n",
        )
        .unwrap();
        assert_eq!(
            m.tabs.unwrap(),
            serde_json::json!({"order": ["Code", "Story"], "hidden": ["Sheet"]})
        );
    }

    #[test]
    fn set_tabs_keeps_comments() {
        let src = new_manifest("Demo");
        let order = vec!["Code".to_string(), "Story".to_string()];
        let hidden = vec!["Sheet".to_string()];
        let out = set_tabs(&src, Some((&order, &hidden))).unwrap();
        assert!(out.contains("# Ost-ory project manifest"));
        assert!(out.contains("# auto-commit interval"));
        let (m, w) = parse_manifest(&out).unwrap();
        assert!(w.is_empty(), "{w:?}");
        assert_eq!(m.name, "Demo");
        assert_eq!(
            m.tabs.unwrap(),
            serde_json::json!({"order": ["Code", "Story"], "hidden": ["Sheet"]})
        );
        let back = set_tabs(&out, None).unwrap();
        assert!(parse_manifest(&back).unwrap().0.tabs.is_none());
    }

    #[test]
    fn new_manifest_escapes_name() {
        let (m, _) = parse_manifest(&new_manifest("a \"quoted\" name = x")).unwrap();
        assert_eq!(m.name, "a \"quoted\" name = x");
    }

    #[test]
    fn create_and_open() {
        let root = tmpdir("create").join("p");
        create(&root, "My story").unwrap();
        for (_, d) in KINDS {
            assert!(root.join(d).is_dir());
        }
        assert!(root.join(CACHE_DIR).is_dir());
        assert!(root.join(".gitattributes").is_file());
        let (_, m, w) = open(&root).unwrap();
        assert_eq!(m.name, "My story");
        assert!(w.is_empty(), "{w:?}");
        assert!(create(&root, "again").unwrap_err().contains("not empty"));
        assert!(create(&tmpdir("create2"), " ").is_err());
    }

    #[test]
    fn open_rejects_non_project() {
        assert!(open(&tmpdir("noproj"))
            .unwrap_err()
            .contains("not an Ost-ory project"));
    }

    #[test]
    fn tree_order_and_filters() {
        let root = tmpdir("tree");
        let s = root.join("story");
        fs::create_dir_all(s.join("b-chapter")).unwrap();
        fs::create_dir_all(s.join("a-chapter")).unwrap();
        fs::create_dir_all(s.join(".hidden")).unwrap();
        fs::write(s.join("b-chapter/two.md"), "").unwrap();
        fs::write(s.join("b-chapter/one.md"), "").unwrap();
        fs::write(s.join("Zeta.md"), "").unwrap();
        fs::write(s.join("x.names.toml"), "").unwrap();
        fs::write(
            s.join(ORDER_FILE),
            "# comment\nb-chapter\nghost\nb-chapter\n",
        )
        .unwrap();
        fs::write(s.join("b-chapter").join(ORDER_FILE), "two.md\none.md\n").unwrap();
        let (nodes, w) = tree(&root, "Story").unwrap();
        let names: Vec<_> = nodes.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, ["b-chapter", "a-chapter", "Zeta.md"]);
        assert_eq!(nodes[0].path, "story/b-chapter");
        let kids: Vec<_> = nodes[0].children.iter().map(|n| n.path.as_str()).collect();
        assert_eq!(kids, ["story/b-chapter/two.md", "story/b-chapter/one.md"]);
        assert_eq!(w.len(), 2, "{w:?}"); // ghost unknown + duplicate
        assert!(tree(&root, "Text").unwrap().0.is_empty());
        assert!(tree(&root, "Bogus").is_err());
    }

    #[test]
    fn tree_pairs_file_and_folder() {
        // S-FUN-56: "Ch1.md" + "Ch1/" = one item; folder-only and file-only items; ambiguous stem
        let root = tmpdir("tree-pair");
        let s = root.join("story");
        fs::create_dir_all(s.join("Ch1")).unwrap();
        fs::create_dir_all(s.join("Part 2")).unwrap();
        fs::create_dir_all(s.join("fig")).unwrap();
        fs::write(s.join("Ch1.md"), "").unwrap();
        fs::write(s.join("Ch1/p1.md"), "").unwrap();
        fs::write(s.join("Part 2/x.md"), "").unwrap();
        fs::write(s.join("fig.svg"), "").unwrap();
        fs::write(s.join("fig.mmd"), "").unwrap();
        fs::write(s.join("solo.md"), "").unwrap();
        fs::write(s.join("ch1.txt"), "").unwrap(); // case differs: not paired
        fs::write(s.join(ORDER_FILE), "solo.md\nCh1\n").unwrap(); // order by file or folder name
        let (nodes, w) = tree(&root, "Story").unwrap();
        let view: Vec<_> = nodes
            .iter()
            .map(|n| {
                (
                    n.name.as_str(),
                    n.path.as_str(),
                    n.dir,
                    n.file,
                    n.folder.as_deref(),
                )
            })
            .collect();
        assert_eq!(
            view,
            [
                ("solo.md", "story/solo.md", false, true, None),
                ("Ch1.md", "story/Ch1.md", true, true, Some("story/Ch1")),
                ("ch1.txt", "story/ch1.txt", false, true, None),
                ("fig", "story/fig", true, false, Some("story/fig")),
                ("fig.mmd", "story/fig.mmd", false, true, None),
                ("fig.svg", "story/fig.svg", false, true, None),
                ("Part 2", "story/Part 2", true, false, Some("story/Part 2")),
            ]
        );
        assert_eq!(nodes[1].children[0].path, "story/Ch1/p1.md");
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(w[0].contains("fig.mmd, fig.svg"), "{w:?}");
        assert_eq!(item_stem("a.b.md"), Some("a.b"));
        assert_eq!(item_stem("Makefile"), None);
        assert_eq!(item_stem(".x"), None);
    }

    #[test]
    fn item_parts_follow_the_tree_pairing() {
        let root = tmpdir("parts");
        let s = root.join("story");
        fs::create_dir_all(s.join("Ch1/sub")).unwrap();
        fs::create_dir_all(s.join("fig")).unwrap();
        fs::create_dir_all(s.join("only")).unwrap();
        fs::write(s.join("Ch1.md"), "").unwrap();
        fs::write(s.join("fig.svg"), "").unwrap();
        fs::write(s.join("fig.mmd"), "").unwrap();
        fs::write(s.join("leaf.md"), "").unwrap();
        assert_eq!(
            item_parts(&root, "story/Ch1.md").unwrap(),
            ["story/Ch1.md", "story/Ch1"]
        );
        assert_eq!(
            item_parts(&root, "story/fig.svg").unwrap(),
            ["story/fig.svg"]
        ); // ambiguous: folder kept
        assert_eq!(item_parts(&root, "story/only").unwrap(), ["story/only"]);
        assert_eq!(
            item_parts(&root, "story/leaf.md").unwrap(),
            ["story/leaf.md"]
        );
        for bad in [
            "story",
            "story/../ostory.toml",
            "story/.hidden",
            "ostory.toml",
            "story/missing.md",
        ] {
            assert!(item_parts(&root, bad).is_err(), "{bad}");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(s.join("leaf.md"), s.join("ln.md")).unwrap();
            assert!(item_parts(&root, "story/ln.md")
                .unwrap_err()
                .contains("link"));
            // C13-17: a link in a parent segment, or as the tab folder
            std::os::unix::fs::symlink("..", s.join("up")).unwrap();
            for p in ["story/up/ostory.toml", "story/up/story/leaf.md"] {
                assert!(item_parts(&root, p).unwrap_err().contains("link"), "{p}");
                assert!(read_text(&root, p).unwrap_err().contains("link"), "{p}");
                assert!(
                    write_text(&root, p, "x", None)
                        .unwrap_err()
                        .contains("link"),
                    "{p}"
                );
            }
            fs::create_dir_all(root.join("real")).unwrap();
            std::os::unix::fs::symlink(root.join("real"), root.join("text")).unwrap();
            let (nodes, w) = tree(&root, "Text").unwrap();
            assert!(
                nodes.is_empty() && w.iter().any(|x| x.contains("link")),
                "{w:?}"
            );
            assert!(write_text(&root, "text/a.md", "x", None)
                .unwrap_err()
                .contains("link"));
        }
    }

    /// C13-18: delete pairs exactly as the tree does (non-regular files count; `.names.toml` hidden).
    #[cfg(unix)]
    #[test]
    fn item_parts_match_tree_with_special_and_hidden_files() {
        let root = tmpdir("parts2");
        let s = root.join("story");
        fs::create_dir_all(s.join("X")).unwrap();
        fs::create_dir_all(s.join("Foo.names")).unwrap();
        fs::write(s.join("X.md"), "").unwrap();
        let fifo = std::ffi::CString::new(s.join("X.sock").to_str().unwrap()).unwrap();
        assert_eq!(unsafe { libc::mkfifo(fifo.as_ptr(), 0o600) }, 0);
        fs::write(s.join("Foo.names.md"), "").unwrap();
        fs::write(s.join("Foo.names.toml"), "").unwrap();
        let (nodes, _) = tree(&root, "Story").unwrap();
        for n in &nodes {
            let mut got = item_parts(&root, &n.path).unwrap();
            got.sort();
            let mut want: Vec<String> = n.folder.iter().cloned().collect();
            if n.file {
                want.push(n.path.clone());
            }
            want.sort();
            want.dedup();
            assert_eq!(got, want, "{}", n.path);
        }
        assert_eq!(item_parts(&root, "story/X.md").unwrap(), ["story/X.md"]); // X.sock: ambiguous
        assert_eq!(
            item_parts(&root, "story/Foo.names.md").unwrap(),
            ["story/Foo.names.md", "story/Foo.names"]
        );
    }

    #[test]
    fn delete_preview_counts_everything_and_delete_checks_parts() {
        let root = tmpdir("preview");
        let s = root.join("story");
        fs::create_dir_all(s.join("Book/.git/objects")).unwrap();
        fs::write(s.join("Book.md"), "").unwrap();
        fs::write(s.join("Book/_order"), "").unwrap();
        fs::write(s.join("Book/.git/HEAD"), "").unwrap();
        fs::write(s.join("Leaf.md"), "").unwrap();
        let pv = delete_preview(&root, "story/Book.md").unwrap();
        assert_eq!(
            pv,
            DeletePreview {
                parts: vec!["story/Book.md".into(), "story/Book".into()],
                files: 2,
                folders: 2,
                capped: false
            }
        );
        let pv = delete_preview(&root, "story/Leaf.md").unwrap();
        assert_eq!((pv.files, pv.folders), (0, 0));
        // a folder appears after the question: nothing moves (checked before any trash call)
        fs::create_dir(s.join("Leaf")).unwrap();
        let e = delete_item(&root, "story/Leaf.md", &pv.parts).unwrap_err();
        assert!(
            e.contains("changed since") && e.contains("nothing moved"),
            "{e}"
        );
        assert!(s.join("Leaf.md").exists() && s.join("Leaf").exists());
    }

    #[test]
    fn tree_limits() {
        // C3-10: depth = folder levels below the tab folder; node limit truncates with a warning.
        let root = tmpdir("tree-lim");
        let deep = root.join("text/l1/l2/l3");
        fs::create_dir_all(&deep).unwrap();
        fs::write(deep.join("x.md"), "").unwrap();
        let base = root.join("text");
        let lim = Limits {
            depth: 3,
            nodes: 100,
        };
        let (mut n, mut w) = (0, Vec::new());
        let nodes = walk(&base, "text", 0, &lim, &mut n, &mut w);
        let l3 = &nodes[0].children[0].children[0];
        assert_eq!(l3.path, "text/l1/l2/l3");
        assert!(l3.children.is_empty());
        assert_eq!(w, ["text/l1/l2/l3: deeper than 3 levels; not shown"]);

        for i in 0..5 {
            fs::write(base.join(format!("f{i}.md")), "").unwrap();
        }
        let lim = Limits { depth: 3, nodes: 4 };
        let (mut n, mut w) = (0, Vec::new());
        let nodes = walk(&base, "text", 0, &lim, &mut n, &mut w);
        assert_eq!(n, 4);
        assert_eq!(nodes.len(), 4);
        assert!(
            w.contains(&"more than 4 items; tree truncated".to_string()),
            "{w:?}"
        );
    }

    #[test]
    fn atomic_write_temp_name() {
        // C3-18: a user file "a.tmp-ostory" is not touched; no temp left behind.
        let root = tmpdir("atomic");
        fs::write(root.join("a.tmp-ostory"), "mine").unwrap();
        atomic_write(&root.join("a.md"), "x\r\n").unwrap();
        assert_eq!(fs::read_to_string(root.join("a.md")).unwrap(), "x\n");
        assert_eq!(
            fs::read_to_string(root.join("a.tmp-ostory")).unwrap(),
            "mine"
        );
        let left: Vec<_> = fs::read_dir(&root)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().into_string().unwrap())
            .collect();
        assert_eq!(left.len(), 2, "{left:?}");
    }

    #[test]
    fn bytes_read_rules() {
        let root = tmpdir("bytes");
        create(&root.join("p"), "T").unwrap();
        let r = root.join("p");
        fs::write(r.join("picture/a.png"), [0x89_u8, b'P', b'N', b'G', 0]).unwrap();
        assert_eq!(
            read_bytes(&r, "picture/a.png").unwrap(),
            [0x89, b'P', b'N', b'G', 0]
        );
        assert_eq!(
            read_bytes(&r, "picture/x.png").unwrap_err(),
            "picture/x.png: not found"
        );
        for bad in ["picture", "picture/.h.png", "../a.png", "ostory.toml"] {
            assert!(read_bytes(&r, bad).is_err(), "{bad}");
        }
        // C5-17: size limit (sparse file, no 20 MiB written).
        let big = fs::File::create(r.join("picture/big.png")).unwrap();
        big.set_len(MAX_BYTES).unwrap();
        assert_eq!(
            read_bytes(&r, "picture/big.png").unwrap().len() as u64,
            MAX_BYTES
        );
        big.set_len(MAX_BYTES + 1).unwrap();
        assert!(read_bytes(&r, "picture/big.png")
            .unwrap_err()
            .contains("larger than"));
    }

    #[test]
    fn read_missing_says_not_found() {
        // C3-04: fixed text the editor uses to recreate a file deleted outside.
        let root = tmpdir("missing");
        create(&root.join("p"), "T").unwrap();
        assert_eq!(
            read_text(&root.join("p"), "text/gone.md").unwrap_err(),
            "text/gone.md: not found"
        );
    }

    #[cfg(unix)]
    #[test]
    fn tree_skips_symlinks() {
        let root = tmpdir("tree-link");
        fs::create_dir_all(root.join("code")).unwrap();
        std::os::unix::fs::symlink("/etc", root.join("code/etc")).unwrap();
        let (nodes, w) = tree(&root, "Code").unwrap();
        assert!(nodes.is_empty());
        assert_eq!(w.len(), 1);
    }

    #[test]
    fn text_read_write_conflict() {
        let root = tmpdir("text");
        create(&root.join("p"), "T").unwrap();
        let r = root.join("p");
        // create
        let rev = write_text(&r, "text/notes/a.md", "x\r\ny\n", None).unwrap();
        let it = read_text(&r, "text/notes/a.md").unwrap();
        assert_eq!(it.content, "x\ny\n");
        assert_eq!(it.rev, rev);
        assert!(write_text(&r, "text/notes/a.md", "again", None)
            .unwrap_err()
            .contains("exists"));
        // save with matching rev
        let rev2 = write_text(&r, "text/notes/a.md", "v2\n", Some(&rev)).unwrap();
        // outside change -> conflict, file untouched
        fs::write(r.join("text/notes/a.md"), "outside\n").unwrap();
        assert!(write_text(&r, "text/notes/a.md", "v3\n", Some(&rev2))
            .unwrap_err()
            .contains("changed outside"));
        assert_eq!(
            fs::read_to_string(r.join("text/notes/a.md")).unwrap(),
            "outside\n"
        );
    }

    #[test]
    fn text_rejects_bad_targets() {
        let root = tmpdir("text-bad");
        create(&root.join("p"), "T").unwrap();
        let r = root.join("p");
        for bad in [
            "ostory.toml",
            "text",
            "other/a.md",
            "text/_order",
            "text/.hidden",
            "text/.hidden/a.md",
            "text/_order/a.md",
            "text/x.names.toml",
            "../x.md",
        ] {
            assert!(write_text(&r, bad, "x", None).is_err(), "{bad}");
        }
        fs::write(r.join("picture/img.png"), [0xff_u8, 0xfe, 0x00, 0x80]).unwrap();
        assert!(read_text(&r, "picture/img.png")
            .unwrap_err()
            .contains("not UTF-8"));
        assert!(read_text(&r, "text").is_err());
    }
}
