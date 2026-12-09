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
    fn write_rejects_non_object() {
        assert!(write(&tmpdir("nonobj"), &json!([1])).is_err());
    }
}
