mod settings;

use tauri::{AppHandle, Manager};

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            settings_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ost-ory");
}
