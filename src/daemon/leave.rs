//! Leaving and coming back, told truly on both sides (the working-together design, moment 9).
//!
//! - **A page that closes says goodbye.** As it goes (`pagehide`, not when the browser only keeps it aside), the page
//!   posts `POST /api/bye` with `keepalive`, so it arrives after the page is gone. Huddle then lets the page go
//!   `BYE_MS` after its last event stream closed, instead of `web::PAGE_GRACE_MS`: a live session it was in hears
//!   "left" within about two seconds, not half a minute. A reload is not a leave: it says goodbye too, but the browser
//!   asks for the page again first (`GET /claim`), and the closing page is then kept `PAGE_GRACE_MS`, however slow the
//!   computer is, until the reloaded one claims its place (`web::again_page`). A page that could not
//!   say goodbye (the browser was killed, the computer slept) still goes after `PAGE_GRACE_MS`.
//! - **"Since you left"** is drawn by the page from the record (`decide.rs`): this person's own marks say when they
//!   left and came back, and the turns, decisions and suggestions set aside after that are what happened meanwhile.

use super::web::PAGE_GRACE_MS;

/// How long after a page said goodbye, and its last stream closed, it counts as gone (a choice: long enough for the
/// request of a reload to be seen, if it comes after the goodbye).
const BYE_MS: i64 = 1500;

/// The same, given how long ago a page was asked for again and has not come back yet: it may be the one that said
/// goodbye, so nobody is told they left before a reload had its half minute.
pub(super) fn bye_ms(asked_again: Option<i64>) -> i64 {
    match asked_again {
        Some(ago) if ago < PAGE_GRACE_MS => PAGE_GRACE_MS,
        _ => BYE_MS,
    }
}
