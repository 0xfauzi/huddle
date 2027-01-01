//! `huddle fake-peer`, debug builds on Unix only: a hand-written client of the connection between computers, for
//! `tests/e2e/safety.py`. It dials one computer with this home's key (or, with `--stranger`, one made for it), says
//! hello, writes what it is told on standard input whether or not Huddle would, and prints what comes back.
//!
//! One JSON object per line on standard input:
//! - `{"wire": {...}}`: a frame, written as it stands.
//! - `{"raw": "..."}`: these bytes as a frame.
//! - `{"sign": "input"|"grant"|"revoke"|"answer", "body": {...}, "text": "...", "other": true, "by": "ID"}`: a signed
//!   frame. `other` signs with a key nobody knows, `by` then claims whose it is.
//!
//! On standard output: `{"got": {...}}` for each frame that comes, and `{"closed": "why"}` once.

use super::*;
use serde_json::{Value, json};

fn say(v: Value) {
    println!("{v}");
}

pub async fn run(to: &str, stranger: bool) -> Result<()> {
    let key = if stranger { SecretKey::generate() } else { crate::daemon::load_key()?.0 };
    let bound = endpoint(&key, &[], Lan::Asks, None, None).await?;
    let to: EndpointId = to.parse()?;
    let dial = bound.endpoint.connect(EndpointAddr::new(to), ALPN);
    let conn = tokio::time::timeout(Duration::from_secs(20), dial).await.map_err(|_| anyhow!("nobody answers"))??;
    let (mut send, mut recv) = conn.open_bi().await?;
    // The other end sees the stream once something is on it, and says its team.
    write_frame(&mut send, &Wire::Beat).await?;
    let team: Arc<Mutex<Option<TeamState>>> = Arc::default();
    let (seen, from) = (team.clone(), conn.clone());
    let reader = tokio::spawn(async move {
        loop {
            match read_frame::<Value>(&mut recv).await {
                Ok(v) => {
                    if let Ok(Wire::State { state }) = serde_json::from_value::<Wire>(v.clone()) {
                        *seen.lock().unwrap() = Some(*state);
                    }
                    say(json!({ "got": v }));
                }
                Err(e) => {
                    let why = from.close_reason().map_or_else(|| format!("{e:#}"), |r| r.to_string());
                    return say(json!({ "closed": why }));
                }
            }
        }
    });
    let mut lines = tokio::io::AsyncBufReadExt::lines(tokio::io::BufReader::new(tokio::io::stdin()));
    // Quiet for too long, a computer is taken for gone.
    let mut beat = tokio::time::interval(Duration::from_secs(5));
    loop {
        let line = tokio::select! {
            l = lines.next_line() => match l? { Some(l) => l, None => break },
            _ = beat.tick() => r#"{"wire":{"t":"beat"}}"#.to_string(),
        };
        let v: Value = serde_json::from_str(&line)?;
        let data = if let Some(raw) = v["raw"].as_str() {
            raw.as_bytes().to_vec()
        } else if v["sign"].is_string() {
            let Some(domain) = team.lock().unwrap().as_ref().map(crate::grant::domain) else {
                say(json!({ "not_sent": "no team was told yet" }));
                continue;
            };
            serde_json::to_vec(&signed(&v, &key, &domain)?)?
        } else {
            serde_json::to_vec(&v["wire"])?
        };
        if write_bytes(&mut send, &data).await.is_err() {
            break;
        }
    }
    let _ = tokio::time::timeout(Duration::from_secs(2), reader).await;
    conn.close(0u32.into(), b"bye");
    bound.endpoint.close().await;
    Ok(())
}

fn signed(v: &Value, key: &SecretKey, domain: &str) -> Result<Value> {
    fn one<T: Serialize + DeserializeOwned>(v: &Value, key: &SecretKey, domain: &str, kind: &str) -> Result<Value> {
        let body: T = serde_json::from_value(v["body"].clone())?;
        let made = SecretKey::generate();
        let mut s =
            serde_json::to_value(Signed::new(body, if v["other"] == true { &made } else { key }, domain, kind))?;
        if v["by"].is_string() {
            s["by"] = v["by"].clone();
        }
        Ok(s)
    }
    Ok(match v["sign"].as_str().unwrap_or_default() {
        "input" => {
            let text = v["text"].as_str().unwrap_or_default();
            let mut v = v.clone();
            if v["body"]["text_hash"].is_null() {
                v["body"]["text_hash"] = crate::joined::text_hash(text).into();
                v["body"]["text_len"] = text.chars().count().into();
            }
            let input = one::<crate::joined::GuestInput>(&v, key, domain, crate::joined::INPUT_KIND)?;
            json!({ "t": "guest_send", "input": input, "text": text })
        }
        "grant" => {
            json!({ "t": "grant", "grant": one::<crate::grant::Grant>(v, key, domain, crate::grant::KIND)? })
        }
        "revoke" => {
            let revoke = one::<crate::grant::GrantRevoke>(v, key, domain, crate::grant::REVOKE_KIND)?;
            json!({ "t": "grant_revoke", "revoke": revoke })
        }
        "answer" => {
            let answer = one::<crate::approval::ApprovalAnswer>(v, key, domain, crate::approval::ANSWER_KIND)?;
            json!({ "t": "approval_answer", "answer": answer })
        }
        other => bail!("nothing signed is called {other}"),
    })
}
