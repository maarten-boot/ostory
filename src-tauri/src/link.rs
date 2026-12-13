//! S-FUN-54: open a preview link in the system browser / mail client.
//! The webview gets no generic "open" permission: only this command, which accepts nothing but
//! http, https and mailto URLs in plain RFC 3986 characters.

/// Longest URL accepted (browsers accept more; real links in stories are far shorter).
pub const MAX_LEN: usize = 2048;

/// Characters RFC 3986 allows in a URI (unreserved, reserved, `%` for escapes). Everything else
/// (space, control characters, non-ASCII, `"<>\\^`{|}` and backtick) must arrive percent-encoded, as
/// markdown-it does. `$ ' ( ) ; * !` stay allowed (C12-04: no shell is involved; Wikipedia-style links).
fn uri_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || "-._~:/?#[]@!$&'()*+,;=%".contains(c)
}

/// Query keys a `mailto:` link may carry (RFC 6068 headers a mail client fills in). Anything else
/// (`attach`, `attachment`, …) could make a client attach a local file (C12-01).
const MAILTO_KEYS: [&str; 6] = ["to", "cc", "bcc", "subject", "body", "in-reply-to"];

/// Decode `%XX` escapes (already validated) for comparing a key.
fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Returns the URL to hand to the system opener (scheme lowercased, C12-02: xdg-open looks up
/// `x-scheme-handler/<scheme>` as written), or why it is refused.
pub fn check(url: &str) -> Result<String, String> {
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
    let (scheme, mailto) = if lower.starts_with("https://") {
        ("https", false)
    } else if lower.starts_with("http://") {
        ("http", false)
    } else if lower.starts_with("mailto:") {
        ("mailto", true)
    } else {
        return Err("only http, https and mailto links are opened".into());
    };
    // all ASCII (checked above), so byte offsets are char offsets
    let rest = &url[scheme.len() + 1..];
    if !mailto {
        // A host must follow: not empty, no further slash (`http:///x`).
        let host = &rest[2..];
        if host.is_empty() || host.starts_with(['/', '?', '#']) {
            return Err("link has no host".into());
        }
    } else if rest.is_empty() {
        return Err("mailto link has no address".into());
    }
    // `%` must start a valid escape (two hex digits); `%00`..`%1F`, `%7F` (control characters) are refused.
    let b = rest.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            match b.get(i + 1..i + 3) {
                Some(h) if h.iter().all(u8::is_ascii_hexdigit) => {
                    let v =
                        u8::from_str_radix(std::str::from_utf8(h).unwrap_or("00"), 16).unwrap_or(0);
                    if v < 0x20 || v == 0x7f {
                        return Err("link contains an escaped control character".into());
                    }
                    i += 3;
                }
                _ => return Err("link has an invalid % escape".into()),
            }
        } else {
            i += 1;
        }
    }
    if mailto {
        if let Some((_, query)) = rest.split_once('?') {
            // mailto has no fragment; clients differ, so `#` does not end the fields (`?s=x#&attach=y`).
            for field in query.split('&').filter(|f| !f.is_empty()) {
                let key = pct_decode(field.split('=').next().unwrap_or("")).to_ascii_lowercase();
                if !MAILTO_KEYS.contains(&key.as_str()) {
                    return Err(format!("mailto field not allowed: {key}"));
                }
            }
        }
    }
    Ok(format!("{scheme}:{rest}"))
}

/// C12-03: the app's own webview may only load the app itself (and its sandbox frame); any other
/// navigation (a link or URL dropped on the window, a missed click handler) is refused. Origins:
/// `tauri://localhost` (Linux, macOS), `http(s)://tauri.localhost` (Windows), and the Vite dev
/// server `http://localhost:1420` in debug builds; `about:blank`/`about:srcdoc` for new frames.
pub fn app_navigation_allowed(url: &tauri::Url, dev: bool) -> bool {
    let host = url.host_str().unwrap_or("");
    match url.scheme() {
        "tauri" => host == "localhost",
        "http" | "https" if host == "tauri.localhost" => url.port().is_none(),
        "http" => dev && host == "localhost" && url.port() == Some(1420),
        "about" => matches!(url.path(), "blank" | "srcdoc"),
        _ => false,
    }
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
            "MailTo:a@example.org?cc=b@example.org&BODY=x&in-reply-to=%3Cid%3E",
        ] {
            let (scheme, rest) = ok.split_at(ok.find(':').unwrap());
            let want = scheme.to_ascii_lowercase() + rest;
            assert_eq!(check(ok), Ok(want), "{ok}");
        }
    }

    #[test]
    fn lowercases_only_the_scheme() {
        assert_eq!(
            check("HTTPS://Example.org/A?B").unwrap(),
            "https://Example.org/A?B"
        );
        assert_eq!(check("Mailto:A@B.org").unwrap(), "mailto:A@B.org");
    }

    #[test]
    fn refuses_mailto_fields_outside_the_list() {
        for bad in [
            "mailto:a@b.org?attach=/etc/passwd",
            "mailto:a@b.org?subject=x&ATTACH=/etc/passwd",
            "mailto:a@b.org?%61ttach=/etc/passwd",
            "mailto:a@b.org?attachment=x",
            "mailto:a@b.org?x-mozilla-html=1",
            "mailto:a@b.org?subject=x#&attach=y",
        ] {
            assert!(check(bad).is_err(), "{bad}");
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
            "https://example.org/%+a",
            long.as_str(),
        ] {
            assert!(check(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn app_window_stays_on_the_app() {
        let ok = |u: &str, dev| app_navigation_allowed(&tauri::Url::parse(u).unwrap(), dev);
        assert!(ok("tauri://localhost/", false));
        assert!(ok("tauri://localhost/sandbox/diagram.html", false));
        assert!(ok("http://tauri.localhost/index.html", false));
        assert!(ok("https://tauri.localhost/", false));
        assert!(ok("about:blank", false));
        assert!(ok("http://localhost:1420/", true));
        for bad in [
            "http://localhost:1420/",
            "https://example.org/",
            "http://tauri.localhost.evil.org/",
            "http://tauri.localhost:8080/",
            "tauri://evil/",
            "file:///etc/passwd",
            "about:config",
            "data:text/html,x",
            "javascript:alert(1)",
        ] {
            assert!(!ok(bad, false), "{bad}");
        }
        assert!(!ok("http://localhost:1421/", true));
        assert!(!ok("http://127.0.0.1:1420/", true));
    }
}
