mod archive;
mod link;
mod pdf;
mod project;
mod settings;
mod trash;

use serde::Serialize;
use std::{path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager, State};

fn config_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

#[tauri::command]
fn load_settings(app: AppHandle) -> Result<serde_json::Value, String> {
    settings::load(&config_dir(&app)?)
}

#[tauri::command]
fn save_settings(app: AppHandle, value: serde_json::Value) -> Result<(), String> {
    settings::write(&config_dir(&app)?, &value)
}

#[tauri::command]
fn settings_path(app: AppHandle) -> Result<String, String> {
    Ok(config_dir(&app)?
        .join(settings::FILE_NAME)
        .display()
        .to_string())
}

/// True in dev and `--debug` builds (S-UI-15: native context menu kept there for Inspect).
#[tauri::command]
fn debug_build() -> bool {
    cfg!(debug_assertions)
}

// ---------- project (S-FUN-16, S-FUN-29..35) ----------

/// Root of the currently open project; all project commands work relative to it.
#[derive(Default)]
struct Current(Mutex<Option<PathBuf>>);

#[derive(Serialize)]
struct ProjectInfo {
    root: String,
    manifest: project::Manifest,
    warnings: Vec<String>,
}

#[derive(Serialize)]
struct TreeInfo {
    nodes: Vec<project::Node>,
    warnings: Vec<String>,
}

/// User-typed folder: `~` expanded, must be absolute (S-FUN-34).
fn user_dir(app: &AppHandle, dir: &str) -> Result<PathBuf, String> {
    let d = dir.trim();
    let p = if d == "~" || d.starts_with("~/") {
        let home = app.path().home_dir().map_err(|e| e.to_string())?;
        home.join(d.trim_start_matches('~').trim_start_matches('/'))
    } else {
        PathBuf::from(d)
    };
    if !p.is_absolute() {
        return Err(format!("folder must be an absolute path: {d:?}"));
    }
    Ok(p)
}

/// C14-04: a path a native dialog returned: taken exactly (no trimming, no `~`), must be absolute,
/// so the file written is the one the user confirmed.
fn dialog_path(p: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(p);
    if !path.is_absolute() {
        return Err(format!("path must be absolute: {p:?}"));
    }
    Ok(path)
}

fn root_of(cur: &State<Current>) -> Result<PathBuf, String> {
    cur.0
        .lock()
        .map_err(|_| "state poisoned".to_string())?
        .clone()
        .ok_or_else(|| "no project open".to_string())
}

fn open_into(cur: &State<Current>, dir: &std::path::Path) -> Result<ProjectInfo, String> {
    let (root, manifest, warnings) = project::open(dir)?;
    *cur.0.lock().map_err(|_| "state poisoned".to_string())? = Some(root.clone());
    Ok(ProjectInfo {
        root: root.display().to_string(),
        manifest,
        warnings,
    })
}

#[tauri::command]
fn project_create(
    app: AppHandle,
    cur: State<Current>,
    dir: String,
    name: String,
) -> Result<ProjectInfo, String> {
    let d = user_dir(&app, &dir)?;
    project::create(&d, &name)?;
    open_into(&cur, &d)
}

#[tauri::command]
fn project_open(app: AppHandle, cur: State<Current>, dir: String) -> Result<ProjectInfo, String> {
    open_into(&cur, &user_dir(&app, &dir)?)
}

#[tauri::command]
fn project_close(cur: State<Current>) -> Result<(), String> {
    *cur.0.lock().map_err(|_| "state poisoned".to_string())? = None;
    Ok(())
}

#[tauri::command]
fn project_tree(cur: State<Current>, kind: String) -> Result<TreeInfo, String> {
    let (nodes, warnings) = project::tree(&root_of(&cur)?, &kind)?;
    Ok(TreeInfo { nodes, warnings })
}

/// Run file work off the main thread (C5-08): sync commands run on the main thread and would block the UI.
async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn project_read_text(
    cur: State<'_, Current>,
    path: String,
) -> Result<project::TextItem, String> {
    let root = root_of(&cur)?;
    blocking(move || project::read_text(&root, &path)).await
}

/// Raw bytes (pictures, S-FUN-42), sent as binary IPC response (ArrayBuffer in JS), not JSON.
#[tauri::command]
async fn project_read_bytes(
    cur: State<'_, Current>,
    path: String,
) -> Result<tauri::ipc::Response, String> {
    let root = root_of(&cur)?;
    let bytes = blocking(move || project::read_bytes(&root, &path)).await?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// `rev = None` creates a new file (must not exist). Returns the new rev.
#[tauri::command]
fn project_write_text(
    cur: State<Current>,
    path: String,
    content: String,
    rev: Option<String>,
) -> Result<String, String> {
    project::write_text(&root_of(&cur)?, &path, &content, rev.as_deref())
}

/// `tabs = None` removes the project override (S-UI-07).
#[tauri::command]
fn project_save_tabs(
    cur: State<Current>,
    tabs: Option<(Vec<String>, Vec<String>)>,
) -> Result<(), String> {
    let root = root_of(&cur)?;
    project::save_tabs(
        &root,
        tabs.as_ref().map(|(o, h)| (o.as_slice(), h.as_slice())),
    )
}

/// S-FUN-57 / C13-15: what deleting item `path` would take with it.
#[tauri::command]
async fn project_delete_preview(
    cur: State<'_, Current>,
    path: String,
) -> Result<project::DeletePreview, String> {
    let root = root_of(&cur)?;
    blocking(move || project::delete_preview(&root, &path)).await
}

/// S-FUN-57: move item `path` (its file and folder of sub-items) to the trash, if its parts are still
/// `parts` (the ones the user confirmed); returns what moved.
#[tauri::command]
async fn project_delete(
    cur: State<'_, Current>,
    path: String,
    parts: Vec<String>,
) -> Result<Vec<String>, String> {
    let root = root_of(&cur)?;
    blocking(move || project::delete_item(&root, &path, &parts)).await
}

// ---------- archive export / import (S-FUN-55) ----------

/// Export the open project to `target` (.zip / .tar.gz, picked in a save dialog).
#[tauri::command]
async fn project_export(
    cur: State<'_, Current>,
    target: String,
    overwrite: bool,
) -> Result<archive::Report, String> {
    let root = root_of(&cur)?;
    let target = dialog_path(&target)?;
    blocking(move || archive::export(&root, &target, overwrite)).await
}

/// S-FUN-14: compile the story's Typst markup (made by the frontend) to a PDF at the request's
/// target. Raw body (see `pdf::parse`): pictures travel as bytes, not as JSON number arrays.
#[tauri::command]
async fn pdf_export(
    cur: State<'_, Current>,
    request: tauri::ipc::Request<'_>,
) -> Result<pdf::Report, String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err("PDF export expects a binary request".into());
    };
    let job = pdf::parse(body)?;
    let root = root_of(&cur)?;
    let target = dialog_path(&job.target)?;
    blocking(move || pdf::export(&root, &target, job)).await
}

#[derive(Serialize)]
struct ImportInfo {
    root: String,
    report: archive::Report,
}

/// Unpack `archive` into a new folder in `parent`; the frontend then opens it with `project_open`.
#[tauri::command]
async fn project_import(
    app: AppHandle,
    archive: String,
    parent: String,
) -> Result<ImportInfo, String> {
    let a = dialog_path(&archive)?;
    let p = user_dir(&app, &parent)?;
    let (root, report) = blocking(move || archive::import(&a, &p)).await?;
    Ok(ImportInfo {
        root: root.display().to_string(),
        report,
    })
}

/// S-FUN-54: open a preview link (http/https/mailto only, `link::check`) with the system's default
/// application. Async + blocking pool: the opener waits briefly to see whether the launcher failed.
#[tauri::command]
async fn open_link(url: String) -> Result<(), String> {
    let url = link::check(&url)?;
    tauri::async_runtime::spawn_blocking(move || open::that_detached(&url))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("could not open link: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // S-FUN-34/55: native folder/file pickers; only `dialog:allow-open` and `dialog:allow-save` granted
        // (capabilities/default.json): they return paths, the Rust commands do the file work.
        .plugin(tauri_plugin_dialog::init())
        // C12-03: the window never navigates away from the app (links go through `open_link`).
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("nav-guard")
                .on_navigation(|_, url| {
                    let ok = link::app_navigation_allowed(url, cfg!(debug_assertions));
                    if !ok {
                        eprintln!("ost-ory: navigation refused: {url}");
                    }
                    ok
                })
                .build(),
        )
        .manage(Current::default())
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            settings_path,
            debug_build,
            project_create,
            project_open,
            project_close,
            project_tree,
            project_save_tabs,
            project_read_text,
            project_read_bytes,
            project_write_text,
            open_link,
            project_export,
            project_import,
            pdf_export,
            project_delete_preview,
            project_delete
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ost-ory");
}
