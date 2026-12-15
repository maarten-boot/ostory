//! Built-in version control (S-FUN-17, S-FUN-22, S-FUN-23): git through libgit2 (git2 0.21,
//! `vendored-libgit2`, F-24), local only (remotes = S-FUN-18, later).
//!
//! The repository is the project folder itself (`.git/` in the project root). The webview never sees
//! git objects: only item paths, ids, dates, messages and diff text.
//!
//! Untrusted repository config (C13-09): libgit2 runs no hooks, no fsmonitor and no external
//! filter/diff programs (checked in Plan step 3); its owner check (`safe.directory`) stays on. On top
//! of that the repository is refused when `.git` is not a plain folder (gitdir link, worktree,
//! submodule) or its work folder is not the project folder (`core.worktree`), and `$GIT_DIR` & co.
//! are never read. Files from history are written only inside the project, never as links.
//! History is never rewritten: no reset, no force, no rebase, no deletion of commits.

use crate::project;
use git2::{
    Commit, ErrorCode, IndexAddOption, ObjectType, Oid, Repository, RepositoryInitOptions,
    RepositoryOpenFlags, Signature, Sort, StatusOptions, Tree, TreeWalkMode, TreeWalkResult,
};
use serde::Serialize;
use std::{
    collections::{BTreeMap, BTreeSet},
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
};

/// Author when the user's global git config has no `user.name` + `user.email` (user 2026-12-15).
pub const FALLBACK_NAME: &str = "Ost-ory";
pub const FALLBACK_EMAIL: &str = "ostory@localhost";
/// `.gitignore` lines written on Enable: the app's own temp files and the output cache (S-FUN-21,
/// can be made again; user 2026-12-15).
pub const IGNORE: [&str; 4] = [
    ".*.tmp-ostory",
    ".ostory-export-*",
    ".ostory-import-*",
    "/.ostory/cache/",
];
pub const START_MSG: &str = "Ost-ory: start version control";
pub const AUTO_MSG: &str = "Ost-ory: autocommit";
pub const SNAPSHOT_MSG: &str = "Ost-ory: snapshot";
pub const BEFORE_RESTORE_MSG: &str = "Ost-ory: before restore";
/// Longest history list of one item, and most commits looked at for it.
pub const MAX_HISTORY: usize = 500;
const MAX_WALK: usize = 100_000;
/// Largest file version shown as a diff.
pub const MAX_DIFF: u64 = 10 * 1024 * 1024;
const MAX_MESSAGE: usize = 10_000;
const MODE_LINK: i32 = 0o120000;
const MODE_GITLINK: i32 = 0o160000;

/// One git operation at a time (autocommit timer, snapshot, restore, close).
static LOCK: Mutex<()> = Mutex::new(());

fn lock() -> MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn ge(e: git2::Error) -> String {
    format!("git: {}", e.message())
}

/// State of version control for the project (project bar, S-FUN-17).
#[derive(Serialize, Debug, PartialEq)]
pub struct Status {
    /// `off` (no `.git`), `on`, `nested` (inside another repository: off), `error` (repository refused)
    pub state: &'static str,
    /// Message for `nested` / `error`, or a warning for `on` (no commits possible now).
    pub detail: Option<String>,
    pub branch: Option<String>,
    /// Short id of the newest commit.
    pub head: Option<String>,
    /// Something changed since the last commit.
    pub changes: bool,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct CommitInfo {
    pub id: String,
    pub short: String,
    pub message: String,
}

/// One version in an item's history.
#[derive(Serialize, Debug, PartialEq)]
pub struct Entry {
    pub id: String,
    pub short: String,
    /// Seconds since 1970 (commit time).
    pub time: i64,
    /// First line of the message.
    pub message: String,
    pub author: String,
}

/// A file version against the current file.
#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Diff {
    pub old_exists: bool,
    pub new_exists: bool,
    pub old_size: u64,
    pub new_size: u64,
    pub binary: bool,
    pub too_large: bool,
    /// Unified line diff (empty: same text, or binary / too large).
    pub text: String,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct RestoreReport {
    /// Files written from the version (project-relative).
    pub written: Vec<String>,
    /// Files and folders added since that version, moved to the trash (S-FUN-57).
    pub trashed: Vec<String>,
    /// Entries of the version not restored (links, submodules, names not allowed), with reason.
    pub skipped: Vec<String>,
    /// Commit of pending changes made before restoring (nothing is lost).
    pub before: Option<CommitInfo>,
    pub commit: Option<CommitInfo>,
    /// `ostory.toml` changed: the frontend reopens the project.
    pub manifest_changed: bool,
}

// ---------- repository ----------

/// Nearest ancestor folder of `root` (not `root` itself) holding a `.git`.
fn nested_in(root: &Path) -> Option<PathBuf> {
    root.ancestors()
        .skip(1)
        .find(|a| fs::symlink_metadata(a.join(".git")).is_ok())
        .map(Path::to_path_buf)
}

fn nested_msg(p: &Path) -> String {
    format!(
        "version control off: project lies inside another git repository {}",
        p.display()
    )
}

fn has_dotgit(root: &Path) -> bool {
    fs::symlink_metadata(root.join(".git")).is_ok()
}

/// Open the project's own repository; refuse anything that would make git work outside it.
fn open_repo(root: &Path) -> Result<Repository, String> {
    let root = root
        .canonicalize()
        .map_err(|e| format!("project root: {e}"))?;
    match fs::symlink_metadata(root.join(".git")) {
        Err(_) => return Err("version control is not enabled for this project".into()),
        Ok(m) if !m.is_dir() => {
            return Err(
                "version control off: .git is not a folder (link, worktree or submodule)".into(),
            )
        }
        Ok(_) => {}
    }
    let repo = Repository::open_ext(&root, RepositoryOpenFlags::NO_SEARCH, &[] as &[&OsStr])
        .map_err(|e| match e.code() {
            ErrorCode::Owner => format!(
                "version control off: the repository is not owned by you (git safe.directory): {}",
                e.message()
            ),
            _ => format!("version control off: {}", e.message()),
        })?;
    let wd = repo
        .workdir()
        .ok_or("version control off: repository is bare")?
        .canonicalize()
        .map_err(|e| format!("repository work folder: {e}"))?;
    if wd != root {
        return Err(format!(
            "version control off: repository work folder is {}, not the project folder (core.worktree)",
            wd.display()
        ));
    }
    Ok(repo)
}

/// Commits only on a branch, with no merge/rebase in progress and no conflicts (S-FUN-17).
fn branch_ok(repo: &Repository) -> Result<(), String> {
    if repo.head_detached().map_err(ge)? {
        return Err("no commit: HEAD is detached (not on a branch)".into());
    }
    if repo.state() != git2::RepositoryState::Clean {
        return Err(format!(
            "no commit: a git operation is in progress ({:?})",
            repo.state()
        ));
    }
    if repo.index().map_err(ge)?.has_conflicts() {
        return Err("no commit: the index has conflicts".into());
    }
    Ok(())
}

fn head_commit(repo: &Repository) -> Result<Option<Commit<'_>>, String> {
    match repo.head() {
        Ok(h) => h.peel_to_commit().map(Some).map_err(ge),
        Err(e) if matches!(e.code(), ErrorCode::UnbornBranch | ErrorCode::NotFound) => Ok(None),
        Err(e) => Err(ge(e)),
    }
}

fn short(id: Oid) -> String {
    id.to_string()[..7].to_string()
}

fn has_changes(repo: &Repository) -> Result<bool, String> {
    let mut o = StatusOptions::new();
    o.include_untracked(true)
        .recurse_untracked_dirs(true)
        .exclude_submodules(true);
    Ok(!repo.statuses(Some(&mut o)).map_err(ge)?.is_empty())
}

pub fn status(root: &Path) -> Status {
    let mut s = Status {
        state: "off",
        detail: None,
        branch: None,
        head: None,
        changes: false,
    };
    let Ok(root) = root.canonicalize() else {
        s.state = "error";
        s.detail = Some("project root not found".into());
        return s;
    };
    if !has_dotgit(&root) {
        if let Some(p) = nested_in(&root) {
            s.state = "nested";
            s.detail = Some(nested_msg(&p));
        }
        return s;
    }
    let repo = match open_repo(&root) {
        Ok(r) => r,
        Err(e) => {
            s.state = "error";
            s.detail = Some(e);
            return s;
        }
    };
    s.state = "on";
    if let Ok(h) = repo.head() {
        s.branch = h.shorthand().ok().map(str::to_string);
    }
    match head_commit(&repo) {
        Ok(c) => s.head = c.map(|c| short(c.id())),
        Err(e) => s.detail = Some(e),
    }
    s.changes = has_changes(&repo).unwrap_or(false);
    if let Err(e) = branch_ok(&repo) {
        s.detail = Some(e);
    }
    s
}

// ---------- commits ----------

/// Author/committer: `user.name` + `user.email` from the user's global git config (not the
/// repository's), else `Ost-ory <ostory@localhost>`.
fn signature() -> Signature<'static> {
    let cfg = git2::Config::open_default().ok();
    let get = |k: &str| {
        cfg.as_ref()
            .and_then(|c| c.get_string(k).ok())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };
    signature_from(get("user.name"), get("user.email"))
}

fn signature_from(name: Option<String>, email: Option<String>) -> Signature<'static> {
    match (name, email) {
        (Some(n), Some(e)) => Signature::now(&n, &e).ok(),
        _ => None,
    }
    .unwrap_or_else(|| {
        Signature::now(FALLBACK_NAME, FALLBACK_EMAIL).expect("fallback signature is valid")
    })
}

/// Message of a manual snapshot (S-FUN-22) or the autocommit text.
fn clean_message(m: Option<&str>) -> Result<String, String> {
    let Some(m) = m else {
        return Ok(AUTO_MSG.into());
    };
    let m = m.replace("\r\n", "\n");
    let m = m.trim();
    if m.contains('\0') {
        return Err("message contains a NUL character".into());
    }
    if m.chars().count() > MAX_MESSAGE {
        return Err(format!("message longer than {MAX_MESSAGE} characters"));
    }
    Ok(if m.is_empty() {
        SNAPSHOT_MSG.into()
    } else {
        m.to_string()
    })
}

/// Commit everything under the project root (new, changed, deleted; `.gitignore` respected; links
/// stored as links, never followed). `None` when nothing changed.
fn commit_all(repo: &Repository, message: &str) -> Result<Option<CommitInfo>, String> {
    branch_ok(repo)?;
    let mut index = repo.index().map_err(ge)?;
    index
        .add_all(["*"], IndexAddOption::DEFAULT, None)
        .map_err(ge)?;
    index.update_all(["*"], None).map_err(ge)?;
    index.write().map_err(ge)?;
    let tree_id = index.write_tree().map_err(ge)?;
    let parent = head_commit(repo)?;
    if parent.as_ref().map(|p| p.tree_id()) == Some(tree_id) {
        return Ok(None);
    }
    let tree = repo.find_tree(tree_id).map_err(ge)?;
    let sig = signature();
    let parents: Vec<&Commit> = parent.iter().collect();
    let id = repo
        .commit(Some("HEAD"), &sig, &sig, message, &tree, &parents)
        .map_err(ge)?;
    Ok(Some(CommitInfo {
        id: id.to_string(),
        short: short(id),
        message: message.to_string(),
    }))
}

/// Add the app's temp-file patterns to `.gitignore` (kept as is otherwise; a link is not touched).
fn ensure_gitignore(root: &Path) -> Result<(), String> {
    let path = root.join(".gitignore");
    let old = match fs::symlink_metadata(&path) {
        Ok(m) if !m.is_file() => return Ok(()),
        Ok(_) => fs::read_to_string(&path).map_err(|e| format!(".gitignore: {e}"))?,
        Err(_) => String::new(),
    };
    let have: BTreeSet<&str> = old.lines().map(str::trim).collect();
    let missing: Vec<&str> = IGNORE
        .iter()
        .copied()
        .filter(|l| !have.contains(l))
        .collect();
    if missing.is_empty() {
        return Ok(());
    }
    let mut text = old.clone();
    if !text.is_empty() && !text.ends_with('\n') {
        text.push('\n');
    }
    if text.is_empty() {
        text.push_str("# Ost-ory temp files (S-FUN-17)\n");
    }
    for l in missing {
        text.push_str(l);
        text.push('\n');
    }
    project::atomic_write(&path, &text)
}

/// Enable button (S-FUN-17): `git init` (branch `main`), `.gitignore`, first commit. An existing
/// repository in the project root is used as is.
pub fn enable(root: &Path) -> Result<Status, String> {
    let _g = lock();
    let root = root
        .canonicalize()
        .map_err(|e| format!("project root: {e}"))?;
    if has_dotgit(&root) {
        open_repo(&root)?;
    } else {
        if let Some(p) = nested_in(&root) {
            return Err(nested_msg(&p));
        }
        let mut o = RepositoryInitOptions::new();
        o.initial_head("main").no_reinit(true).mkdir(false);
        Repository::init_opts(&root, &o).map_err(ge)?;
        ensure_gitignore(&root)?;
        let repo = open_repo(&root)?;
        commit_all(&repo, START_MSG)?;
    }
    Ok(status(&root))
}

/// Autocommit (`message = None`) or manual snapshot. `None` when nothing changed.
pub fn commit(root: &Path, message: Option<&str>) -> Result<Option<CommitInfo>, String> {
    let msg = clean_message(message)?;
    let _g = lock();
    commit_all(&open_repo(root)?, &msg)
}

/// On Close project / app quit: commit if version control is on and autocommit is not 0.
pub fn close_commit(root: &Path) -> Result<Option<CommitInfo>, String> {
    if !has_dotgit(root) {
        return Ok(None);
    }
    let (_, m, _) = project::open(root)?;
    if m.vcs.autocommit_min == 0 {
        return Ok(None);
    }
    commit(root, None)
}

// ---------- history / diff ----------

/// Paths that make up item `rel` (S-FUN-56): its file and folder as the tree pairs them now; its
/// stem folder too when nothing is there now (a folder of sub-items it had before).
fn item_scopes(root: &Path, rel: &str) -> Result<Vec<String>, String> {
    let full = project::item_path(root, rel)?;
    let mut v = if fs::symlink_metadata(&full).is_ok() {
        project::item_parts(root, rel)?
    } else {
        vec![rel.to_string()]
    };
    if let Some((parent, name)) = rel.rsplit_once('/') {
        if let Some(stem) = project::item_stem(name) {
            let f = format!("{parent}/{stem}");
            if !v.contains(&f) && fs::symlink_metadata(root.join(&f)).is_err() {
                v.push(f);
            }
        }
    }
    Ok(v)
}

fn entry_id(tree: &Tree, p: &str) -> Option<Oid> {
    tree.get_path(Path::new(p)).ok().map(|e| e.id())
}

/// Versions that changed item `rel` (its file or anything in its folder), newest first.
pub fn history(root: &Path, rel: &str) -> Result<Vec<Entry>, String> {
    let scopes = item_scopes(root, rel)?;
    let repo = open_repo(root)?;
    let Some(head) = head_commit(&repo)? else {
        return Ok(vec![]);
    };
    let mut walk = repo.revwalk().map_err(ge)?;
    walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)
        .map_err(ge)?;
    walk.push(head.id()).map_err(ge)?;
    let mut out = Vec::new();
    for oid in walk.take(MAX_WALK) {
        let c = repo.find_commit(oid.map_err(ge)?).map_err(ge)?;
        let tree = c.tree().map_err(ge)?;
        let ptree = match c.parent(0) {
            Ok(p) => Some(p.tree().map_err(ge)?),
            Err(_) => None,
        };
        let touched = scopes
            .iter()
            .any(|s| entry_id(&tree, s) != ptree.as_ref().and_then(|t| entry_id(t, s)));
        if touched {
            out.push(Entry {
                id: c.id().to_string(),
                short: short(c.id()),
                time: c.time().seconds(),
                message: String::from_utf8_lossy(c.summary_bytes().unwrap_or_default())
                    .into_owned(),
                author: String::from_utf8_lossy(c.author().name_bytes()).into_owned(),
            });
            if out.len() >= MAX_HISTORY {
                break;
            }
        }
    }
    Ok(out)
}

/// Full commit id from the frontend (40 hex digits).
fn parse_id(id: &str) -> Result<Oid, String> {
    if id.len() != 40 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!("not a version id: {id:?}"));
    }
    Oid::from_str(id).map_err(ge)
}

/// A commit that HEAD contains (no ids from elsewhere in the object store).
fn find_version<'r>(repo: &'r Repository, id: &str) -> Result<Commit<'r>, String> {
    let oid = parse_id(id)?;
    let head = head_commit(repo)?.ok_or("no versions yet")?;
    if head.id() != oid && !repo.graph_descendant_of(head.id(), oid).map_err(ge)? {
        return Err(format!(
            "version {} is not in this project's history",
            short(oid)
        ));
    }
    repo.find_commit(oid).map_err(ge)
}

fn is_binary(b: &[u8]) -> bool {
    b[..b.len().min(8000)].contains(&0)
}

/// Line diff of file item `rel` at version `id` against the current file.
pub fn diff(root: &Path, rel: &str, id: &str) -> Result<Diff, String> {
    let full = project::item_path(root, rel)?;
    let repo = open_repo(root)?;
    let tree = find_version(&repo, id)?.tree().map_err(ge)?;
    let mut d = Diff::default();
    let old_blob = match tree.get_path(Path::new(rel)) {
        Ok(e) if e.kind() == Some(ObjectType::Blob) => Some(repo.find_blob(e.id()).map_err(ge)?),
        Ok(_) => return Err(format!("{rel} is not a file in that version")),
        Err(_) => None,
    };
    let old: &[u8] = old_blob.as_ref().map(|b| b.content()).unwrap_or_default();
    d.old_exists = old_blob.is_some();
    d.old_size = old.len() as u64;
    let new = match fs::symlink_metadata(&full) {
        Ok(m) if m.is_file() => {
            d.new_exists = true;
            d.new_size = m.len();
            if m.len() > MAX_DIFF {
                Vec::new()
            } else {
                fs::read(&full).map_err(|e| format!("{rel}: {e}"))?
            }
        }
        Ok(_) => return Err(format!("{rel} is not a file")),
        Err(_) => Vec::new(),
    };
    if d.old_size > MAX_DIFF || d.new_size > MAX_DIFF {
        d.too_large = true;
        return Ok(d);
    }
    if is_binary(old) || is_binary(&new) {
        d.binary = true;
        return Ok(d);
    }
    let mut o = git2::DiffOptions::new();
    o.context_lines(3);
    let p = Path::new(rel);
    let mut patch =
        git2::Patch::from_buffers(old, Some(p), &new, Some(p), Some(&mut o)).map_err(ge)?;
    let buf = patch.to_buf().map_err(ge)?;
    d.text = String::from_utf8_lossy(&buf).into_owned();
    Ok(d)
}

// ---------- restore ----------

fn is_dotgit(seg: &str) -> bool {
    seg.eq_ignore_ascii_case(".git")
}

/// Files of the version under `scope` (`""` = whole project): path → blob id. Links, submodules,
/// `.git` and names the app does not allow are skipped (named in `skipped`).
fn version_files(
    repo: &Repository,
    tree: &Tree,
    scope: &str,
    out: &mut BTreeMap<String, Oid>,
    skipped: &mut Vec<String>,
) -> Result<(), String> {
    let mut add = |path: String, mode: i32, id: Oid| {
        if mode == MODE_LINK {
            skipped.push(format!("{path}: link, not restored"));
        } else if mode == MODE_GITLINK {
            skipped.push(format!("{path}: submodule, not restored"));
        } else if path.split('/').any(is_dotgit) || project::check_rel(&path).is_err() {
            skipped.push(format!("{path}: name not allowed, not restored"));
        } else {
            out.insert(path, id);
        }
    };
    let (sub, prefix) = if scope.is_empty() {
        (tree.clone(), String::new())
    } else {
        match tree.get_path(Path::new(scope)) {
            Err(_) => return Ok(()),
            Ok(e) if e.kind() == Some(ObjectType::Tree) => {
                (repo.find_tree(e.id()).map_err(ge)?, format!("{scope}/"))
            }
            Ok(e) => {
                add(scope.to_string(), e.filemode(), e.id());
                return Ok(());
            }
        }
    };
    let mut found = Vec::new();
    let mut bad = Vec::new();
    sub.walk(TreeWalkMode::PreOrder, |dir, e| {
        let Ok(name) = e.name() else {
            bad.push(format!("{prefix}{dir}<name not UTF-8>: not restored"));
            return TreeWalkResult::Skip;
        };
        if is_dotgit(name) {
            return TreeWalkResult::Skip;
        }
        if e.kind() != Some(ObjectType::Tree) {
            found.push((format!("{prefix}{dir}{name}"), e.filemode(), e.id()));
        }
        TreeWalkResult::Ok
    })
    .map_err(ge)?;
    for (p, m, id) in found {
        add(p, m, id);
    }
    skipped.extend(bad);
    Ok(())
}

/// Current files under `scope` (no links followed, `.git` and ignored files left out).
fn work_files(repo: &Repository, root: &Path, scope: &str, out: &mut Vec<String>) {
    fn walk(repo: &Repository, dir: &Path, rel: &str, out: &mut Vec<String>) {
        let Ok(rd) = fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let Ok(name) = e.file_name().into_string() else {
                continue;
            };
            if is_dotgit(&name) {
                continue;
            }
            let r = if rel.is_empty() {
                name
            } else {
                format!("{rel}/{name}")
            };
            match e.file_type() {
                Ok(t) if t.is_dir() => walk(repo, &e.path(), &r, out),
                Ok(t) if t.is_file() && !repo.is_path_ignored(&r).unwrap_or(false) => out.push(r),
                _ => {} // links, special files: left alone
            }
        }
    }
    let start = if scope.is_empty() {
        root.to_path_buf()
    } else {
        root.join(scope)
    };
    match fs::symlink_metadata(&start) {
        Ok(m) if m.is_dir() => walk(repo, &start, scope, out),
        Ok(m)
            if m.is_file()
                && !scope.is_empty()
                && !repo.is_path_ignored(scope).unwrap_or(false) =>
        {
            out.push(scope.to_string())
        }
        _ => {}
    }
}

/// Where to write `rel`: inside the project, through no link; an existing file in the way of a
/// folder is an error (it was not trashed: ignored).
fn write_path(root: &Path, rel: &str) -> Result<PathBuf, String> {
    project::check_rel(rel)?;
    let mut p = root.to_path_buf();
    let segs: Vec<&str> = rel.split('/').collect();
    for (i, seg) in segs.iter().enumerate() {
        p.push(seg);
        match fs::symlink_metadata(&p) {
            Ok(m) if m.file_type().is_symlink() => {
                return Err(format!("{rel}: path goes through a link; not restored"))
            }
            Ok(m) if i + 1 < segs.len() && !m.is_dir() => {
                return Err(format!(
                    "{rel}: {} is a file; not restored",
                    segs[..=i].join("/")
                ))
            }
            Ok(_) => {}
            Err(_) => break,
        }
    }
    Ok(root.join(rel))
}

/// Restore item `rel` (or the whole project with `None`) to version `id` (S-FUN-23): pending changes
/// committed first ("before restore"), the version's files written, files added since moved to the
/// trash through `trash` (S-FUN-57), then a commit "Restore <item> to <short id>".
pub fn restore(
    root: &Path,
    rel: Option<&str>,
    id: &str,
    trash: &dyn Fn(&Path) -> Result<(), String>,
) -> Result<RestoreReport, String> {
    let _g = lock();
    let root = root
        .canonicalize()
        .map_err(|e| format!("project root: {e}"))?;
    let scopes = match rel {
        Some(r) => item_scopes(&root, r)?,
        None => vec![String::new()],
    };
    let repo = open_repo(&root)?;
    branch_ok(&repo)?;
    let version = find_version(&repo, id)?;
    let tree = version.tree().map_err(ge)?;
    let label = rel.unwrap_or("project");
    let mut rep = RestoreReport {
        before: commit_all(&repo, BEFORE_RESTORE_MSG)?,
        ..Default::default()
    };

    let mut target = BTreeMap::new();
    for s in &scopes {
        version_files(&repo, &tree, s, &mut target, &mut rep.skipped)?;
    }
    let progress = |rep: &RestoreReport, e: String| {
        let mut m = format!("restore stopped: {e}");
        if !rep.trashed.is_empty() {
            m += &format!("; moved to the trash: {}", rep.trashed.join(", "));
        }
        if !rep.written.is_empty() {
            m += &format!("; written: {}", rep.written.join(", "));
        }
        m
    };

    // files added since: a whole item folder at once when the version has nothing under it
    let mut current = Vec::new();
    for s in &scopes {
        let folder = root.join(s);
        let empty_in_version = !s.is_empty()
            && !target
                .keys()
                .any(|k| k == s || k.starts_with(&format!("{s}/")));
        if empty_in_version
            && fs::symlink_metadata(&folder)
                .map(|m| m.is_dir())
                .unwrap_or(false)
        {
            trash(&folder).map_err(|e| progress(&rep, e))?;
            rep.trashed.push(format!("{s}/"));
            continue;
        }
        work_files(&repo, &root, s, &mut current);
    }
    let mut emptied = BTreeSet::new();
    for f in current.iter().filter(|f| !target.contains_key(*f)) {
        trash(&root.join(f)).map_err(|e| progress(&rep, e))?;
        rep.trashed.push(f.clone());
        let mut d = f.as_str();
        while let Some((parent, _)) = d.rsplit_once('/') {
            if parent.contains('/') {
                emptied.insert(parent.to_string()); // not the tab folders themselves
            }
            d = parent;
        }
    }
    // deepest first; fails (kept) when not empty
    let mut dirs: Vec<_> = emptied.into_iter().collect();
    dirs.sort_by_key(|d| std::cmp::Reverse(d.matches('/').count()));
    for d in dirs {
        let _ = fs::remove_dir(root.join(d));
    }

    for (path, oid) in &target {
        let full = write_path(&root, path).map_err(|e| progress(&rep, e))?;
        let blob = repo.find_blob(*oid).map_err(ge)?;
        match fs::symlink_metadata(&full) {
            Ok(m) if m.is_file() => {
                if fs::read(&full).ok().as_deref() == Some(blob.content()) {
                    continue;
                }
            }
            Ok(m) if m.is_dir() => {
                trash(&full).map_err(|e| progress(&rep, e))?;
                rep.trashed.push(format!("{path}/"));
            }
            Ok(_) => return Err(progress(&rep, format!("{path}: not a regular file"))),
            Err(_) => {}
        }
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).map_err(|e| progress(&rep, format!("{path}: {e}")))?;
        }
        project::atomic_write_bytes(&full, blob.content()).map_err(|e| progress(&rep, e))?;
        rep.written.push(path.clone());
    }
    rep.manifest_changed = rep
        .written
        .iter()
        .chain(&rep.trashed)
        .any(|p| p == project::MANIFEST);
    rep.commit = commit_all(
        &repo,
        &format!("Restore {label} to {}", short(version.id())),
    )?;
    Ok(rep)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ost-ory-vcs-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }

    /// Fresh project (S-FUN-29 layout) in its own temp folder; nested check needs a temp dir that is
    /// not inside a repository (true on CI runners and normal machines).
    fn project_dir(name: &str) -> PathBuf {
        let d = tmpdir(name).join("p");
        project::create(&d, "Test").unwrap();
        d.canonicalize().unwrap()
    }

    /// Test trash: moves into `<root>/../trash/` (no desktop trash in tests).
    fn test_trash(root: &Path) -> impl Fn(&Path) -> Result<(), String> + '_ {
        move |p: &Path| {
            let bin = root.parent().unwrap().join("trash");
            fs::create_dir_all(&bin).unwrap();
            let n = fs::read_dir(&bin).unwrap().count();
            fs::rename(p, bin.join(format!("{n}"))).map_err(|e| e.to_string())
        }
    }

    fn log(root: &Path) -> Vec<String> {
        let repo = Repository::open(root).unwrap();
        let mut w = repo.revwalk().unwrap();
        w.push_head().unwrap();
        w.map(|o| {
            repo.find_commit(o.unwrap())
                .unwrap()
                .summary()
                .unwrap()
                .unwrap()
                .to_string()
        })
        .collect()
    }

    fn write(root: &Path, rel: &str, text: &str) {
        let p = root.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
    }

    fn read(root: &Path, rel: &str) -> String {
        fs::read_to_string(root.join(rel)).unwrap()
    }

    #[test]
    fn enable_inits_repo_gitignore_and_first_commit() {
        let root = project_dir("enable");
        let s = status(&root);
        if s.state == "nested" {
            eprintln!("skipped: temp dir lies inside a git repository");
            return;
        }
        assert_eq!(s.state, "off");
        let s = enable(&root).unwrap();
        assert_eq!(s.state, "on");
        assert_eq!(s.branch.as_deref(), Some("main"));
        assert!(s.head.is_some());
        assert!(!s.changes);
        assert_eq!(s.detail, None);
        let gi = read(&root, ".gitignore");
        for l in IGNORE {
            assert!(gi.lines().any(|x| x == l), "{l} in .gitignore");
        }
        assert_eq!(log(&root), vec![START_MSG]);
        let repo = Repository::open(&root).unwrap();
        let tree = repo.head().unwrap().peel_to_tree().unwrap();
        for f in [
            "ostory.toml",
            ".gitignore",
            ".gitattributes",
            "story/start.md",
        ] {
            assert!(tree.get_path(Path::new(f)).is_ok(), "{f} committed");
        }
        // again: existing repo used as is, no new commit
        assert_eq!(enable(&root).unwrap().state, "on");
        assert_eq!(log(&root).len(), 1);
    }

    #[test]
    fn gitignore_kept_and_completed() {
        let root = project_dir("gitignore");
        write(&root, ".gitignore", "mine/\n.*.tmp-ostory");
        ensure_gitignore(&root).unwrap();
        assert_eq!(
            read(&root, ".gitignore"),
            "mine/\n.*.tmp-ostory\n.ostory-export-*\n.ostory-import-*\n/.ostory/cache/\n"
        );
        ensure_gitignore(&root).unwrap();
        assert!(read(&root, ".gitignore").ends_with("/.ostory/cache/\n"));
    }

    #[test]
    fn nested_project_is_refused() {
        let outer = tmpdir("nested");
        Repository::init(&outer).unwrap();
        let root = outer.join("p");
        project::create(&root, "N").unwrap();
        let s = status(&root);
        assert_eq!(s.state, "nested");
        assert!(s.detail.unwrap().contains("inside another git repository"));
        let e = enable(&root).unwrap_err();
        assert!(e.contains("inside another git repository"), "{e}");
        assert!(!root.join(".git").exists());
    }

    #[test]
    fn foreign_worktree_and_gitdir_file_refused() {
        let root = project_dir("worktree");
        let other = root.parent().unwrap().join("elsewhere");
        fs::create_dir_all(&other).unwrap();
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        let repo = Repository::open(&root).unwrap();
        repo.config()
            .unwrap()
            .set_str("core.worktree", other.to_str().unwrap())
            .unwrap();
        drop(repo);
        let s = status(&root);
        assert_eq!(s.state, "error");
        assert!(s.detail.unwrap().contains("core.worktree"));
        assert!(commit(&root, None).is_err());

        let root2 = project_dir("gitfile");
        write(&root2, ".git", "gitdir: /somewhere\n");
        let s = status(&root2);
        assert_eq!(s.state, "error");
        assert!(s.detail.unwrap().contains(".git is not a folder"));
    }

    #[test]
    fn autocommit_snapshot_and_nothing_changed() {
        // T-FUN-20
        let root = project_dir("commit");
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        assert_eq!(commit(&root, None).unwrap(), None);
        write(&root, "story/start.md", "# Test\n\nmore\n");
        write(&root, "story/new.md", "new\n");
        write(&root, "story/.x.md.tmp-ostory", "temp\n");
        write(&root, ".ostory/cache/out.json", "{}\n");
        assert!(status(&root).changes);
        let c = commit(&root, None).unwrap().unwrap();
        assert_eq!(c.message, AUTO_MSG);
        assert_eq!(c.short.len(), 7);
        assert!(!status(&root).changes, "temp file and cache ignored");
        fs::remove_file(root.join("story/new.md")).unwrap();
        let c = commit(&root, Some("  Chapter 1 done\r\n\r\ndetails "))
            .unwrap()
            .unwrap();
        assert_eq!(c.message, "Chapter 1 done\n\ndetails");
        write(&root, "story/start.md", "x\n");
        assert_eq!(
            commit(&root, Some("   ")).unwrap().unwrap().message,
            SNAPSHOT_MSG
        );
        assert!(commit(&root, Some("a\0b")).is_err());
        assert!(commit(&root, Some(&"x".repeat(MAX_MESSAGE + 1))).is_err());
        assert_eq!(
            log(&root),
            vec![SNAPSHOT_MSG, "Chapter 1 done", AUTO_MSG, START_MSG]
        );
        let repo = Repository::open(&root).unwrap();
        let tree = repo.head().unwrap().peel_to_tree().unwrap();
        assert!(
            tree.get_path(Path::new("story/new.md")).is_err(),
            "deletion committed"
        );
    }

    #[test]
    fn close_commit_respects_autocommit_off() {
        let root = project_dir("close");
        if status(&root).state == "nested" {
            return;
        }
        assert_eq!(close_commit(&root).unwrap(), None, "vcs off");
        enable(&root).unwrap();
        write(&root, "story/start.md", "changed\n");
        assert!(close_commit(&root).unwrap().is_some());
        let m = read(&root, "ostory.toml").replace("autocommit_min = 10", "autocommit_min = 0");
        fs::write(root.join("ostory.toml"), m).unwrap();
        assert_eq!(close_commit(&root).unwrap(), None);
    }

    #[test]
    fn no_commit_when_detached() {
        let root = project_dir("detached");
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        let repo = Repository::open(&root).unwrap();
        let h = repo.head().unwrap().target().unwrap();
        repo.set_head_detached(h).unwrap();
        write(&root, "story/start.md", "y\n");
        let e = commit(&root, None).unwrap_err();
        assert!(e.contains("detached"), "{e}");
        assert!(status(&root).detail.unwrap().contains("detached"));
    }

    #[test]
    fn write_path_stays_inside_without_links() {
        let root = project_dir("write-path");
        assert_eq!(
            write_path(&root, "story/new/deep/x.md").unwrap(),
            root.join("story/new/deep/x.md")
        );
        assert!(write_path(&root, "../x").is_err());
        assert!(write_path(&root, "story/start.md/x.md")
            .unwrap_err()
            .contains("is a file"));
        #[cfg(unix)]
        {
            let out = root.parent().unwrap().join("outside");
            fs::create_dir_all(&out).unwrap();
            std::os::unix::fs::symlink(&out, root.join("story/L")).unwrap();
            assert!(write_path(&root, "story/L/x.md")
                .unwrap_err()
                .contains("through a link"));
        }
    }

    #[test]
    fn author_fallback() {
        let s = signature_from(None, Some("a@b".into()));
        assert_eq!(s.name().unwrap(), FALLBACK_NAME);
        assert_eq!(s.email().unwrap(), FALLBACK_EMAIL);
        let s = signature_from(Some("Ann".into()), Some("ann@x".into()));
        assert_eq!(s.name().unwrap(), "Ann");
    }

    #[test]
    fn history_of_item_with_folder_and_diff() {
        let root = project_dir("history");
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        write(&root, "story/Book.md", "# Book\n");
        commit(&root, Some("book")).unwrap();
        write(&root, "story/other.md", "o\n");
        commit(&root, Some("other")).unwrap();
        write(&root, "story/Book/ch1.md", "one\n");
        commit(&root, Some("chapter")).unwrap();
        write(&root, "story/Book.md", "# Book\n\nintro\n");
        commit(&root, Some("intro")).unwrap();

        let h = history(&root, "story/Book.md").unwrap();
        let msgs: Vec<_> = h.iter().map(|e| e.message.as_str()).collect();
        assert_eq!(msgs, ["intro", "chapter", "book"]);
        assert!(h.iter().all(|e| e.id.len() == 40 && e.time > 0));
        assert_eq!(history(&root, "story/other.md").unwrap().len(), 1);
        assert!(history(&root, "../x").is_err());
        assert!(history(&root, "ostory.toml").is_err(), "not an item");

        let book = &h[2].id; // "book"
        let d = diff(&root, "story/Book.md", book).unwrap();
        assert!(d.old_exists && d.new_exists && !d.binary);
        assert!(d.text.contains("+intro"), "{}", d.text);
        let d = diff(&root, "story/Book.md", &h[0].id).unwrap();
        assert_eq!(d.text, "", "same text");
        let first = log_ids(&root).pop().unwrap(); // START
        let d = diff(&root, "story/Book.md", &first).unwrap();
        assert!(!d.old_exists);
        assert!(diff(&root, "story/Book.md", "abc").is_err());
        assert!(diff(&root, "story/Book.md", &"0".repeat(40)).is_err());

        write(&root, "picture/a.png", "\u{0}\u{1}png");
        commit(&root, None).unwrap();
        write(&root, "picture/a.png", "\u{0}\u{2}png!");
        let id = log_ids(&root)[0].clone();
        let d = diff(&root, "picture/a.png", &id).unwrap();
        assert!(d.binary && d.text.is_empty());
        assert_eq!((d.old_size, d.new_size), (5, 6));
    }

    fn log_ids(root: &Path) -> Vec<String> {
        let repo = Repository::open(root).unwrap();
        let mut w = repo.revwalk().unwrap();
        w.push_head().unwrap();
        w.map(|o| o.unwrap().to_string()).collect()
    }

    #[test]
    fn restore_item_trashes_newer_files() {
        // T-FUN-21 (item)
        let root = project_dir("restore-item");
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        write(&root, "story/Book.md", "v1\n");
        write(&root, "story/Book/ch1.md", "c1 v1\n");
        write(&root, "story/other.md", "other v1\n");
        let v1 = commit(&root, Some("v1")).unwrap().unwrap().id;
        write(&root, "story/Book.md", "v2\n");
        write(&root, "story/Book/ch1.md", "c1 v2\n");
        write(&root, "story/Book/ch2/p.md", "new\n");
        write(&root, "story/other.md", "other v2\n");
        commit(&root, Some("v2")).unwrap();
        write(&root, "story/Book.md", "pending\n"); // not committed yet

        let trash = test_trash(&root);
        let r = restore(&root, Some("story/Book.md"), &v1, &trash).unwrap();
        assert_eq!(r.before.as_ref().unwrap().message, BEFORE_RESTORE_MSG);
        assert_eq!(read(&root, "story/Book.md"), "v1\n");
        assert_eq!(read(&root, "story/Book/ch1.md"), "c1 v1\n");
        assert!(
            !root.join("story/Book/ch2").exists(),
            "emptied folder removed"
        );
        assert_eq!(
            read(&root, "story/other.md"),
            "other v2\n",
            "other item untouched"
        );
        assert_eq!(r.trashed, ["story/Book/ch2/p.md"]);
        assert_eq!(r.written, ["story/Book.md", "story/Book/ch1.md"]);
        assert!(!r.manifest_changed);
        let short = &v1[..7];
        assert_eq!(
            r.commit.unwrap().message,
            format!("Restore story/Book.md to {short}")
        );
        assert!(!status(&root).changes);
        // the pending text is kept in history
        let h = history(&root, "story/Book.md").unwrap();
        assert_eq!(h[1].message, BEFORE_RESTORE_MSG);
        assert_eq!(
            fs::read_dir(root.parent().unwrap().join("trash"))
                .unwrap()
                .count(),
            1
        );
    }

    #[test]
    fn restore_item_folder_added_since_goes_whole() {
        let root = project_dir("restore-folder");
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        write(&root, "story/A.md", "a1\n");
        let v1 = commit(&root, Some("v1")).unwrap().unwrap().id;
        write(&root, "story/A/x.md", "x\n");
        write(&root, "story/A/y/z.md", "z\n");
        commit(&root, Some("v2")).unwrap();
        let trash = test_trash(&root);
        let r = restore(&root, Some("story/A.md"), &v1, &trash).unwrap();
        assert_eq!(r.trashed, ["story/A/"]);
        assert!(r.written.is_empty());
        assert!(!root.join("story/A").exists());
        assert!(r.commit.is_some());
    }

    #[test]
    fn restore_deleted_sub_items_and_project() {
        // T-FUN-21 (project)
        let root = project_dir("restore-project");
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        write(&root, "text/notes.md", "n1\n");
        write(&root, "story/B.md", "b\n");
        write(&root, "story/B/c.md", "c\n");
        let v1 = commit(&root, Some("v1")).unwrap().unwrap().id;
        fs::remove_dir_all(root.join("story/B")).unwrap();
        write(&root, "text/notes.md", "n2\n");
        write(&root, "code/run.py", "print(1)\n");
        let m = read(&root, "ostory.toml").replace("autocommit_min = 10", "autocommit_min = 5");
        fs::write(root.join("ostory.toml"), m).unwrap();
        commit(&root, Some("v2")).unwrap();
        write(&root, "story/.x.md.tmp-ostory", "ignored temp\n");

        let trash = test_trash(&root);
        // item: sub-item folder deleted since → back
        let r = restore(&root, Some("story/B.md"), &v1, &trash).unwrap();
        assert_eq!(r.written, ["story/B/c.md"]);
        assert_eq!(read(&root, "story/B/c.md"), "c\n");

        let r = restore(&root, None, &v1, &trash).unwrap();
        assert_eq!(read(&root, "text/notes.md"), "n1\n");
        assert!(!root.join("code/run.py").exists());
        assert!(root.join("code").is_dir(), "tab folder kept");
        assert!(read(&root, "ostory.toml").contains("autocommit_min = 10"));
        assert!(r.manifest_changed);
        assert!(r.trashed.contains(&"code/run.py".to_string()));
        assert!(
            root.join("story/.x.md.tmp-ostory").exists(),
            "ignored file kept"
        );
        assert!(root.join(".git").is_dir());
        assert_eq!(
            r.commit.unwrap().message,
            format!("Restore project to {}", &v1[..7])
        );
        assert!(!status(&root).changes);
    }

    #[test]
    fn restore_refuses_foreign_ids_and_skips_links() {
        let root = project_dir("restore-safety");
        if status(&root).state == "nested" {
            return;
        }
        enable(&root).unwrap();
        let trash = test_trash(&root);
        assert!(restore(&root, None, "xyz", &trash).is_err());
        // a commit not reachable from HEAD
        let repo = Repository::open(&root).unwrap();
        let tree = repo.head().unwrap().peel_to_tree().unwrap();
        let sig = signature_from(None, None);
        let stray = repo.commit(None, &sig, &sig, "stray", &tree, &[]).unwrap();
        let e = restore(&root, None, &stray.to_string(), &trash).unwrap_err();
        assert!(e.contains("not in this project's history"), "{e}");

        // a version with a link and a `../` name inside the tree: skipped, nothing outside written
        let mut tb = repo.treebuilder(Some(&tree)).unwrap();
        let blob = repo.blob(b"/etc/passwd").unwrap();
        tb.insert("evil-link", blob, MODE_LINK).unwrap();
        let t = tb.write().unwrap();
        let parent = repo.head().unwrap().peel_to_commit().unwrap();
        let c = repo
            .commit(
                Some("HEAD"),
                &sig,
                &sig,
                "link",
                &repo.find_tree(t).unwrap(),
                &[&parent],
            )
            .unwrap();
        let r = restore(&root, None, &c.to_string(), &trash).unwrap();
        assert!(r.skipped.iter().any(|s| s.starts_with("evil-link: link")));
        assert!(fs::symlink_metadata(root.join("evil-link")).is_err());
    }
}
