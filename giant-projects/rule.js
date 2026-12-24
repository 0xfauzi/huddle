// Huddle: where work is, said with the code's own folders.
//
// Plain JavaScript for the page (no imports, no DOM, no clock of its own). Nothing here is stored or sent, and it
// reads no history it is not given: the same paths give the same answer on every computer, so a folder named on one
// screen means the same folder on every other. There are no parts to agree on; the rule only decides how much of a
// path to say and which rows to open.
//
// Exports (window.HUD.where in the page, module.exports in node; HUD.nav.place already names screens):
//   shared(path)            -> '' or why the file is common ground: 'top', 'ci', 'translations', 'generated', 'manifest'
//   folder(path)            -> the folder a file is in ('' for the top of the repository)
//   say(folder, repo)       -> the words for a folder: 'services/identity/', '.../token/handler/', 'the top of acme/web'
//   memory(turns, now)      -> your files: what your turns changed in 14 days, without common ground and without wide turns
//   near(theirFiles, mine)  -> the files of a teammate's session that are in your memory (empty: not near)
//   rows(files, max)        -> folder rows for a session (max 12), a turn (max 8) or a list of your files (max 8)
//   find(query, entries)    -> folders and files whose words hold every word of the query
//   regulars(log, me, now)  -> whom git names for a folder: others with 2 or more changes there in 90 days, newest first
//   busy(days, state, today)-> whether this project folds what is not near you, with its memory of when it last was busy
(function (root) {
  'use strict';
  const DAY = 86400000;
  const KEEP_DAYS = 14;          // activity.keep_days: what "your files" can mean
  const WIDE = 40;               // a turn that changed more files than this is a sweep: it makes no "your files"
  const SHARED_DIRS = new Set(['.github', '.gitlab', '.circleci', '.buildkite', 'locale', 'locales', 'i18n',
    'translations', 'generated', '__generated__', 'vendor', 'node_modules', '__snapshots__']);
  const MANIFEST = /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|pyproject\.toml|setup\.cfg|uv\.lock|poetry\.lock|Cargo\.toml|Cargo\.lock|go\.mod|go\.sum|CHANGELOG[^/]*|CODEOWNERS|OWNERS)$/;
  const TEST_DIRS = new Set(['test', 'tests', '__tests__', 'spec', 'specs', 'testing']);
  // Names that mean nothing alone: never joined with tests of the same name.
  const GENERIC = new Set(['utils', 'util', 'common', 'helpers', 'helper', 'types', 'api', 'models', 'model', 'config',
    'docs', 'core', 'lib', 'src', 'web', 'app', 'client', 'server', 'index', 'base', 'shared', 'internal', 'misc',
    'tools', 'test', 'tests', 'unit', 'integration', 'e2e', 'components', 'views', 'pages', 'services', 'store']);

  // Common ground: files that nearly every change touches. They make nobody near anybody (two people who both bump
  // package.json are not working on one thing); a same file there is still drawn by the overlap, as today.
  // Round 3: a file that three or more people changed in the 14 days held is common ground too (oxlint-suppressions.json,
  // knip.config.ts): it says nothing about who works on what. Set once a load, from what this computer holds.
  let COMMON = new Set();
  function setCommon(set) { COMMON = new Set(set || []); }
  function shared(path) {
    if (COMMON.has(path)) return 'common';
    const seg = path.split('/');
    const name = seg[seg.length - 1];
    if (seg.length === 1) return MANIFEST.test(name) ? 'manifest' : 'top';
    for (const s of seg.slice(0, -1)) {
      const l = s.toLowerCase();
      if (l === '.github' || l === '.gitlab' || l === '.circleci' || l === '.buildkite') return 'ci';
      if (l === 'locale' || l === 'locales' || l === 'i18n' || l === 'translations') return 'translations';
      if (SHARED_DIRS.has(l)) return 'generated';
    }
    if (MANIFEST.test(name) || /\.snap$/.test(name)) return 'manifest';
    return '';
  }

  function folder(path) {
    const i = path.lastIndexOf('/');
    return i < 0 ? '' : path.slice(0, i);
  }

  // The words for a folder: whole when it is one or two deep, else its last two folders after '.../'. The whole path
  // stands in the title (hover) and on the place's own page, so the short words never hide which folder it is.
  // Round 4 (LEAD3 10): never cut so that two folders read the same. When the last two names of a folder are also the
  // last two of another folder this computer holds (.../api/endpoints/ in src/sentry/ and in src/sentry/integrations/),
  // it says one more name, until it is the only one.
  let SUFFIX = null;
  function setDirs(paths) {
    SUFFIX = new Map();
    const dirs = new Set();
    for (const p of paths || []) {
      const seg = p.split('/');
      for (let i = 1; i < seg.length; i++) dirs.add(seg.slice(0, i).join('/'));
    }
    for (const d of dirs) {
      const seg = d.split('/');
      for (let k = 1; k <= seg.length; k++) {
        const key = seg.slice(-k).join('/');
        SUFFIX.set(key, (SUFFIX.get(key) || 0) + 1);
      }
    }
  }
  function say(dir, repo) {
    if (!dir) return repo ? `the top of ${repo}` : 'the top';
    const seg = dir.split('/');
    if (seg.length <= 2) return dir + '/';
    let k = 2;
    while (k < seg.length && SUFFIX && (SUFFIX.get(seg.slice(-k).join('/')) || 0) > 1) k++;
    return k >= seg.length ? dir + '/' : '.../' + seg.slice(-k).join('/') + '/';
  }

  // turns: [{at, files: [path]}] of your own sessions (history and your own events, both on this computer).
  function memory(turns, now) {
    const mine = new Set();
    for (const t of turns) {
      if (t.at < now - KEEP_DAYS * DAY || t.at > now) continue;
      const files = t.files.filter((f) => !shared(f));
      if (files.length > WIDE) continue;
      for (const f of files) mine.add(f);
    }
    return mine;
  }

  // A teammate's session of today is near you when it changed a file you changed in 14 days. Nothing else makes it
  // near: not a folder, not a word, not a time. (Measured: a folder rule doubles the rows and adds few warnings.)
  function near(theirFiles, mine) {
    const out = [];
    for (const f of new Set(theirFiles)) if (mine.has(f) && !shared(f)) out.push(f);
    return out.sort();
  }

  const base = (f) => f.slice(f.lastIndexOf('/') + 1);
  const stem = (s) => s.toLowerCase().replace(/-/g, '_').replace(/^test_|_test$|_tests$|\.test$|\.spec$/g, '');

  // files: [path] or [{path, at}] (at: when it was first changed here, to order rows as the work went).
  // Returns {rows, shared, sweep}. rows: [{dir, words, files, n, first, tests}], at most `max`, in the order the work
  // first reached them (so a growing session adds rows at the end and never reorders). A row that holds the rest of a
  // folder too wide to open whole says so: {rest: k} folders.
  function rows(input, max) {
    const items = input.map((x) => (typeof x === 'string' ? { path: x, at: 0 } : x));
    const common = items.filter((x) => shared(x.path));
    let work = items.filter((x) => !shared(x.path));
    // A sweep: one file name in 10 or more folders, and a quarter of the work or more. Said as one row.
    let sweep = null;
    const byName = new Map();
    for (const x of work) {
      const k = base(x.path);
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(x);
    }
    for (const [name, xs] of byName) {
      const dirs = new Set(xs.map((x) => folder(x.path)));
      if (dirs.size >= 10 && xs.length * 4 >= work.length && (!sweep || xs.length > sweep.files.length)) {
        sweep = { name, files: xs, folders: dirs.size };
      }
    }
    if (sweep) work = work.filter((x) => base(x.path) !== sweep.name);
    // The tree of what changed.
    const kids = new Map();
    const count = new Map();
    const direct = new Map();
    const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    for (const x of work) {
      const seg = x.path.split('/');
      let d = '';
      add(count, '', 1);
      for (let i = 0; i < seg.length - 1; i++) {
        const c = d ? d + '/' + seg[i] : seg[i];
        if (!kids.has(d)) kids.set(d, new Set());
        kids.get(d).add(c);
        add(count, c, 1);
        d = c;
      }
      add(direct, d, 1);
    }
    const sub = (d) => [...(kids.get(d) || [])];
    // A folder whose only content is one folder is said by the deepest such folder.
    const deep = (d) => {
      while (!direct.get(d) && sub(d).length === 1) d = sub(d)[0];
      return d;
    };
    let open = [{ dir: deep(''), own: false }];
    const opened = new Set();
    for (;;) {
      const can = open.filter((r) => !r.own && !r.rest && sub(r.dir).length && !opened.has(r.dir));
      if (!can.length) break;
      const r = can.reduce((a, b) => (count.get(b.dir) > count.get(a.dir) ? b : a));
      const children = sub(r.dir).map(deep).sort((a, b) => count.get(b) - count.get(a));
      const here = direct.get(r.dir) ? 1 : 0;
      const room = max - (open.length - 1);
      if (children.length + here <= room) {
        opened.add(r.dir);
        open = open.filter((x) => x !== r);
        for (const c of children) open.push({ dir: c, own: false });
        if (here) open.push({ dir: r.dir, own: true });
      } else if (room >= 3) {
        // Too wide to open whole: its largest folders become rows, the rest stays one row.
        opened.add(r.dir);
        open = open.filter((x) => x !== r);
        const take = room - 1 - here;
        for (const c of children.slice(0, take)) open.push({ dir: c, own: false });
        if (here) open.push({ dir: r.dir, own: true });
        open.push({ dir: r.dir, rest: children.length - take, restOf: children.slice(take) });
        break;
      } else break;
    }
    // Each file to the deepest row that holds it.
    const holder = (p) => {
      let best = null;
      for (const r of open) {
        if (r.rest) {
          if (r.restOf.some((c) => p.startsWith(c + '/'))) return r;
          continue;
        }
        const inIt = r.own ? folder(p) === r.dir : r.dir === '' || p.startsWith(r.dir + '/');
        if (inIt && (!best || r.dir.length > best.dir.length || (best.own === false && r.own))) best = r;
      }
      return best;
    };
    const out = new Map();
    for (const x of work) {
      const r = holder(x.path);
      if (!out.has(r)) out.set(r, { dir: r.dir, own: !!r.own, rest: r.rest || 0, files: [], first: Infinity });
      const o = out.get(r);
      o.files.push(x.path);
      o.first = Math.min(o.first, x.at || 0);
    }
    let list = [...out.values()];
    // Code and its tests of one name in one view are one row ("zwave_js, with its tests"), when exactly one code row
  // has that name and the name says something alone.
    const last = (d) => stem(d.split('/').pop() || '');
    const isTest = (d) => d.split('/').some((s) => TEST_DIRS.has(s.toLowerCase()));
    for (const t of list.filter((r) => isTest(r.dir) && !r.rest)) {
      const name = last(t.dir);
      if (!name || GENERIC.has(name)) continue;
      const codes = list.filter((r) => r !== t && !r.rest && !isTest(r.dir) && last(r.dir) === name);
      const code = codes.length === 1 ? codes[0] : null;
      if (code) {
        code.files.push(...t.files);
        code.tests = t.files.length;
        code.first = Math.min(code.first, t.first);
        list = list.filter((r) => r !== t);
      }
    }
    for (const r of list) {
      r.n = r.files.length;
      r.words = r.rest ? `${r.rest} more folders in ${say(r.dir)}` : (r.own ? say(r.dir) + ' itself' : say(r.dir)) + (r.tests ? ', with its tests' : '');
    }
    list.sort((a, b) => a.first - b.first || b.n - a.n || (a.dir < b.dir ? -1 : 1));
    return { rows: list, shared: common.map((x) => x.path), sweep };
  }

  // Words of a name: camelCase, snake_case, kebab-case and dots split, lower case.
  function words(s) {
    return s
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .split(/[^A-Za-z0-9]+/)
      .filter(Boolean)
      .map((w) => w.toLowerCase());
  }

  // entries: [{repo, path}] that this computer holds (teammates' events, your history, your checkouts' files).
  // A folder answers when the words of one of its own names hold every word of the query in order, as a run
  // ("issue details" finds issueDetails); a file when its name does. Every folder of that name answers, in every
  // repository, each said with its path: "identity" is services/identity/ and tests/identity/, shown as two.
  function find(query, entries) {
    const q = words(query);
    if (!q.length) return { folders: [], files: [] };
    const run = (ws) => {
      for (let i = 0; i + q.length <= ws.length; i++) if (q.every((w, j) => ws[i + j].startsWith(w))) return true;
      return false;
    };
    const folders = new Map();
    const files = new Map();
    for (const e of entries) {
      const seg = e.path.split('/');
      for (let i = 0; i < seg.length - 1; i++) {
        if (run(words(seg[i]))) {
          const d = seg.slice(0, i + 1).join('/');
          folders.set(e.repo + '\0' + d, { repo: e.repo, dir: d });
        }
      }
      if (run(words(seg[seg.length - 1]))) files.set(e.repo + '\0' + e.path, { repo: e.repo, path: e.path });
    }
    // A folder inside another answer is said by the outer one.
    const fl = [...folders.values()].filter(
      (f) => ![...folders.values()].some((g) => g !== f && g.repo === f.repo && f.dir.startsWith(g.dir + '/')),
    );
    const order = (a, b) => (a.repo + a.dir < b.repo + b.dir ? -1 : 1);
    return { folders: fl.sort(order), files: [...files.values()].sort((a, b) => (a.repo + a.path < b.repo + b.path ? -1 : 1)) };
  }

  // log: [{who, at}] of git changes that touched the folder (from this computer's checkout, `git log --since=90.days`).
  // Names people who changed it twice or more, most first, at most 4; never shows counts. Git's names, said as git's.
  function regulars(log, me, now) {
    const seen = new Map();
    for (const c of log) {
      if (c.who === me || c.at < now - 90 * DAY || /\[bot\]|bot@/.test(c.who)) continue;
      const s = seen.get(c.who) || { who: c.who, n: 0, last: 0 };
      s.n += 1;
      s.last = Math.max(s.last, c.at);
      seen.set(c.who, s);
    }
    // Ordered by how much each changed there, then by how lately (a passer-by of yesterday never stands before the
    // person who changed it 30 times); the count orders, it is never shown.
    return [...seen.values()].filter((s) => s.n >= 2).sort((a, b) => b.last - a.last).slice(0, 4).map((s) => ({ who: s.who, last: s.last, n: s.n }));
  }

  // days: [{day, people: Set of other people with a session that day}] of the last 14 days, as this computer holds them.
  // state: {lastBusy} kept on this computer only. On when 3 or more other people worked on one day in 14; off only
  // after 28 days with no such day. Decided once, at the first look of a day, never while someone looks.
  function busy(days, state, today) {
    let last = state && state.lastBusy != null ? state.lastBusy : -Infinity;
    for (const d of days) if (d.people.size >= 3 && d.day <= today && d.day > today - KEEP_DAYS) last = Math.max(last, d.day);
    return { busy: today - last <= 28, lastBusy: last };
  }

  // The folder two paths share, by its whole path ('' when they share none).
  function common(a, b) {
    const x = a.split('/').slice(0, -1), y = b.split('/').slice(0, -1);
    let i = 0;
    while (i < x.length && i < y.length && x[i] === y[i]) i++;
    return x.slice(0, i).join('/');
  }
  // Whether a folder is too wide to say that two people in it are near: the top, a folder one deep, or a folder that
  // holds more than a quarter of the files changed in the days held (static/app/ in a frontend). all: Set of paths.
  function wide(dir, all) {
    if (!dir || dir.split('/').length < 2) return true;
    let n = 0;
    for (const f of all) if (f.startsWith(dir + '/')) n++;
    return n > all.size * 0.25;
  }
  const api = { shared, setCommon, setDirs, common, wide, folder, say, memory, near, rows, words, find, regulars, busy, WIDE, KEEP_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.WHERE = api; }
})(typeof window !== 'undefined' ? window : globalThis);
