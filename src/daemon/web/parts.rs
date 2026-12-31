//! Places (the giant-projects design), the daemon's half: what the page asks of the paths this computer holds.
//! `GET /api/view` gains, per session, how near it is to this person and what it shares (`places_view`); new routes:
//! `GET /api/find?q=` (folders, files, sessions and people whose words hold the query), `GET /api/folder?repo=&dir=`
//! (a folder's own page: who works there now, who did, its subfolders, what git and the code say of it),
//! `GET /api/away` (what teammates changed of your files while you were away) and `GET /api/theirs?session=` (a
//! teammate's session as this computer holds it: its paths, turn by turn). The rule is `crate::parts`.
//!
//! Only what this computer may show: a teammate's events count where a project both computers are in lists the
//! repository, as for Team (`days.rs`). Nothing here is stored or sent; the index is rebuilt when the log changes.

use super::*;
use crate::parts::{self, DAY_MS, Ev, Index, Live, Near, Sess, WIDE};
use crate::util;
use std::collections::{BTreeMap, HashSet};
use std::sync::{Mutex as StdMutex, OnceLock};

/// A session with no end event counts as running if it said something this recently (as Team's `RUNNING_MS`).
const RUNNING_MS: i64 = 3_600_000;
/// Answers at most, per group (a choice: more than a screen, so "and N more" is said with the true count).
const MAX_FILES: usize = 400;
const MAX_SESSIONS: usize = 80;
const MAX_FOLDERS: usize = 60;
/// Paths in the view's lists for the page's rule, at most.
const MAX_COMMON: usize = 4000;
const MAX_DIRS: usize = 30_000;
/// How long git's answer for a folder is kept (the design: 10 minutes).
const GIT_KEEP_MS: i64 = 600_000;

type Built = (String, i64, i64, Arc<Index>);
static INDEX: OnceLock<StdMutex<Option<Built>>> = OnceLock::new();
type GitKept = HashMap<(String, String), (i64, Value)>;
static GIT: OnceLock<StdMutex<GitKept>> = OnceLock::new();

/// Who runs now: the view's word for a session it shows, else no end, a computer that is on and a recent event.
struct Running {
    me: String,
    now: i64,
    online: HashMap<String, bool>,
    view: HashMap<String, bool>,
}

impl Live for Running {
    fn live(&self, s: &Sess) -> bool {
        if let Some(l) = self.view.get(&s.id) {
            return *l;
        }
        !s.ended
            && (s.origin == self.me || self.online.get(&s.origin).copied().unwrap_or(false))
            && self.now - s.last < RUNNING_MS
    }
}

fn date_or_none(v: Option<i64>) -> Value {
    v.map_or(Value::Null, |t| json!(t))
}

/// A teammate's computer: endpoint, person, machine, online now, last heard of.
type Computer = (String, String, String, bool, Option<i64>);

impl Daemon {
    /// The index of what this person may see, built again when the log changed (or once a minute, for the cut of days).
    fn places_index(&self) -> Result<Arc<Index>> {
        let now = util::now_ms();
        let me = self.key.public().to_string();
        let mark = self.inner.lock().unwrap().store.activity_mark()?;
        let cell = INDEX.get_or_init(|| StdMutex::new(None));
        if let Some((who, m, at, ix)) = cell.lock().unwrap().as_ref()
            && *who == me
            && *m == mark
            && now - *at < 60_000
        {
            return Ok(ix.clone());
        }
        let since = now - i64::from(self.cfg().activity.keep_days) * DAY_MS;
        let (events, full) = {
            let g = self.inner.lock().unwrap();
            // a computer's log is cut at its earliest event once it holds `max_events` of them (as sum.rs says)
            let most = i64::from(self.cfg().activity.max_events);
            (g.store.activity_places(since)?, g.store.activity_floors()?.iter().any(|(_, n, _)| *n >= most))
        };
        let team = self.team_state();
        let scope = team.as_ref().map(|t| t.scope(&self.key.public()));
        let mut evs = Vec::with_capacity(events.len());
        let mut people: HashMap<String, Option<String>> = HashMap::new();
        let mut in_scope: HashMap<(String, Option<String>), bool> = HashMap::new();
        for e in events {
            let person = match people.get(&e.origin) {
                Some(p) => p.clone(),
                None => {
                    let p = if e.origin == me {
                        Some(self.person.clone())
                    } else {
                        e.origin.parse::<iroh::EndpointId>().ok().and_then(|o| {
                            let t = team.as_ref()?;
                            let m = t.member(&o).filter(|m| m.active && t.admitted().contains(&o))?;
                            Some(m.person.clone())
                        })
                    };
                    people.insert(e.origin.clone(), p.clone());
                    p
                }
            };
            let Some(person) = person else { continue };
            // a teammate's: only where a project we are both in lists its repository
            if e.origin != me {
                let key = (e.origin.clone(), e.ev.repo.clone());
                let shared = match in_scope.get(&key) {
                    Some(b) => *b,
                    None => {
                        let b = match (scope.as_ref(), e.origin.parse::<iroh::EndpointId>()) {
                            (Some(sc), Ok(o)) => !sc.shared_names(e.ev.repo.as_deref(), &o).is_empty(),
                            _ => false,
                        };
                        in_scope.insert(key, b);
                        b
                    }
                };
                if !shared {
                    continue;
                }
            }
            let kind = if e.ev.kind == "prompt" || e.ev.kind == "end" { e.ev.kind.clone() } else { "file".to_string() };
            let path = (kind == "file").then(|| e.ev.target.clone()).flatten();
            if kind == "file" && path.is_none() {
                continue;
            }
            evs.push(Ev {
                origin: e.origin,
                session: e.ev.session,
                at: e.ev.at,
                person,
                label: e.ev.label,
                agent: e.ev.agent,
                repo: e.ev.repo.unwrap_or_default(),
                kind,
                path,
            });
        }
        let read = util::now_ms() - now;
        let mut ix = Index::build(&evs);
        ix.full = full;
        let ix = Arc::new(ix);
        let took = util::now_ms() - now;
        if took > 300 {
            super::super::log(&format!(
                "[places] {} events, {} files, {} sessions indexed in {took} ms ({read} ms reading them)",
                evs.len(),
                ix.files.len(),
                ix.sessions.len()
            ));
        }
        *cell.lock().unwrap() = Some((me, mark, now, ix.clone()));
        Ok(ix)
    }

    /// Each teammate computer: (endpoint, person, machine, online, last heard of), cheaply (`machines` also checks keys).
    fn places_computers(&self) -> Vec<Computer> {
        let me = self.key.public();
        let (Some(team), net) = (self.team_state(), self.net()) else { return Vec::new() };
        let remotes = net.as_ref().map(|n| n.remotes()).unwrap_or_default();
        team.active()
            .filter(|m| m.endpoint != me)
            .map(|m| {
                let online = net.as_ref().is_some_and(|n| n.is_online(&m.endpoint));
                let seen = remotes
                    .get(&m.endpoint)
                    .map(|r| r.last_seen)
                    .filter(|t| *t > 0)
                    .or_else(|| self.seen_kept(&m.endpoint));
                (m.endpoint.to_string(), m.person.clone(), m.machine.clone(), online, seen)
            })
            .collect()
    }

    fn places_running(&self, view: &HashMap<String, bool>) -> Running {
        self.places_running_of(view, &self.places_computers())
    }

    fn places_running_of(&self, view: &HashMap<String, bool>, cs: &[Computer]) -> Running {
        Running {
            me: self.key.public().to_string(),
            now: util::now_ms(),
            online: cs.iter().map(|c| (c.0.clone(), c.3)).collect(),
            view: view.clone(),
        }
    }

    /// What this computer holds: from when, and whose computers are away now (with since when it last heard of them).
    fn places_held(&self, ix: &Index) -> Value {
        self.places_held_of(ix, &self.places_computers())
    }

    fn places_held_of(&self, ix: &Index, cs: &[Computer]) -> Value {
        let now = util::now_ms();
        let keep = now - i64::from(self.cfg().activity.keep_days) * DAY_MS;
        // Everything the days kept hold, unless a log was cut; or from when this computer came into the team, if what it
        // holds is no older. Days on which nobody worked are held too: the oldest event alone does not say where holding
        // starts.
        let mine = self.team_state().and_then(|t| t.member(&self.key.public()).map(|m| m.ts)).unwrap_or(keep);
        let oldest = ix.from.unwrap_or(now);
        let from = if ix.full { oldest } else { oldest.min(mine) }.max(keep);
        let away: Vec<Value> = cs
            .iter()
            .filter(|c| !c.3)
            .filter_map(|c| c.4.filter(|t| *t >= keep).map(|t| json!({ "person": c.1, "machine": c.2, "since": t })))
            .collect();
        json!({ "from": from, "away": away })
    }

    /// Adds places to the page's view (`/api/view`): see the module's head, and docs/page.md "Places".
    pub(super) fn places_view(&self, view: &mut Value) {
        if let Err(e) = self.places_view_or(view) {
            super::super::log(&format!("[places] {e:#}"));
        }
    }

    fn places_view_or(&self, view: &mut Value) -> Result<()> {
        let t0 = util::now_ms();
        let ix = self.places_index()?;
        let t1 = util::now_ms();
        let now = util::now_ms();
        let midnight = view.get("since").and_then(Value::as_i64).unwrap_or(now - now.rem_euclid(DAY_MS));
        let me = self.person.clone();
        let Some(list) = view.get("sessions").and_then(Value::as_array) else { return Ok(()) };
        let shown: HashMap<String, bool> = list
            .iter()
            .filter_map(|s| Some((s.get("id")?.as_str()?.to_string(), s.get("end").is_none_or(Value::is_null))))
            .collect();
        let cs = self.places_computers();
        let live = self.places_running_of(&shown, &cs);
        let ta = util::now_ms();
        let mine = ix.memory(&me, now);
        // own files in sweeps (turns over WIDE files) of the days held: said apart, never near
        let mut big: HashSet<u32> = HashSet::new();
        for s in ix.sessions.iter().filter(|s| s.person == me) {
            for t in s.turns.iter().filter(|t| t.files.len() > WIDE && t.at > now - parts::KEEP_DAYS * DAY_MS) {
                big.extend(t.files.iter().map(|f| f.0).filter(|f| !ix.is_shared(*f)));
            }
        }
        let today: Vec<&Sess> = ix.sessions.iter().filter(|s| !live_ended_before(s, &live, midnight)).collect();
        let today_files: HashMap<&str, HashMap<u32, i64>> = today
            .iter()
            .map(|y| {
                let mut o: HashMap<u32, i64> = HashMap::new();
                for t in y.turns.iter().filter(|t| t.files.len() <= WIDE) {
                    for &(f, at) in &t.files {
                        if !ix.is_shared(f) {
                            let e = o.entry(f).or_insert(at);
                            *e = (*e).max(at);
                        }
                    }
                }
                (y.id.as_str(), o)
            })
            .collect();
        let p = |f: u32| ix.path(f).to_string();
        let sessions = view.get_mut("sessions").and_then(Value::as_array_mut).expect("checked above");
        for s in sessions.iter_mut() {
            let Some(id) = s.get("id").and_then(Value::as_str).map(str::to_string) else { continue };
            let Some(x) = ix.get(&id) else { continue };
            let all = x.files();
            s["nfiles9"] = json!(all.len());
            if x.person != me {
                let near = ix.near(&me, x, &mine, midnight, now, &live);
                s["near9"] = match &near {
                    Some(Near::Same(fs)) => {
                        json!({ "kind": "same", "strength": 3, "files": fs.iter().map(|(f, ses, lab, lv, at)| json!({ "path": p(*f), "session": ses, "label": lab, "live": lv, "at": at })).collect::<Vec<_>>() })
                    }
                    Some(Near::Here(d, ses, lab, f, n)) => {
                        json!({ "kind": "here", "strength": 2, "dir": d, "session": ses, "label": lab, "file": p(*f), "n": n })
                    }
                    Some(Near::Lately(fs)) => {
                        json!({ "kind": "lately", "strength": 1, "files": fs.iter().map(|(f, at)| json!({ "path": p(*f), "mine_at": at })).collect::<Vec<_>>() })
                    }
                    None => Value::Null,
                };
                let sweep: Vec<String> = if near.is_some() {
                    Vec::new()
                } else {
                    all.iter().filter(|f| big.contains(f)).map(|f| p(*f)).collect()
                };
                s["near_sweep"] = json!(sweep);
            } else {
                let fs: HashSet<u32> = ix.counted(x).into_iter().collect();
                let every: HashSet<u32> = all.iter().copied().filter(|f| !ix.is_shared(*f)).collect();
                let mut look = Vec::new();
                let mut wide = Vec::new();
                for y in today.iter().filter(|y| y.person != me) {
                    let mut sh: Vec<u32> = ix.counted(y).into_iter().filter(|f| fs.contains(f)).collect();
                    sh.sort_by(|a, b| ix.path(*a).cmp(ix.path(*b)));
                    let lv = live.live(y);
                    if !sh.is_empty() {
                        look.push(json!({ "session": y.id, "person": y.person, "label": y.label, "live": lv, "files": sh.iter().map(|f| p(*f)).collect::<Vec<_>>() }));
                    }
                    let shs: HashSet<u32> = sh.iter().copied().collect();
                    let rest: Vec<u32> =
                        y.files().into_iter().filter(|f| every.contains(f) && !shs.contains(f)).collect();
                    let rests: HashSet<u32> = rest.iter().copied().collect();
                    if !rest.is_empty() {
                        let turn = y
                            .turns
                            .iter()
                            .filter(|t| t.files.iter().any(|f| rests.contains(&f.0)))
                            .map(|t| t.files.len())
                            .max()
                            .unwrap_or(0);
                        wide.push(json!({ "session": y.id, "person": y.person, "label": y.label, "live": lv, "files": rest.iter().map(|f| p(*f)).collect::<Vec<_>>(), "turn": turn }));
                    }
                }
                s["look9"] = json!(look);
                s["lookWide9"] = json!(wide);
            }
            // two people's sessions of today that changed one same file (turns of WIDE files or fewer on both sides)
            if let Some(a) = today_files.get(id.as_str()) {
                let mut meet = Vec::new();
                for y in today.iter().filter(|y| y.person != x.person) {
                    let b = &today_files[y.id.as_str()];
                    let mut fs: Vec<u32> = a.keys().filter(|f| b.contains_key(f)).copied().collect();
                    if fs.is_empty() {
                        continue;
                    }
                    fs.sort_by(|q, r| ix.path(*q).cmp(ix.path(*r)));
                    let at = fs.iter().map(|f| a[f].max(b[f])).max().unwrap_or(0);
                    let end = (!live.live(y)).then_some(y.last);
                    meet.push(json!({ "session": y.id, "person": y.person, "label": y.label, "live": live.live(y), "end": end, "files": fs.iter().map(|f| p(*f)).collect::<Vec<_>>(), "at": at }));
                }
                s["meet9"] = json!(meet);
            }
        }
        let tb = util::now_ms();
        // the view's own: busy per project, what is held, your files, the page's lists for its rule
        let projects: Vec<(String, Vec<String>)> = view
            .get("projects")
            .and_then(Value::as_array)
            .map(|ps| {
                ps.iter()
                    .filter_map(|p| {
                        Some((
                            p.get("name")?.as_str()?.to_string(),
                            p.get("repos")
                                .and_then(Value::as_array)
                                .map(|r| r.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
                                .unwrap_or_default(),
                        ))
                    })
                    .collect()
            })
            .unwrap_or_default();
        let mut busy_p = serde_json::Map::new();
        for (name, repos) in &projects {
            busy_p.insert(name.clone(), json!(self.places_busy(&ix, &me, repos, now)));
        }
        let any = busy_p.values().any(|v| v.as_bool() == Some(true));
        view["busy"] = json!({ "on": any, "first": false, "projects": busy_p });
        let tc = util::now_ms();
        view["held"] = self.places_held_of(&ix, &cs);
        view["memory"] = json!(mine.len());
        let own: Vec<&Sess> = ix.sessions.iter().filter(|s| s.person == me).collect();
        view["me_since"] = json!(own.iter().map(|s| s.start).min());
        view["mylive"] = json!(own.iter().any(|s| live.live(s)));
        let mut common: Vec<String> = ix.common.iter().map(|f| p(*f)).collect();
        common.sort();
        common.truncate(MAX_COMMON);
        view["common9"] = json!(common);
        let td = util::now_ms();
        let mut dirs = ix.dirs();
        dirs.truncate(MAX_DIRS);
        view["dirs9"] = json!(dirs);
        let t2 = util::now_ms();
        if t2 - t0 > 300 {
            super::super::log(&format!(
                "[places] view: index {} ms, who runs {} ms, sessions {} ms, busy {} ms, held {} ms, dirs {} ms",
                t1 - t0,
                ta - t1,
                tb - ta,
                tc - tb,
                td - tc,
                t2 - td
            ));
        }
        Ok(())
    }

    /// Busy: 3 or more other people had a session in one of the project's repositories on one day of the days held.
    fn places_busy(&self, ix: &Index, me: &str, repos: &[String], now: i64) -> bool {
        let mut by_day: HashMap<i64, HashSet<&str>> = HashMap::new();
        for s in ix.sessions.iter().filter(|s| s.person != me && (repos.is_empty() || repos.contains(&s.repo))) {
            if s.start >= now - parts::KEEP_DAYS * DAY_MS {
                by_day.entry(s.start.div_euclid(DAY_MS)).or_default().insert(&s.person);
            }
        }
        by_day.values().any(|p| p.len() >= 3)
    }

    /// `GET /api/find?q=`.
    pub(super) fn page_find(&self, q: &str) -> Result<Value> {
        let ix = self.places_index()?;
        let q = q.trim();
        let held = self.places_held(&ix);
        if q.chars().count() < 2 {
            return Ok(json!({ "folders": [], "files": [], "sessions": [], "people": [], "held": held }));
        }
        let (folders, files, hits) = ix.find(q);
        let mut by_word: Vec<(String, Vec<Value>)> = Vec::new();
        for (repo, dir) in folders.iter().take(MAX_FOLDERS) {
            let w = dir.rsplit('/').next().unwrap_or(dir).to_string();
            let n = ix.files.iter().filter(|(r, p)| r == repo && parts::under(p, dir)).count();
            let item = json!({ "repo": repo, "dir": dir, "n": n });
            match by_word.iter_mut().find(|(x, _)| *x == w) {
                Some((_, v)) => v.push(item),
                None => by_word.push((w, vec![item])),
            }
        }
        // each file with the latest session that changed it
        let mut latest: HashMap<u32, (i64, &Sess)> = HashMap::new();
        for s in &ix.sessions {
            for t in &s.turns {
                for &(f, at) in &t.files {
                    if latest.get(&f).is_none_or(|(a, _)| at > *a) {
                        latest.insert(f, (at, s));
                    }
                }
            }
        }
        let mut fl: Vec<Value> = files
            .iter()
            .map(|f| {
                let (repo, path) = &ix.files[*f as usize];
                let (at, s) = latest.get(f).map(|(a, s)| (Some(*a), Some(*s))).unwrap_or((None, None));
                json!({ "repo": repo, "path": path, "at": date_or_none(at), "session": s.map(|s| s.id.clone()), "label": s.map(|s| s.label.clone()), "who": s.map(|s| s.person.clone()) })
            })
            .collect();
        fl.sort_by_key(|v| -v["at"].as_i64().unwrap_or(0));
        let files_n = fl.len();
        fl.truncate(MAX_FILES);
        let qw = parts::words(q);
        let live = self.places_running(&HashMap::new());
        let mut ss: Vec<(i64, Value)> = ix
            .sessions
            .iter()
            .filter_map(|s| {
                let by_name = Index::path_hits(&qw, &s.label);
                let all = s.files();
                let hit: Vec<u32> = all.iter().copied().filter(|f| hits[*f as usize]).collect();
                (by_name || !hit.is_empty()).then(|| {
                    let end = (!live.live(s)).then_some(s.last);
                    (s.start, json!({ "id": s.id, "label": s.label, "who": s.person, "agent": s.agent, "repo": s.repo, "start": s.start, "end": end, "byName": by_name, "n": hit.len(), "nfiles": all.len(), "file": hit.first().map(|f| ix.path(*f)) }))
                })
            })
            .collect();
        ss.sort_by_key(|(t, _)| -t);
        let sessions_n = ss.len();
        let lq = q.to_lowercase();
        let mut people: Vec<String> =
            ix.sessions.iter().map(|s| s.person.clone()).filter(|p| p.to_lowercase().starts_with(&lq)).collect();
        people.sort();
        people.dedup();
        Ok(json!({
            "folders": by_word.into_iter().map(|(w, f)| json!({ "word": w, "folders": f })).collect::<Vec<_>>(),
            "folders_n": folders.len(),
            "files": fl,
            "files_n": files_n,
            "sessions": ss.into_iter().take(MAX_SESSIONS).map(|x| x.1).collect::<Vec<_>>(),
            "sessions_n": sessions_n,
            "people": people,
            "held": held,
        }))
    }

    /// `GET /api/folder?repo=&dir=`: a folder's own page. "Here" counts the files near counts (turns of WIDE files or
    /// fewer, no common ground), so the page and the day never disagree about who works in it.
    pub(super) async fn page_folder_place(&self, repo: &str, dir: &str, since: Option<i64>) -> Result<Value> {
        let ix = self.places_index()?;
        let now = util::now_ms();
        let midnight = since.unwrap_or(now - now.rem_euclid(DAY_MS));
        let me = self.person.clone();
        let live = self.places_running(&HashMap::new());
        let dir = dir.trim_matches('/');
        let inside = |f: u32| ix.repo(f) == repo && parts::under(ix.path(f), dir);
        let day: Vec<&Sess> =
            ix.sessions.iter().filter(|s| s.repo == repo && !live_ended_before(s, &live, midnight)).collect();
        let mut today = Vec::new();
        let mut swept = Vec::new();
        for s in &day {
            let here: Vec<u32> = ix.counted(s).into_iter().filter(|f| inside(*f)).collect();
            let all = s.files().into_iter().filter(|f| inside(*f)).count();
            if !here.is_empty() {
                today.push(json!({ "id": s.id, "who": s.person, "label": s.label, "agent": s.agent, "start": s.start, "end": (!live.live(s)).then_some(s.last), "live": live.live(s), "here": here.iter().map(|f| ix.path(*f)).collect::<Vec<_>>(), "all": all }));
            } else if all > 0 {
                swept.push(json!({ "id": s.id, "who": s.person, "label": s.label, "n": all }));
            }
        }
        // a sweep through here (over WIDE files, fewer than a tenth of them here) does not make its person one who knows it
        let sweep_here = |s: &Sess| {
            let all = s.files();
            all.len() > WIDE && all.iter().filter(|f| inside(**f)).count() * 10 < all.len()
        };
        let mut latest: HashMap<String, Value> = HashMap::new();
        let mut nses: HashMap<String, usize> = HashMap::new();
        for s in ix.sessions.iter().filter(|s| s.repo == repo && s.person != me && !sweep_here(s)) {
            let mut hit = false;
            for t in s.turns.iter().filter(|t| t.files.len() <= WIDE) {
                let fs: Vec<&(u32, i64)> =
                    t.files.iter().filter(|f| inside(f.0) && parts::shared(ix.path(f.0)).is_empty()).collect();
                let Some(&&(f, at)) = fs.iter().max_by_key(|f| f.1) else { continue };
                hit = true;
                if latest.get(&s.person).is_none_or(|e| e["at"].as_i64().unwrap_or(0) < at) {
                    latest.insert(s.person.clone(), json!({ "who": s.person, "at": at, "session": s.id, "label": s.label, "file": ix.path(f), "live": live.live(s) }));
                }
            }
            if hit {
                *nses.entry(s.person.clone()).or_default() += 1;
            }
        }
        let mut lately: Vec<Value> = latest
            .into_values()
            .map(|mut e| {
                e["n"] = json!(nses.get(e["who"].as_str().unwrap_or("")).copied().unwrap_or(1));
                e
            })
            .collect();
        lately.sort_by_key(|e| -e["at"].as_i64().unwrap_or(0));
        // before today: every session of the days held that changed files here, yours and teammates', latest first
        let mut past: Vec<(i64, Value)> = ix
            .sessions
            .iter()
            .filter(|s| s.repo == repo && s.last < midnight && !live.live(s))
            .filter_map(|s| {
                let all = s.files();
                let n = all.iter().filter(|f| inside(**f)).count();
                (n > 0).then(|| (s.last, json!({ "id": s.id, "who": s.person, "label": s.label, "start": s.start, "end": s.last, "n": n, "nf": all.len(), "sweep": all.len() > WIDE && n * 10 < all.len() })))
            })
            .collect();
        past.sort_by_key(|x| -x.0);
        // the way down: the folders right under this one, each with how many files changed there and by whom
        let mut kids: BTreeMap<String, (usize, HashSet<String>, i64)> = BTreeMap::new();
        let mut own_files = 0;
        for s in ix.sessions.iter().filter(|s| s.repo == repo) {
            for t in &s.turns {
                for &(f, at) in &t.files {
                    if !inside(f) {
                        continue;
                    }
                    let rest = if dir.is_empty() { ix.path(f) } else { &ix.path(f)[dir.len() + 1..] };
                    match rest.split_once('/') {
                        Some((k, _)) => {
                            let e = kids.entry(k.to_string()).or_default();
                            e.1.insert(s.person.clone());
                            e.2 = e.2.max(at);
                        }
                        None => own_files += 1,
                    }
                }
            }
        }
        let mut kid_files: HashMap<String, HashSet<u32>> = HashMap::new();
        for f in 0..ix.files.len() as u32 {
            if inside(f) {
                let rest = if dir.is_empty() { ix.path(f) } else { &ix.path(f)[dir.len() + 1..] };
                if let Some((k, _)) = rest.split_once('/') {
                    kid_files.entry(k.to_string()).or_default().insert(f);
                }
            }
        }
        for (k, e) in kids.iter_mut() {
            e.0 = kid_files.get(k).map_or(0, HashSet::len);
        }
        let n_files = (0..ix.files.len() as u32).filter(|f| inside(*f)).count();
        let checkout = self.places_checkout(repo);
        let (git, owners, docs, exists) = match &checkout {
            Some(root) => {
                let git = self.places_git(repo, root, dir).await;
                let owners = codeowners(root, dir);
                let docs: Vec<String> = ["CLAUDE.md", "AGENTS.md", "README.md"]
                    .iter()
                    .map(|b| if dir.is_empty() { (*b).to_string() } else { format!("{dir}/{b}") })
                    .filter(|p| root.join(p).is_file())
                    .collect();
                (git, owners, docs, Some(dir.is_empty() || root.join(dir).is_dir()))
            }
            None => (Value::Null, Value::Null, Vec::new(), None),
        };
        let away = self.places_away_in(&ix, &me, midnight, Some((repo, dir)));
        Ok(json!({
            "repo": repo,
            "dir": dir,
            "wide": ix.wide(repo, dir),
            "n": n_files,
            "today": today,
            "swept": swept,
            "past": past.into_iter().map(|x| x.1).collect::<Vec<_>>(),
            "lately": lately,
            "kids": kids.into_iter().map(|(k, (n, p, at))| { let mut p: Vec<String> = p.into_iter().collect(); p.sort(); json!({ "dir": if dir.is_empty() { k } else { format!("{dir}/{k}") }, "n": n, "who": p, "at": at }) }).collect::<Vec<_>>(),
            "files_here": own_files,
            "git": git,
            "owners": owners,
            "docs": docs,
            "checkout": checkout.is_some(),
            "exists": exists,
            "held": self.places_held(&ix),
            "away": away,
        }))
    }

    /// A checkout of `repo` on this computer: the top of the git folder one of this person's own sessions ran in.
    fn places_checkout(&self, repo: &str) -> Option<std::path::PathBuf> {
        let me = self.key.public().to_string();
        let since = util::now_ms() - 90 * DAY_MS;
        let rows = self.inner.lock().unwrap().store.activity_starts_by_folder(&me, since).ok()?;
        rows.into_iter().rev().filter(|r| r.1.as_deref() == Some(repo)).find_map(|r| {
            let out =
                std::process::Command::new("git").args(["-C", &r.0, "rev-parse", "--show-toplevel"]).output().ok()?;
            out.status.success().then(|| std::path::PathBuf::from(String::from_utf8_lossy(&out.stdout).trim()))
        })
    }

    /// Whom git names for a folder: others with 2 or more changes there in 90 days, the latest first, at most 4, bots
    /// left out, never a count shown; a git name a teammate's Huddle name matches is said by that name.
    async fn places_git(&self, repo: &str, root: &std::path::Path, dir: &str) -> Value {
        let now = util::now_ms();
        let key = (repo.to_string(), dir.to_string());
        let cell = GIT.get_or_init(|| StdMutex::new(HashMap::new()));
        if let Some((at, v)) = cell.lock().unwrap().get(&key)
            && now - at < GIT_KEEP_MS
        {
            return v.clone();
        }
        let root = root.to_path_buf();
        let d = if dir.is_empty() { ".".to_string() } else { dir.to_string() };
        let run = tokio::task::spawn_blocking(move || {
            let mine = std::process::Command::new("git")
                .arg("-C")
                .arg(&root)
                .args(["config", "user.email"])
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .unwrap_or_default();
            let log = std::process::Command::new("git")
                .arg("-C")
                .arg(&root)
                .args(["log", "--since=90.days", "--format=%an%x00%ae%x00%at", "--", &d])
                .output()
                .ok()?;
            Some((mine, String::from_utf8_lossy(&log.stdout).to_string()))
        });
        let Ok(Ok(Some((mine, log)))) = tokio::time::timeout(Duration::from_secs(5), run).await else {
            return Value::Null;
        };
        let people: Vec<String> = self.team_state().map(|t| t.people()).unwrap_or_default();
        let mut seen: HashMap<String, (usize, i64, String)> = HashMap::new();
        for l in log.lines() {
            let mut it = l.split('\0');
            let (Some(name), Some(mail), Some(at)) =
                (it.next(), it.next(), it.next().and_then(|t| t.parse::<i64>().ok()))
            else {
                continue;
            };
            if (!mine.is_empty() && mail == mine) || name.contains("[bot]") || mail.contains("bot@") {
                continue;
            }
            let e = seen.entry(name.to_string()).or_insert((0, 0, mail.to_string()));
            e.0 += 1;
            e.1 = e.1.max(at * 1000);
        }
        let mut regs: Vec<(String, usize, i64)> =
            seen.into_iter().filter(|(_, e)| e.0 >= 2).map(|(n, e)| (n, e.0, e.1)).collect();
        regs.sort_by_key(|r| -r.2);
        let v = json!(
            regs.into_iter()
                .take(4)
                .map(|(who, n, last)| {
                    let low = who.to_lowercase();
                    let first = low.split_whitespace().next().unwrap_or("").to_string();
                    let person = people.iter().find(|p| p.to_lowercase() == low || p.to_lowercase() == first).cloned();
                    json!({ "who": who, "last": last, "n": n, "person": person })
                })
                .collect::<Vec<_>>()
        );
        cell.lock().unwrap().insert(key, (now, v.clone()));
        v
    }

    /// `GET /api/away`.
    pub(super) fn page_away(&self, since: Option<i64>) -> Result<Value> {
        let ix = self.places_index()?;
        let now = util::now_ms();
        let midnight = since.unwrap_or(now - now.rem_euclid(DAY_MS));
        Ok(json!({ "away": self.places_away_in(&ix, &self.person, midnight, None) }))
    }

    /// Since your last session ended, when that was a day or more before today: the teammates' sessions that changed
    /// your files of the 14 days before you left (turns of WIDE files or fewer, no common ground), in `place` if given.
    fn places_away_in(&self, ix: &Index, me: &str, midnight: i64, place: Option<(&str, &str)>) -> Value {
        let own: Vec<&Sess> = ix.sessions.iter().filter(|s| s.person == me && s.start < midnight).collect();
        if own.is_empty() || ix.sessions.iter().any(|s| s.person == me && s.start >= midnight) {
            return Value::Null;
        }
        let last = own.iter().map(|s| s.last).max().unwrap_or(0);
        if last > midnight - DAY_MS {
            return Value::Null;
        }
        let mine = ix.memory(me, last);
        let inplace = |f: u32| place.is_none_or(|(r, d)| ix.repo(f) == r && parts::under(ix.path(f), d));
        let mut by_f: HashMap<u32, Value> = HashMap::new();
        let mut who_f: HashMap<u32, HashSet<String>> = HashMap::new();
        let mut every = Vec::new();
        let mut seen = HashSet::new();
        let mut skipped: HashSet<u32> = HashSet::new();
        for s in ix.sessions.iter().filter(|s| s.person != me) {
            let nf = s.files().len();
            for t in s.turns.iter() {
                for &(f, at) in t.files.iter().filter(|f| f.1 >= last && inplace(f.0)) {
                    if !mine.contains_key(&f) {
                        continue;
                    }
                    if t.files.len() > WIDE || ix.is_shared(f) {
                        skipped.insert(f);
                        continue;
                    }
                    let h = json!({ "path": ix.path(f), "who": s.person, "at": at, "session": s.id, "label": s.label, "start": s.start, "end": s.last, "nfiles": nf });
                    if by_f.get(&f).is_none_or(|o| o["at"].as_i64().unwrap_or(0) < at) {
                        by_f.insert(f, h.clone());
                    }
                    who_f.entry(f).or_default().insert(s.person.clone());
                    if seen.insert((s.id.clone(), f)) {
                        every.push(h);
                    }
                }
            }
        }
        for f in by_f.keys() {
            skipped.remove(f);
        }
        let mut files: Vec<Value> = by_f
            .into_iter()
            .map(|(f, mut h)| {
                let mut w: Vec<String> = who_f.remove(&f).unwrap_or_default().into_iter().collect();
                w.sort();
                h["everyone"] = json!(w);
                h
            })
            .collect();
        files.sort_by_key(|h| -h["at"].as_i64().unwrap_or(0));
        json!({ "since": last, "files": files, "all": every, "skipped": skipped.len(), "held": self.places_held(ix) })
    }

    /// `GET /api/theirs?session=`: a session as this computer holds it, with its paths turn by turn, and Look first by
    /// the rule the owner's Session uses (other people's sessions of today that changed one of its counted files).
    pub(super) fn page_theirs(&self, id: &str, since: Option<i64>) -> Result<Value> {
        let ix = self.places_index()?;
        let now = util::now_ms();
        let midnight = since.unwrap_or(now - now.rem_euclid(DAY_MS));
        let Some(s) = ix.get(id) else { return Ok(json!({ "error": "This computer holds nothing of that session." })) };
        let live = self.places_running(&HashMap::new());
        let fs: HashSet<u32> = ix.counted(s).into_iter().collect();
        let mut look: Vec<(bool, usize, Value)> = ix
            .sessions
            .iter()
            .filter(|y| y.person != s.person && !live_ended_before(y, &live, midnight))
            .filter_map(|y| {
                let mut sh: Vec<&str> = ix.counted(y).into_iter().filter(|f| fs.contains(f)).map(|f| ix.path(f)).collect();
                sh.sort();
                (!sh.is_empty()).then(|| (y.person == self.person, sh.len(), json!({ "session": y.id, "person": y.person, "label": y.label, "live": live.live(y), "files": sh })))
            })
            .collect();
        look.sort_by_key(|x| (!x.0, std::cmp::Reverse(x.1)));
        Ok(json!({
            "id": s.id, "label": s.label, "who": s.person, "agent": s.agent, "repo": s.repo, "start": s.start,
            "end": (!live.live(s)).then_some(s.last),
            "turns": s.turns.iter().filter(|t| !t.files.is_empty()).map(|t| json!({ "at": t.at, "files": t.files.iter().map(|f| ix.path(f.0)).collect::<Vec<_>>(), "ats": t.files.iter().map(|f| f.1).collect::<Vec<_>>(), "last": t.files.iter().map(|f| f.1).max() })).collect::<Vec<_>>(),
            "look": look.into_iter().map(|x| x.2).collect::<Vec<_>>(),
        }))
    }
}

/// Whether a session ended before `midnight` (so it is not one of today's).
fn live_ended_before(s: &Sess, live: &Running, midnight: i64) -> bool {
    !live.live(s) && s.last < midnight
}

/// The last CODEOWNERS rule that matches a folder, as its owners ("@acme/identity-team"), or null.
fn codeowners(root: &std::path::Path, dir: &str) -> Value {
    let text = [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"]
        .iter()
        .find_map(|p| std::fs::read_to_string(root.join(p)).ok());
    let Some(text) = text else { return Value::Null };
    let probe = format!("/{dir}/");
    let mut found = Value::Null;
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut it = line.split_whitespace();
        let Some(pat) = it.next() else { continue };
        let owners: Vec<&str> = it.collect();
        if owners.is_empty() || pat.contains('*') && pat != "*" {
            continue;
        }
        let ok = if pat == "*" {
            true
        } else {
            let p = if pat.starts_with('/') { pat.to_string() } else { format!("/{pat}") };
            let p = if p.ends_with('/') { p } else { format!("{p}/") };
            if pat.starts_with('/') { probe.starts_with(&p) } else { probe.contains(&p) }
        };
        if ok {
            found = json!(owners.join(" "));
        }
    }
    found
}
