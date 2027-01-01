//! The desktop app's one way to the server. The page asks Rust for a path under /api/, and Rust sends it to the one
//! address in this build. The session token stays here and in Windows Credential Manager: it is added here, taken out
//! of the sign-in answer here, and never handed to the page.

use std::time::Duration;

use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, RETRY_AFTER};
use reqwest::{Method, Url};
use serde::Serialize;
use serde_json::Value;
use tauri::ipc::{InvokeBody, Request};
use tauri::State;

use crate::auth::Vault;
use crate::update::Pending;

/// The one Memoria server. A release build knows no other.
#[cfg(not(debug_assertions))]
const SERVER: &str = "https://memoria.earllawrence-adriano-ce.workers.dev";
/// A development build never reaches the live server unless it is built to: MEMORIA_DEV_SERVER, or the local default.
#[cfg(debug_assertions)]
const SERVER: &str = match option_env!("MEMORIA_DEV_SERVER") {
    Some(server) => server,
    None => "http://127.0.0.1:8800",
};

/// The server takes at most 10 MB of audio and 4 MB of sync.
const MAX_REQUEST: usize = 12 * 1024 * 1024;
const MAX_ANSWER: usize = 16 * 1024 * 1024;
/// Turning speech into words may take this long.
const TIMEOUT: Duration = Duration::from_secs(120);

pub fn server() -> Url {
    Url::parse(SERVER).expect("the server address in this build")
}

/// What the app's own pages ask for, and nothing else of the server: not the release routes, and not a route added
/// later without a thought for this app.
const ROUTES: [(&str, &str); 25] = [
    ("GET", "/api/account"),
    ("POST", "/api/account"),
    ("POST", "/api/email/code"),
    ("POST", "/api/email/verify"),
    ("PUT", "/api/email"),
    ("PUT", "/api/recovery"),
    ("HEAD", "/api/session"),
    ("POST", "/api/session"),
    ("DELETE", "/api/session"),
    ("POST", "/api/recover"),
    ("POST", "/api/reset"),
    ("POST", "/api/links"),
    // Followed by the id that is asked after, or removed.
    ("GET", "/api/links/"),
    ("GET", "/api/devices"),
    ("DELETE", "/api/devices/"),
    ("GET", "/api/profile"),
    ("PUT", "/api/profile"),
    ("POST", "/api/sync"),
    ("GET", "/api/cards"),
    ("GET", "/api/map"),
    ("GET", "/api/pc"),
    ("POST", "/api/pc"),
    ("POST", "/api/transcribe"),
    ("GET", "/api/telemetry"),
    ("POST", "/api/desktop/heartbeat"),
    ("GET", "/api/hubs"),
    ("POST", "/api/hubs"),
    // Followed by the id of the hub that is removed.
    ("DELETE", "/api/hubs/"),
];

fn allowed(method: &str, route: &str) -> bool {
    // A path that names one thing ends in its id, of sixteen of these letters.
    for before in ["/api/hubs/", "/api/links/", "/api/devices/"] {
        if let Some(id) = route.strip_prefix(before) {
            return ROUTES.contains(&(method, before))
                && id.len() == 16
                && id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
        }
    }
    ROUTES.contains(&(method, route))
}

/// `path` is what the page asked for, with its query. Only paths under /api/ on the one server come out.
pub fn api_url(server: &Url, path: &str) -> Result<Url, String> {
    let refused = || "That path is not allowed.".to_string();
    if !path.starts_with("/api/")
        || path.len() > 2048
        || path.contains(['\\', '#'])
        || path.chars().any(|c| c.is_control() || c == ' ')
    {
        return Err(refused());
    }
    // Joining resolves "..", also when written as %2e, so the result is looked at again.
    let url = server.join(path).map_err(|_| refused())?;
    if url.origin() != server.origin() || !url.path().starts_with("/api/") {
        return Err(refused());
    }
    Ok(url)
}

#[derive(Serialize)]
pub struct Answer {
    pub status: u16,
    pub headers: Vec<(&'static str, String)>,
    pub body: String,
}

pub struct Api {
    client: reqwest::Client,
    server: Url,
    pub vault: Box<dyn Vault>,
}

/// The three requests that sign in. They carry no token, and their answer brings the new one.
fn signs_in(method: &Method, path: &str) -> bool {
    method == Method::POST && matches!(path, "/api/account" | "/api/session" | "/api/recover")
}

/// Takes the token out of an answer. Only a well-formed one of a request that signs in is kept.
fn take_token(body: &mut String) -> Option<String> {
    let mut value: Value = serde_json::from_str(body).ok()?;
    let token = value.as_object_mut()?.remove("token")?;
    *body = value.to_string();
    token.as_str().filter(|t| is_token(t)).map(str::to_string)
}

pub fn is_token(token: &str) -> bool {
    token.len() == 43
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

impl Api {
    pub fn new(server: Url, vault: Box<dyn Vault>) -> Self {
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(15))
            .timeout(TIMEOUT)
            .build()
            .expect("the HTTP client");
        Self {
            client,
            server,
            vault,
        }
    }

    /// `extra` are the only two headers the page may set: the content type and the length of a recording.
    pub async fn send(
        &self,
        method: &str,
        path: &str,
        extra: [(&str, Option<&str>); 2],
        body: Vec<u8>,
    ) -> Result<Answer, String> {
        let method = match method {
            "GET" => Method::GET,
            "HEAD" => Method::HEAD,
            "POST" => Method::POST,
            "PUT" => Method::PUT,
            "DELETE" => Method::DELETE,
            _ => return Err("That method is not allowed.".to_string()),
        };
        let url = api_url(&self.server, path)?;
        if body.len() > MAX_REQUEST {
            return Err("That is too large to send.".to_string());
        }
        let route = url.path().to_string();
        if !allowed(method.as_str(), route.as_str()) {
            return Err("That request is not allowed.".to_string());
        }
        let signing_in = signs_in(&method, &route);
        let token = if signing_in { None } else { self.vault.get() };

        let mut request = self
            .client
            .request(method.clone(), url)
            .header("X-Memoria-Client", "desktop");
        if let Some(token) = &token {
            request = request.header(AUTHORIZATION, format!("Bearer {token}"));
        }
        for (name, value) in extra {
            if let Some(value) = value {
                request = request.header(name, value);
            }
        }
        if !body.is_empty() {
            request = request.body(body);
        }
        let mut response = request
            .send()
            .await
            .map_err(|_| "Memoria could not be reached.".to_string())?;

        let status = response.status().as_u16();
        let headers: Vec<(&'static str, String)> =
            [("content-type", CONTENT_TYPE), ("retry-after", RETRY_AFTER)]
                .into_iter()
                .filter_map(|(name, header)| {
                    Some((
                        name,
                        response.headers().get(header)?.to_str().ok()?.to_string(),
                    ))
                })
                .collect();
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| "Memoria could not be reached.".to_string())?
        {
            if bytes.len() + chunk.len() > MAX_ANSWER {
                return Err("The answer is too large.".to_string());
            }
            bytes.extend_from_slice(&chunk);
        }
        let mut answer =
            String::from_utf8(bytes).map_err(|_| "The answer could not be read.".to_string())?;

        let fresh = take_token(&mut answer);
        if signing_in && status == 200 {
            if let Some(fresh) = fresh {
                self.vault.set(&fresh)?;
            }
        }
        if let Some(used) = token {
            if self.ended(&method, &route, status, &answer, &used).await {
                // Not where another sign-in has stored a newer token meanwhile.
                if self.vault.get().as_deref() == Some(used.as_str()) {
                    self.vault.clear()?;
                }
            }
        }
        Ok(Answer {
            status,
            headers,
            body: answer,
        })
    }

    /// Whether the session this token stood for is over: signed out, or the server says so.
    async fn ended(
        &self,
        method: &Method,
        route: &str,
        status: u16,
        body: &str,
        token: &str,
    ) -> bool {
        if route == "/api/session" {
            return status == 401 || (method == Method::DELETE && (200..300).contains(&status));
        }
        if route == "/api/account" && method == Method::GET {
            return serde_json::from_str::<Value>(body).is_ok_and(|v| v["signedIn"] == false);
        }
        if status != 401 {
            return false;
        }
        // A wrong code or passphrase is also 401, so the session itself is asked about.
        let Ok(url) = api_url(&self.server, "/api/session") else {
            return false;
        };
        let asked = self
            .client
            .get(url)
            .header("X-Memoria-Client", "desktop")
            .header(AUTHORIZATION, format!("Bearer {token}"));
        asked.send().await.is_ok_and(|r| r.status().as_u16() == 401)
    }
}

/// An update found for a sign-in that has since ended is dropped with it.
fn forget_without_a_sign_in<T: Clone>(api: &Api, pending: &Pending<T>) {
    if api.vault.get().is_none() {
        pending.keep(None);
    }
}

/// The page's body is the request's bytes; the method, the path and the two allowed headers come beside them.
#[tauri::command]
pub async fn api_request(
    request: Request<'_>,
    api: State<'_, Api>,
    pending: State<'_, Pending>,
) -> Result<Answer, String> {
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok());
    let body = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        // The fallback where the web view cannot use the IPC address: the same bytes as a list of numbers.
        InvokeBody::Json(value) => serde_json::from_value(value.clone())
            .map_err(|_| "That could not be read.".to_string())?,
    };
    let extra = [
        ("content-type", header("content-type")),
        ("x-audio-seconds", header("x-audio-seconds")),
    ];
    let answer = api
        .send(
            header("x-method").unwrap_or_default(),
            header("x-path").unwrap_or_default(),
            extra,
            body,
        )
        .await;
    forget_without_a_sign_in(&api, &pending);
    answer
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::tests::Memory;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    const TOKEN: &str = "abcdefghijklmnopqrstuvwxyz0123456789ABCDE-_";

    #[test]
    fn only_api_paths_on_the_one_server_are_reached() {
        let server = Url::parse("https://memoria.example").unwrap();
        for path in [
            "/api/account",
            "/api/sync/live?device=abc",
            "/api/email/code",
        ] {
            assert_eq!(
                api_url(&server, path).unwrap().origin(),
                server.origin(),
                "{path}"
            );
        }
        for path in [
            "",
            "/",
            "/api",
            "/apix/y",
            "api/account",
            "//evil.example/api/x",
            "https://evil.example/api/x",
            "/api/../signin",
            "/api/%2e%2e/signin",
            "/api\\..\\x",
            "/api/a b",
            "/api/a\r\nX: y",
            "/api/x#y",
        ] {
            let found = api_url(&server, path);
            assert!(found.is_err(), "{path}: {found:?}");
        }
    }

    #[test]
    fn only_a_hub_named_by_its_id_may_be_removed() {
        assert!(allowed("DELETE", "/api/hubs/a-b_c01234567890"));
        assert!(allowed("GET", "/api/hubs"));
        for route in [
            "/api/hubs/",
            "/api/hubs/short",
            "/api/hubs/a-b_c0123456789%2F",
        ] {
            assert!(!allowed("DELETE", route), "{route}");
        }
    }

    #[test]
    fn a_request_the_app_never_makes_is_refused_before_anything_is_sent() {
        let (api, asked) = api(vec![], Some(TOKEN));
        for (method, path) in [
            ("POST", "/api/desktop/publish/activate"),
            (
                "GET",
                "/api/desktop/download/windows/x86_64/0.1.0/abcdef0/Memoria.exe",
            ),
            ("GET", "/api/sync"),
            ("DELETE", "/api/account"),
            ("PUT", "/api/sync"),
            ("DELETE", "/api/hubs/"),
            ("DELETE", "/api/hubs/a-b_c012345678/x"),
            ("POST", "/api/hubs/a-b_c01234567890"),
        ] {
            let refused = run(api.send(method, path, NONE, vec![])).err();
            assert_eq!(
                refused.as_deref(),
                Some("That request is not allowed."),
                "{method} {path}"
            );
        }
        assert!(asked.lock().unwrap().is_empty());
    }

    #[test]
    fn an_update_found_is_dropped_when_the_sign_in_ends() {
        let (signed, _) = api(vec![(200, "{}".into())], Some(TOKEN));
        let pending = Pending::<String>::default();
        pending.keep(Some("0.3.0".to_string()));
        forget_without_a_sign_in(&signed, &pending);
        assert!(pending.shown_for_test().is_some());
        run(signed.send("DELETE", "/api/session", NONE, vec![])).unwrap();
        forget_without_a_sign_in(&signed, &pending);
        assert!(pending.shown_for_test().is_none());
    }

    #[test]
    fn the_token_leaves_the_answer() {
        let mut body = format!(r#"{{"recovery":"AAAA","token":"{TOKEN}"}}"#);
        assert_eq!(take_token(&mut body).as_deref(), Some(TOKEN));
        assert!(!body.contains(TOKEN) && body.contains("recovery"));
        let mut odd = r#"{"token":"short\r\nX: y"}"#.to_string();
        assert_eq!(take_token(&mut odd), None);
        assert_eq!(odd, "{}");
    }

    /// Answers each connection with the next of `answers`, and keeps what was asked.
    fn serve(answers: Vec<(u16, String)>) -> (Url, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = Url::parse(&format!("http://{}", listener.local_addr().unwrap())).unwrap();
        let asked = Arc::new(Mutex::new(Vec::new()));
        let seen = asked.clone();
        std::thread::spawn(move || {
            for (status, body) in answers {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buffer = [0u8; 4096];
                let read = stream.read(&mut buffer).unwrap();
                seen.lock()
                    .unwrap()
                    .push(String::from_utf8_lossy(&buffer[..read]).to_lowercase());
                let extra = if status == 302 {
                    "Location: https://evil.example/api/x\r\n"
                } else {
                    ""
                };
                write!(stream, "HTTP/1.1 {status} X\r\n{extra}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
            }
        });
        (url, asked)
    }

    fn api(answers: Vec<(u16, String)>, token: Option<&str>) -> (Api, Arc<Mutex<Vec<String>>>) {
        let (url, asked) = serve(answers);
        (
            Api::new(url, Box::new(Memory(Mutex::new(token.map(str::to_string))))),
            asked,
        )
    }

    const NONE: [(&str, Option<&str>); 2] = [("content-type", None), ("x-audio-seconds", None)];
    fn run<T>(work: impl std::future::Future<Output = T>) -> T {
        tauri::async_runtime::block_on(work)
    }

    #[test]
    fn signing_in_keeps_the_token_from_the_page_and_the_next_request_carries_it() {
        let (api, asked) = api(
            vec![
                (200, format!(r#"{{"token":"{TOKEN}"}}"#)),
                (200, "{}".into()),
            ],
            None,
        );
        let signed = run(api.send("POST", "/api/session", NONE, b"{}".to_vec())).unwrap();
        assert_eq!(signed.body, "{}");
        assert_eq!(api.vault.get().as_deref(), Some(TOKEN));
        run(api.send("GET", "/api/profile", NONE, vec![])).unwrap();
        let asked = asked.lock().unwrap();
        assert!(!asked[0].contains("authorization:"));
        assert!(asked[1].contains(&format!("authorization: bearer {}", TOKEN.to_lowercase())));
        for request in asked.iter() {
            assert!(request.contains("x-memoria-client: desktop"));
            assert!(!request.contains("\ncookie:") && !request.contains("\norigin:"));
        }
    }

    #[test]
    fn a_session_the_server_ended_loses_the_token_and_a_wrong_code_does_not() {
        let (over, _) = api(vec![(401, "{}".into()), (401, "{}".into())], Some(TOKEN));
        run(over.send("POST", "/api/sync", NONE, vec![])).unwrap();
        assert_eq!(over.vault.get(), None);

        let (wrong, _) = api(vec![(401, "{}".into()), (200, "{}".into())], Some(TOKEN));
        run(wrong.send("PUT", "/api/email", NONE, vec![])).unwrap();
        assert_eq!(wrong.vault.get().as_deref(), Some(TOKEN));

        let (gone, _) = api(vec![(200, r#"{"signedIn":false}"#.into())], Some(TOKEN));
        run(gone.send("GET", "/api/account", NONE, vec![])).unwrap();
        assert_eq!(gone.vault.get(), None);

        let (out, _) = api(vec![(200, "{}".into())], Some(TOKEN));
        run(out.send("DELETE", "/api/session", NONE, vec![])).unwrap();
        assert_eq!(out.vault.get(), None);
    }

    #[test]
    fn a_redirect_is_not_followed() {
        let (api, asked) = api(vec![(302, String::new())], Some(TOKEN));
        assert_eq!(
            run(api.send("GET", "/api/profile", NONE, vec![]))
                .unwrap()
                .status,
            302
        );
        assert_eq!(asked.lock().unwrap().len(), 1);
        assert_eq!(api.vault.get().as_deref(), Some(TOKEN));
    }
}
