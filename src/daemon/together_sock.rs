//! The local programs' route to the strip (docs/together.md, "Local programs"): HTTP/1.1 on a Unix socket of its own
//! next to the daemon's (`together_socket`, mode 600), for the Claude Code add-on, the status line, Codex's footer and
//! anything else on this computer that shows working together.
//!
//! - `GET /strip`: one line of JSON, the strip as it is now.
//! - `GET /strip?follow=1`: newline-separated JSON, held open: the strip at once, then again each time it changes, and
//!   `{"k":"ping"}` every 15 s. At most `MAX_STREAMS` at once.
//! - `POST /act` with an act (JSON, at most `MAX_ACT_BODY` bytes): the answer, `{"ok": ...}`.
//!
//! An act is taken as the person's only when the process on the other end of the socket, and every process it was
//! started from, carries no agent's markers (`agent_ancestor`, from the kernel's peer credentials). Reading needs no
//! more than the socket (this user's own).

// The local programs' socket is Unix-only: on Windows this is built and tested but never served.
#![cfg_attr(not(unix), allow(dead_code))]

#[cfg(unix)]
use super::log;
use super::{Daemon, together};
use crate::together::{Act, MAX_ACT_BODY, MAX_STREAMS};
use http_body_util::{BodyExt, Full, Limited, StreamBody, combinators::UnsyncBoxBody};
use hyper::{
    Method, StatusCode,
    body::{Bytes, Frame, Incoming},
    header::{self, HeaderValue},
};
use serde_json::{Value, json};
use std::{
    convert::Infallible,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};
use tokio::sync::mpsc;
#[cfg(unix)]
use {hyper::service::service_fn, hyper_util::rt::TokioIo};

type Body = UnsyncBoxBody<Bytes, Infallible>;
type Response = hyper::Response<Body>;

static STREAMS: AtomicUsize = AtomicUsize::new(0);

/// Where the socket is: beside the daemon's own.
pub(crate) fn together_socket() -> std::path::PathBuf {
    let s = crate::paths::socket();
    let name = s.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "huddle".into());
    s.with_file_name(format!("{name}-together.sock"))
}

fn reply(status: StatusCode, v: &Value) -> Response {
    let mut body = serde_json::to_vec(v).expect("json");
    body.push(b'\n');
    let mut r = hyper::Response::new(Full::new(Bytes::from(body)).map_err(|e: Infallible| match e {}).boxed_unsync());
    *r.status_mut() = status;
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    r
}

impl Daemon {
    #[cfg(unix)]
    pub(super) async fn together_serve(self: Arc<Self>) {
        let path = together_socket();
        let _ = std::fs::remove_file(&path);
        let listener = match tokio::net::UnixListener::bind(&path) {
            Ok(l) => l,
            Err(e) => return log(&format!("the local programs' socket is not open: {e}")),
        };
        if let Err(e) = crate::util::chmod(&path, 0o600) {
            return log(&format!("the local programs' socket is not open: {e:#}"));
        }
        loop {
            let Ok((stream, _)) = listener.accept().await else { continue };
            let pid = stream.peer_cred().ok().and_then(|c| c.pid());
            let d = self.clone();
            tokio::spawn(async move {
                let svc = service_fn(move |req| {
                    let d = d.clone();
                    async move { Ok::<_, Infallible>(d.together_request(req, pid).await) }
                });
                let _ = hyper::server::conn::http1::Builder::new()
                    .max_buf_size(8 << 10)
                    .serve_connection(TokioIo::new(stream), svc)
                    .await;
            });
        }
    }

    #[cfg(not(unix))]
    pub(super) async fn together_serve(self: Arc<Self>) {}

    async fn together_request(self: &Arc<Self>, req: hyper::Request<Incoming>, pid: Option<i32>) -> Response {
        let path = req.uri().path().to_string();
        let follow = req.uri().query().is_some_and(|q| q.split('&').any(|p| p == "follow=1"));
        // The Claude Code add-on's band (`band`), on the same socket and the same check of who calls.
        if path == "/band" || path.starts_with("/band/") {
            return self.band_request(req, pid).await;
        }
        match (req.method().clone(), path.as_str()) {
            (Method::GET, "/strip") if follow => self.together_stream(),
            (Method::GET, "/strip") => {
                let s = self.together_strip();
                self.together_shown(&together::waits_in(&s));
                reply(StatusCode::OK, &s)
            }
            (Method::POST, "/act") => {
                let body = match Limited::new(req.into_body(), MAX_ACT_BODY).collect().await {
                    Ok(b) => b.to_bytes(),
                    Err(_) => {
                        return reply(
                            StatusCode::PAYLOAD_TOO_LARGE,
                            &together::refused("too_big", format!("An act is at most {MAX_ACT_BODY} bytes.")),
                        );
                    }
                };
                let act: Act = match serde_json::from_slice(&body) {
                    Ok(a) => a,
                    Err(e) => {
                        return reply(
                            StatusCode::BAD_REQUEST,
                            &together::refused("bad_request", format!("Huddle cannot read this act: {e}")),
                        );
                    }
                };
                let person = match together::agent_ancestor(pid) {
                    Some(why) => Err(why),
                    None => Ok(()),
                };
                reply(StatusCode::OK, &self.together_act(act, person).await)
            }
            _ => reply(StatusCode::NOT_FOUND, &together::refused("not_found", "No such route.")),
        }
    }

    fn together_stream(self: &Arc<Self>) -> Response {
        if STREAMS.fetch_add(1, Ordering::SeqCst) >= MAX_STREAMS {
            STREAMS.fetch_sub(1, Ordering::SeqCst);
            return reply(
                StatusCode::TOO_MANY_REQUESTS,
                &together::refused("too_many", format!("At most {MAX_STREAMS} programs follow the strip at once.")),
            );
        }
        let (tx, rx) = mpsc::channel::<Bytes>(16);
        let d = self.clone();
        tokio::spawn(async move {
            d.together_feed(&tx, |_| {}).await;
            STREAMS.fetch_sub(1, Ordering::SeqCst);
        });
        let stream = futures_lite::stream::unfold(rx, |mut rx| async move {
            rx.recv().await.map(|b| (Ok::<_, Infallible>(Frame::data(b)), rx))
        });
        let mut r = hyper::Response::new(StreamBody::new(stream).boxed_unsync());
        r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/x-ndjson"));
        r
    }

    /// Sends the strip on `tx` at once and each time it changes, until `tx` closes. `wrap` may add to each line (the
    /// page's stream names it `k: "strip"`).
    pub(super) async fn together_feed(&self, tx: &mpsc::Sender<Bytes>, wrap: impl Fn(&mut Value)) {
        let mut said: Option<blake3::Hash> = None;
        let mut ping = tokio::time::Instant::now();
        loop {
            let woke = self.together_changed.notified();
            tokio::pin!(woke);
            woke.as_mut().enable();
            let mut s = self.together_strip();
            // What changes every time is left out of the comparison.
            let mut same = s.clone();
            same["at"] = json!(0);
            same["seq"] = json!(0);
            let h = blake3::hash(&serde_json::to_vec(&same).unwrap_or_default());
            if said != Some(h) {
                said = Some(h);
                let ids = together::waits_in(&s);
                wrap(&mut s);
                let mut line = serde_json::to_vec(&s).expect("json");
                line.push(b'\n');
                if tx.send(Bytes::from(line)).await.is_err() {
                    return;
                }
                self.together_shown(&ids);
            }
            if ping.elapsed() >= Duration::from_secs(15) {
                ping = tokio::time::Instant::now();
                if tx.send(Bytes::from_static(b"{\"k\":\"ping\"}\n")).await.is_err() {
                    return;
                }
            }
            if tx.is_closed() {
                return;
            }
            tokio::select! {
                _ = woke => {}
                _ = tokio::time::sleep(Duration::from_secs(1)) => {}
            }
        }
    }
}
