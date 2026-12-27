//! Writing together (DESIGN.md moment 3, step 11): the words of one box that its writer shows to the others in a live
//! session as they are typed ("Show the words"), or lets them type into too ("Write together"). Each box is one short
//! text that two to five people may change at once; every computer that holds it ends with the same text, whatever
//! order the changes come in, how late, or how often.
//!
//! The text is a list of characters, each with an id (a counter and the writer's name) that never changes. A change
//! is an insert ("these characters after the one with this id") or a visibility change ("these characters are gone",
//! or "back", for undo). Inserts after the same character are ordered by id, the larger first; a visibility change
//! wins over one with a smaller stamp. That is a replicated growable array (RGA) with last-writer-wins visibility:
//! the simplest thing that converges without one computer having to order everything, takes changes twice without
//! harm, and lets undo bring back exactly the writer's own characters. The page holds the same list
//! (`src/web/writing.js`); the daemons hold it to pass the words on and to send a whole box to whoever lacks it.
//!
//! None of it is ever written to disk or to a log: the box is in memory for as long as the session has it.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// A box holds this many characters at most, removed ones counted (a choice: a prompt is short).
pub const MAX_CHARS: usize = 24_000;
/// Changes waiting for a character not yet here, at most; past it the oldest go (the whole box is asked for).
pub const MAX_WAITING: usize = 256;

/// A character's id: a counter, then the name of who typed it.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct Id(pub u64, pub String);

/// One change.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "o")]
pub enum Op {
    /// `s` typed after the character `a` (none: at the start); its characters get the ids `i`, `i`+1, ...
    #[serde(rename = "i")]
    Ins {
        i: Id,
        #[serde(default)]
        a: Option<Id>,
        s: String,
    },
    /// The characters of each run `[counter, name, how many]` shown again (`on`) or gone, at stamp `t`.
    #[serde(rename = "v")]
    Vis { r: Vec<(u64, String, u32)>, on: bool, t: Id },
}

impl Op {
    /// Whether every character this change makes or stamps is `who`'s own: nobody types in another's name.
    pub fn by(&self, who: &str) -> bool {
        match self {
            Op::Ins { i, .. } => i.1 == who,
            Op::Vis { t, .. } => t.1 == who,
        }
    }

    /// The largest counter it carries.
    fn top(&self) -> u64 {
        match self {
            Op::Ins { i, s, .. } => i.0 + s.chars().count() as u64,
            Op::Vis { t, .. } => t.0,
        }
    }
}

/// One character as a whole box carries it: `[counter, name, the character, shown, stamp counter, stamp name]`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Whole(pub u64, pub String, pub char, pub bool, pub u64, pub String);

#[derive(Debug, Clone)]
struct Ch {
    id: Id,
    c: char,
    on: bool,
    t: Id,
}

/// One box's text.
#[derive(Debug, Clone, Default)]
pub struct Doc {
    chars: Vec<Ch>,
    clock: u64,
    /// Changes that name a character not here yet.
    waiting: Vec<Op>,
}

/// Why a change was not taken.
#[derive(Debug, Clone, PartialEq)]
pub enum Refused {
    TooLong,
}

impl Doc {
    pub fn text(&self) -> String {
        self.chars.iter().filter(|c| c.on).map(|c| c.c).collect()
    }

    #[cfg_attr(not(test), allow(dead_code))]
    pub fn len_shown(&self) -> usize {
        self.chars.iter().filter(|c| c.on).count()
    }

    #[cfg_attr(not(test), allow(dead_code))]
    pub fn is_empty(&self) -> bool {
        self.chars.iter().all(|c| !c.on)
    }

    /// Who typed each shown character, in order (for the colours).
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn authors(&self) -> Vec<(char, String)> {
        self.chars.iter().filter(|c| c.on).map(|c| (c.c, c.id.1.clone())).collect()
    }

    #[cfg_attr(not(test), allow(dead_code))]
    pub fn waiting(&self) -> usize {
        self.waiting.len()
    }

    fn at(&self, id: &Id) -> Option<usize> {
        self.chars.iter().position(|c| &c.id == id)
    }

    /// Takes one change (and any that waited for it). Taking one twice changes nothing.
    pub fn apply(&mut self, op: Op) -> Result<(), Refused> {
        if !self.try_apply(&op)? {
            self.waiting.push(op);
            if self.waiting.len() > MAX_WAITING {
                self.waiting.remove(0);
            }
            return Ok(());
        }
        // What waited may go in now.
        loop {
            let mut took = false;
            let waiting = std::mem::take(&mut self.waiting);
            for w in waiting {
                if self.try_apply(&w)? {
                    took = true;
                } else {
                    self.waiting.push(w);
                }
            }
            if !took {
                break;
            }
        }
        Ok(())
    }

    /// False: it names a character not here yet.
    fn try_apply(&mut self, op: &Op) -> Result<bool, Refused> {
        match op {
            Op::Ins { i, a, s } => {
                let mut pos = match a {
                    None => 0,
                    Some(a) => match self.at(a) {
                        Some(p) => p + 1,
                        None => return Ok(false),
                    },
                };
                let n = s.chars().count();
                if self.at(i).is_some() {
                    // Had already (a run is taken whole or not at all).
                    return Ok(true);
                }
                if self.chars.len() + n > MAX_CHARS {
                    return Err(Refused::TooLong);
                }
                for (k, c) in s.chars().enumerate() {
                    let id = Id(i.0 + k as u64, i.1.clone());
                    if k == 0 {
                        while pos < self.chars.len() && self.chars[pos].id > id {
                            pos += 1;
                        }
                    }
                    // Later characters of the run follow the one before: nothing between them can be larger yet.
                    self.chars.insert(pos, Ch { id: id.clone(), c, on: true, t: id });
                    pos += 1;
                }
                self.clock = self.clock.max(op.top());
                Ok(true)
            }
            Op::Vis { r, on, t } => {
                let mut idx = Vec::new();
                for (c0, who, n) in r {
                    for k in 0..*n as u64 {
                        match self.at(&Id(c0 + k, who.clone())) {
                            Some(p) => idx.push(p),
                            None => return Ok(false),
                        }
                    }
                }
                for p in idx {
                    let ch = &mut self.chars[p];
                    if *t > ch.t {
                        ch.on = *on;
                        ch.t = t.clone();
                    }
                }
                self.clock = self.clock.max(op.top());
                Ok(true)
            }
        }
    }

    /// The whole box, to load where it is missing.
    pub fn whole(&self) -> Vec<Whole> {
        self.chars.iter().map(|c| Whole(c.id.0, c.id.1.clone(), c.c, c.on, c.t.0, c.t.1.clone())).collect()
    }

    /// Takes a whole box: what is here and not in it stays (merged as changes), so nothing typed here is lost.
    pub fn merge_whole(&mut self, w: &[Whole]) -> Result<(), Refused> {
        let mut prev: Option<Id> = None;
        for x in w {
            let id = Id(x.0, x.1.clone());
            self.apply(Op::Ins { i: id.clone(), a: prev.clone(), s: x.2.to_string() })?;
            let on = x.3;
            self.apply(Op::Vis { r: vec![(x.0, x.1.clone(), 1)], on, t: Id(x.4, x.5.clone()) })?;
            prev = Some(id);
        }
        Ok(())
    }

    // ---- as a writer: the changes that turn this text into another ----

    #[cfg_attr(not(test), allow(dead_code))]
    fn next(&mut self, who: &str, n: usize) -> Id {
        let id = Id(self.clock + 1, who.to_string());
        self.clock += n.max(1) as u64;
        id
    }

    /// The changes that make the shown text read `to` (one cut and one insert where they differ), applied here.
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn edit_to(&mut self, who: &str, to: &str) -> Result<Vec<Op>, Refused> {
        let from: Vec<char> = self.text().chars().collect();
        let to: Vec<char> = to.chars().collect();
        let pre = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
        let suf = from[pre..].iter().rev().zip(to[pre..].iter().rev()).take_while(|(a, b)| a == b).count();
        let shown: Vec<usize> = self.chars.iter().enumerate().filter(|(_, c)| c.on).map(|(i, _)| i).collect();
        let mut ops = Vec::new();
        let gone: Vec<Id> = shown[pre..from.len() - suf].iter().map(|&i| self.chars[i].id.clone()).collect();
        if !gone.is_empty() {
            let t = self.next(who, 1);
            ops.push(Op::Vis { r: runs(&gone), on: false, t });
        }
        let ins: String = to[pre..to.len() - suf].iter().collect();
        if !ins.is_empty() {
            let a = if pre == 0 { None } else { Some(self.chars[shown[pre - 1]].id.clone()) };
            let i = self.next(who, ins.chars().count());
            ops.push(Op::Ins { i, a, s: ins });
        }
        for op in &ops {
            self.apply(op.clone())?;
        }
        Ok(ops)
    }
}

/// Ids as runs of consecutive counters of one writer.
#[cfg_attr(not(test), allow(dead_code))]
pub fn runs(ids: &[Id]) -> Vec<(u64, String, u32)> {
    let mut out: Vec<(u64, String, u32)> = Vec::new();
    for id in ids {
        if let Some(last) = out.last_mut()
            && last.1 == id.1
            && last.0 + last.2 as u64 == id.0
        {
            last.2 += 1;
            continue;
        }
        out.push((id.0, id.1.clone(), 1));
    }
    out
}

/// Where someone's cursor is: after the character `a` (none: at the start), and to `b` when they selected.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct Caret {
    #[serde(default)]
    pub a: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub b: Option<Id>,
}

/// One frame about a box, between the Huddles in a live session (inside `together::Frame::Text`). Writers' computers
/// send theirs to the host's; the host's passes each on to everyone in the session now, numbered.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct TextFrame {
    /// The live session (its activity id) and whose box.
    pub session: String,
    pub owner: String,
    /// `ops` (changes, and/or a cursor), `whole` (the box entire, to one that lacks it), `want` (send me the whole
    /// box), `ack` (the host has the writer's changes up to `n`), `gone` (the box is no longer shown).
    pub what: String,
    /// From the host: this box's frames are numbered, a gap means one was lost. From a writer: its own count.
    #[serde(default)]
    pub n: u64,
    /// Who made these changes, or whose cursor.
    #[serde(default)]
    pub by: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ops: Vec<Op>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caret: Option<Caret>,
    /// `by` left the box: their cursor goes.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub away: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub whole: Vec<Whole>,
    /// What the owner lets the others do: `shown` (they see the words), `open` (they may type in it too).
    #[serde(default)]
    pub shown: bool,
    #[serde(default)]
    pub open: bool,
}

/// Every writer's cursor in a box.
pub type Carets = BTreeMap<String, (Caret, i64)>;

#[cfg(test)]
mod tests {
    use super::*;

    /// A tiny random source, so a failure replays.
    struct Rng(u64);
    impl Rng {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }
        fn below(&mut self, n: u64) -> u64 {
            if n == 0 { 0 } else { self.next() % n }
        }
    }

    /// Two to five writers type, cut and undo at random in one box; their changes reach each other late, out of order,
    /// twice, or not at all (then the whole box is sent later, as the host does on a gap). Everyone ends with the same
    /// text, and nobody's characters are lost but the ones someone cut.
    #[test]
    fn random_edits_under_delay_and_loss_converge() {
        for seed in 1..=300u64 {
            let mut rng = Rng(seed * 2654435761 + 7);
            let n = 2 + rng.below(4) as usize;
            let names: Vec<String> = (0..n).map(|i| format!("p{i}")).collect();
            let mut docs: Vec<Doc> = vec![Doc::default(); n];
            // In flight: (deliver at step, to, op).
            let mut flight: Vec<(u64, usize, Op)> = Vec::new();
            let mut mine: Vec<Vec<Op>> = vec![Vec::new(); n];
            for step in 0..200u64 {
                let w = rng.below(n as u64) as usize;
                let text: Vec<char> = docs[w].text().chars().collect();
                let ops = match rng.below(10) {
                    0..=5 => {
                        let at = rng.below(text.len() as u64 + 1) as usize;
                        let word: String =
                            (0..1 + rng.below(4)).map(|_| (b'a' + rng.below(26) as u8) as char).collect();
                        let mut t = text.clone();
                        for (k, c) in word.chars().enumerate() {
                            t.insert(at + k, c);
                        }
                        docs[w].edit_to(&names[w], &t.iter().collect::<String>()).unwrap()
                    }
                    6..=8 if !text.is_empty() => {
                        let at = rng.below(text.len() as u64) as usize;
                        let k = 1 + rng.below((text.len() - at).min(5) as u64) as usize;
                        let mut t = text.clone();
                        t.drain(at..at + k);
                        docs[w].edit_to(&names[w], &t.iter().collect::<String>()).unwrap()
                    }
                    _ => {
                        // Undo: bring back or take away one of this writer's own earlier inserts.
                        let own: Vec<&Op> = mine[w].iter().filter(|o| matches!(o, Op::Ins { .. })).collect();
                        if own.is_empty() {
                            continue;
                        }
                        let Op::Ins { i, s, .. } = own[rng.below(own.len() as u64) as usize].clone() else {
                            unreachable!()
                        };
                        let t = docs[w].next(&names[w], 1);
                        let op = Op::Vis { r: vec![(i.0, i.1, s.chars().count() as u32)], on: rng.below(2) == 0, t };
                        docs[w].apply(op.clone()).unwrap();
                        vec![op]
                    }
                };
                for op in ops {
                    mine[w].push(op.clone());
                    for to in 0..n {
                        if to == w {
                            continue;
                        }
                        match rng.below(10) {
                            0 => {}                                                                       // lost
                            1 => flight.extend([(step + 1, to, op.clone()), (step + 9, to, op.clone())]), // twice
                            _ => flight.push((step + rng.below(12), to, op.clone())),                     // late
                        }
                    }
                }
                let (now, later): (Vec<_>, Vec<_>) = flight.drain(..).partition(|f| f.0 <= step);
                flight = later;
                for (_, to, op) in now {
                    docs[to].apply(op).unwrap();
                }
            }
            for (_, to, op) in flight.drain(..) {
                docs[to].apply(op).unwrap();
            }
            // What was lost comes as the whole box, from each to each (the host's answer to a gap).
            for a in 0..n {
                let w = docs[a].whole();
                for (b, d) in docs.iter_mut().enumerate() {
                    if a != b {
                        d.merge_whole(&w).unwrap();
                    }
                }
            }
            let t0 = docs[0].text();
            for (i, d) in docs.iter().enumerate() {
                assert_eq!(d.text(), t0, "seed {seed}: writer {i} differs");
                assert_eq!(d.waiting(), 0, "seed {seed}");
            }
        }
    }

    #[test]
    fn typing_in_the_middle_and_undo_keep_others_words() {
        let mut a = Doc::default();
        let mut b = Doc::default();
        let o1 = a.edit_to("alice", "Fix line 11").unwrap();
        for o in &o1 {
            b.apply(o.clone()).unwrap();
        }
        let ob = b.edit_to("bob", "Fix line 11 so it raises").unwrap();
        let oa = a.edit_to("alice", "Please fix line 11").unwrap();
        for o in &ob {
            a.apply(o.clone()).unwrap();
        }
        for o in &oa {
            b.apply(o.clone()).unwrap();
        }
        assert_eq!(a.text(), b.text());
        assert_eq!(a.text(), "Please fix line 11 so it raises");
        // bob undoes his insert: only his words go.
        let Op::Ins { i, s, .. } = ob.last().unwrap().clone() else { panic!() };
        let t = b.next("bob", 1);
        let u = Op::Vis { r: vec![(i.0, i.1, s.chars().count() as u32)], on: false, t };
        b.apply(u.clone()).unwrap();
        a.apply(u).unwrap();
        assert_eq!(a.text(), "Please fix line 11");
        assert_eq!(b.text(), a.text());
    }

    #[test]
    fn a_frame_reads_back_and_unknown_fields_are_ignored() {
        let f: TextFrame = serde_json::from_str(
            r#"{"session":"S","owner":"bob","what":"ops","n":3,"by":"alice","ops":[{"o":"i","i":[4,"alice"],"a":null,"s":"hi"}],"later":1}"#,
        )
        .unwrap();
        assert_eq!(f.ops.len(), 1);
        assert!(f.ops[0].by("alice") && !f.ops[0].by("bob"));
    }
}
