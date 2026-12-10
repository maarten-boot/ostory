//! S-UI-03 / S-UI-06: per-user settings file `settings.json` in the app config dir.
//! The backend stores raw JSON; validation/normalisation happens in the frontend.

use serde_json::{Map, Value};
use std::{fs, io, path::Path};

pub const FILE_NAME: &str = "settings.json";

/// Missing file → empty object. Invalid JSON or non-object → Err.
pub fn read(dir: &Path) -> Result<Value, String> {
    match fs::read_to_string(dir.join(FILE_NAME)) {
        Ok(s) => match serde_json::from_str::<Value>(&s) {
            Ok(v @ Value::Object(_)) => Ok(v),
            Ok(_) => Err(format!("{FILE_NAME}: top level must be an object")),
            Err(e) => Err(format!("{FILE_NAME}: {e}")),
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Value::Object(Map::new())),
        Err(e) => Err(format!("{FILE_NAME}: {e}")),
    }
}

/// B-02: move a broken settings file aside so a later save cannot destroy the user's edits.
/// Returns the new file name, or None if there was no file.
pub fn quarantine(dir: &Path) -> Result<Option<String>, String> {
    let src = dir.join(FILE_NAME);
    if !src.exists() {
        return Ok(None);
    }
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let name = format!("{FILE_NAME}.broken-{ts}");
    fs::rename(&src, dir.join(&name)).map_err(|e| e.to_string())?;
    Ok(Some(name))
}

/// Load for the app: on parse error the broken file is quarantined and the error names the backup.
pub fn load(dir: &Path) -> Result<Value, String> {
    read(dir).map_err(|e| match quarantine(dir) {
        Ok(Some(name)) => format!("{e} — file moved to {name}, defaults used"),
        Ok(None) => e,
        Err(qe) => format!("{e} — could not move broken file: {qe}"),
    })
}

/// Atomic write (temp file + rename), pretty-printed for hand editing.
pub fn write(dir: &Path, v: &Value) -> Result<(), String> {
    if !v.is_object() {
        return Err("settings must be an object".into());
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = dir.join(format!("{FILE_NAME}.tmp"));
    let s = serde_json::to_string_pretty(v).map_err(|e| e.to_string())?;
    fs::write(&tmp, s + "\n").map_err(|e| e.to_string())?;
    fs::rename(&tmp, dir.join(FILE_NAME)).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn tmpdir(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("ost-ory-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn missing_file_is_empty_object() {
        let d = tmpdir("missing");
        assert_eq!(read(&d).unwrap(), json!({}));
    }

    #[test]
    fn roundtrip() {
        let d = tmpdir("roundtrip");
        let v = json!({"tabs": {"order": ["Code", "Story"], "hidden": ["Sheet"]}});
        write(&d, &v).unwrap();
        assert_eq!(read(&d).unwrap(), v);
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn invalid_json_is_error() {
        let d = tmpdir("invalid");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join(FILE_NAME), "{ not json").unwrap();
        assert!(read(&d).is_err());
        fs::write(d.join(FILE_NAME), "[1,2]").unwrap();
        assert!(read(&d).is_err());
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn broken_file_quarantined_not_overwritten() {
        let d = tmpdir("quarantine");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join(FILE_NAME), "{ hand edited, broken").unwrap();
        let err = load(&d).unwrap_err();
        assert!(err.contains(".broken-"), "{err}");
        assert!(!d.join(FILE_NAME).exists());
        write(&d, &json!({"tabs": {}})).unwrap();
        let backups: Vec<_> = fs::read_dir(&d)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().contains(".broken-"))
            .collect();
        assert_eq!(backups.len(), 1);
        assert_eq!(
            fs::read_to_string(backups[0].path()).unwrap(),
            "{ hand edited, broken"
        );
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn load_missing_is_empty() {
        let d = tmpdir("loadmissing");
        assert_eq!(load(&d).unwrap(), json!({}));
    }

    #[test]
    fn write_rejects_non_object() {
        assert!(write(&tmpdir("nonobj"), &json!([1])).is_err());
    }
}
