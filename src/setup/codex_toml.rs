//! Hooks in Codex's `config.toml` (`[[hooks.SessionStart]]`), for a `hooks.json` Codex cannot read: read as the JSON
//! `hooks.json` would hold, and changed in place, so that everything else in the file keeps its place and its comments.

use serde_json::{Value, json};
use toml_edit::{ArrayOfTables, DocumentMut, InlineTable, Item, Table, TableLike};

/// `{"hooks": {event: [group]}}` as `hooks.json` has it. What Codex keeps beside them (`hooks.state`, its trust) is
/// left out.
pub(super) fn read(text: &str) -> Value {
    let doc = text.parse::<toml::Table>().unwrap_or_default();
    let mut hooks = doc.get("hooks").and_then(|h| serde_json::to_value(h).ok()).unwrap_or_else(|| json!({}));
    if let Some(o) = hooks.as_object_mut() {
        o.retain(|_, v| v.is_array());
    }
    json!({ "hooks": hooks })
}

/// Takes out the handlers whose command holds `marker` and puts `groups` in, each where the first group of ours under
/// its event was (Codex keys a hook's trust on that index, see `merge_marked_groups`), else last.
pub(super) fn merge(doc: &mut DocumentMut, marker: &str, groups: Vec<(&str, Value)>) {
    if groups.is_empty() && !doc.get("hooks").is_some_and(|h| item_holds(h, marker)) {
        return;
    }
    let had = doc.contains_key("hooks");
    let item = doc.entry("hooks").or_insert_with(toml_edit::table);
    let Some(hooks) = item.as_table_like_mut() else { return };
    let events: Vec<String> = hooks.iter().map(|(k, _)| k.to_string()).collect();
    let mut at = std::collections::HashMap::new();
    for e in events {
        let empty = match hooks.get_mut(&e) {
            Some(Item::ArrayOfTables(a)) => {
                let mut i = 0;
                while i < a.len() {
                    let ours = a.get_mut(i).is_some_and(|g| drop_ours(g, marker));
                    if ours {
                        at.entry(e.clone()).or_insert(i);
                        a.remove(i);
                    } else {
                        i += 1;
                    }
                }
                a.is_empty()
            }
            Some(Item::Value(toml_edit::Value::Array(a))) => {
                a.retain(|g| !g.to_string().contains(marker));
                a.is_empty()
            }
            _ => false,
        };
        if empty {
            hooks.remove(&e);
        }
    }
    for (event, group) in groups {
        match hooks.entry(event).or_insert_with(|| Item::ArrayOfTables(ArrayOfTables::new())) {
            Item::ArrayOfTables(a) => {
                // (toml_edit adds at the end only)
                let i = at.get(event).copied().unwrap_or(a.len()).min(a.len());
                let rest: Vec<Table> = a.iter().skip(i).cloned().collect();
                while a.len() > i {
                    a.remove(i);
                }
                a.push(table(&group));
                rest.into_iter().for_each(|t| a.push(t));
            }
            Item::Value(toml_edit::Value::Array(a)) => a.push(inline(&group)),
            _ => {}
        }
    }
    if let Some(t) = item.as_table_mut() {
        if t.is_empty() {
            doc.remove("hooks");
        } else if !had {
            t.set_implicit(true);
        }
    }
}

/// Whether any value under it holds `marker` (a table's own text leaves out the tables in it).
fn holds(t: &dyn TableLike, marker: &str) -> bool {
    t.iter().any(|(_, i)| item_holds(i, marker))
}

fn item_holds(i: &Item, marker: &str) -> bool {
    match i {
        Item::None => false,
        Item::Value(v) => v.to_string().contains(marker),
        Item::Table(t) => holds(t, marker),
        Item::ArrayOfTables(a) => a.iter().any(|t| holds(t, marker)),
    }
}

/// Drops our handlers from one group; true when nothing of the person's is left in it.
fn drop_ours(group: &mut Table, marker: &str) -> bool {
    if !holds(group, marker) {
        return false;
    }
    match group.get_mut("hooks") {
        Some(Item::ArrayOfTables(a)) => {
            a.retain(|h| !holds(h, marker));
            a.is_empty()
        }
        Some(Item::Value(toml_edit::Value::Array(a))) => {
            a.retain(|h| !h.to_string().contains(marker));
            a.is_empty()
        }
        _ => true,
    }
}

/// One value of a hook: they are text, whole numbers and yes or no.
fn plain(v: &Value) -> toml_edit::Value {
    match v {
        Value::Bool(b) => (*b).into(),
        Value::Number(n) if n.as_i64().is_some() => n.as_i64().unwrap_or_default().into(),
        Value::String(s) => s.as_str().into(),
        v => v.to_string().into(),
    }
}

fn handlers(group: &Value) -> impl Iterator<Item = &serde_json::Map<String, Value>> {
    group.get("hooks").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_object)
}

fn table(group: &Value) -> Table {
    let mut t = Table::new();
    if let Some(m) = group.get("matcher") {
        t["matcher"] = Item::Value(plain(m));
    }
    let mut hs = ArrayOfTables::new();
    for h in handlers(group) {
        let mut x = Table::new();
        h.iter().for_each(|(k, v)| x[k.as_str()] = Item::Value(plain(v)));
        hs.push(x);
    }
    t["hooks"] = Item::ArrayOfTables(hs);
    t
}

fn inline(group: &Value) -> InlineTable {
    let mut t = InlineTable::new();
    if let Some(m) = group.get("matcher") {
        t.insert("matcher", plain(m));
    }
    let hs = handlers(group).map(|h| h.iter().map(|(k, v)| (k.as_str(), plain(v))).collect::<InlineTable>());
    t.insert("hooks", toml_edit::Value::Array(hs.collect()));
    t
}

#[cfg(test)]
mod tests {
    use super::*;

    fn group(c: &str) -> Value {
        json!({ "matcher": "*", "hooks": [{ "type": "command", "command": c, "timeout": 10 }] })
    }

    #[test]
    fn hooks_go_in_and_out_of_config_toml_and_the_rest_stays() {
        let mine = "# mine\nmodel = \"x\"\n\n[[hooks.Stop]]\n[[hooks.Stop.hooks]]\ntype = \"command\" # keep\n\
                    command = \"echo mine\"\n\n[hooks.state.\"/h:stop:0:0\"]\ntrusted_hash = \"sha256:a\"\n";
        let mut doc: DocumentMut = mine.parse().unwrap();
        merge(
            &mut doc,
            " hook codex ",
            vec![("Stop", group("h hook codex stop")), ("SessionStart", group("h hook codex s"))],
        );
        let v = read(&doc.to_string());
        assert_eq!(v["hooks"]["Stop"][0]["hooks"][0]["command"], "echo mine");
        assert_eq!(v["hooks"]["Stop"][1], group("h hook codex stop"));
        assert_eq!(v["hooks"]["SessionStart"][0], group("h hook codex s"));
        assert!(doc.to_string().contains("trusted_hash") && doc.to_string().contains("# keep"));
        // Again changes nothing: a hook keeps its place, and with it Codex's trust.
        let once = doc.to_string();
        merge(
            &mut doc,
            " hook codex ",
            vec![("Stop", group("h hook codex stop")), ("SessionStart", group("h hook codex s"))],
        );
        assert_eq!(read(&doc.to_string()), read(&once));
        // The gate's are its own.
        merge(&mut doc, " gate-hook codex ", vec![("PreToolUse", group("h gate-hook codex --budget 3"))]);
        merge(&mut doc, " hook codex ", vec![]);
        assert_eq!(read(&doc.to_string())["hooks"]["PreToolUse"][0], group("h gate-hook codex --budget 3"));
        merge(&mut doc, " gate-hook codex ", vec![]);
        assert_eq!(doc.to_string(), mine);
        // A file with no hooks is as it was.
        let mut bare: DocumentMut = "model = \"x\"\n".parse().unwrap();
        merge(&mut bare, " hook codex ", vec![("Stop", group("h hook codex stop"))]);
        assert_eq!(read(&bare.to_string())["hooks"]["Stop"][0], group("h hook codex stop"));
        merge(&mut bare, " hook codex ", vec![]);
        assert_eq!(bare.to_string(), "model = \"x\"\n");
    }
}
