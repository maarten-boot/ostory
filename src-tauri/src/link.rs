//! S-FUN-54: open a preview link in the system browser / mail client.
//! The webview gets no generic "open" permission: only this command, which accepts nothing but
//! http, https and mailto URLs in plain RFC 3986 characters.

/// Longest URL accepted (browsers accept more; real links in stories are far shorter).
pub const MAX_LEN: usize = 2048;

/// Characters RFC 3986 allows in a URI (unreserved, reserved, `%` for escapes). Everything else
/// (space, control characters, non-ASCII, `"<>\^`{|}`) must arrive percent-encoded, as markdown-it does.
fn uri_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || "-._~:/?#[]@!$&'()*+,;=%".contains(c)
}

/// Returns the URL to hand to the system opener, or why it is refused.
pub fn check(url: &str) -> Result<&str, String> {
    if url.is_empty() {
        return Err("empty link".into());
    }
    if url.len() > MAX_LEN {
        return Err(format!("link longer than {MAX_LEN} characters"));
    }
    if let Some(c) = url.chars().find(|&c| !uri_char(c)) {
        return Err(format!(
            "link contains a character that is not allowed (U+{:04X})",
            c as u32
        ));
    }
    let lower = url.to_ascii_lowercase();
    let rest = if let Some(r) = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))
    {
        // A host must follow: not empty, no further slash (`http:///x`).
        if r.is_empty() || r.starts_with(['/', '?', '#']) {
            return Err("link has no host".into());
        }
        r
    } else if let Some(r) = lower.strip_prefix("mailto:") {
        if r.is_empty() {
            return Err("mailto link has no address".into());
        }
        r
    } else {
        return Err("only http, https and mailto links are opened".into());
    };
    // `%` must start a valid escape; `%00`..`%1F`, `%7F` (control characters) are refused.
    let b = rest.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = b
                .get(i + 1..i + 3)
                .and_then(|h| std::str::from_utf8(h).ok());
            match hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                Some(v) if v < 0x20 || v == 0x7f => {
                    return Err("link contains an escaped control character".into())
                }
                Some(_) => i += 3,
                None => return Err("link has an invalid % escape".into()),
            }
        } else {
            i += 1;
        }
    }
    Ok(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_web_and_mail_links() {
        for ok in [
            "https://example.org",
            "http://example.org/a/b?c=d&e=f#g",
            "HTTPS://Example.org/%20x",
            "https://[::1]:8080/",
            "https://xn--bcher-kva.example/",
            "mailto:someone@example.org",
            "mailto:a@example.org?subject=Hi%20there",
        ] {
            assert_eq!(check(ok), Ok(ok), "{ok}");
        }
    }

    #[test]
    fn refuses_other_schemes() {
        for bad in [
            "javascript:alert(1)",
            "file:///etc/passwd",
            "data:text/html,x",
            "vbscript:x",
            "ftp://example.org",
            "tauri://localhost",
            "smb://host/share",
            "/relative/path",
            "story/intro.md",
            "#anchor",
            "C:/Windows/notepad.exe",
            "-n",
            "/select,C:",
        ] {
            assert!(check(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn refuses_bad_characters_and_shapes() {
        let long = format!("https://example.org/{}", "a".repeat(MAX_LEN));
        for bad in [
            "",
            "https://",
            "http:///etc/passwd",
            "https://?q",
            "mailto:",
            "https://example.org/a b",
            "https://example.org/\n",
            "https://example.org/\u{0}",
            "https://example.org/\"x",
            "https://example.org/\\x",
            "https://example.org/`x`",
            "https://exämple.org/",
            "https://example.org/\u{202e}",
            "https://example.org/%0a",
            "https://example.org/%7F",
            "https://example.org/%zz",
            "https://example.org/%4",
            long.as_str(),
        ] {
            assert!(check(bad).is_err(), "{bad:?}");
        }
    }
}
