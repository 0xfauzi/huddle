//! Leaving and coming back, told truly on both sides (the working-together design, moment 9).
//!
//! - **A page that closes says goodbye.** As it goes (`pagehide`, not when the browser only keeps it aside), the page
//!   posts `POST /api/bye` with `keepalive`, so it arrives after the page is gone. Huddle then lets the page go
//!   `BYE_MS` after its last event stream closed, instead of `web::PAGE_GRACE_MS`: a live session it was in hears
//!   "left" within about two seconds, not half a minute. A reload is not a leave: the reloaded page claims its place
//!   again (`web::again_page`) well within `BYE_MS`, and what the closed one held moves to it. A page that could not
//!   say goodbye (the browser was killed, the computer slept) still goes after `PAGE_GRACE_MS`.
//! - **"Since you left"** is drawn by the page from the record (`decide.rs`): this person's own marks say when they
//!   left and came back, and the turns, decisions and suggestions set aside after that are what happened meanwhile.

/// How long after a page said goodbye, and its last stream closed, it counts as gone (a choice: a reload claims its
/// place again in well under a second on one computer; this leaves room for a slow one).
pub(super) const BYE_MS: i64 = 1500;
