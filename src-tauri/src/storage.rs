//! Conversations on disk.
//!
//!   conversations/<id>.json   one conversation: who it is with, the topic
//!                             it opened on, the messages, the notes
//!   conversations/index.json  the list's rows, so opening the app doesn't
//!                             parse every conversation
//!
//! The conversation's shape belongs to the frontend (src/lib/types.ts);
//! this side stores it as given and reads only the fields the list needs.

use crate::{Error, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Summary {
    pub id: String,
    pub title: String,
    pub role: String,
    pub field: String,
    pub topic: String,
    pub created_ms: u64,
    pub updated_ms: u64,
    /// Messages exchanged, the opening question included.
    pub turns: u64,
    pub has_notes: bool,
}

/// Ids come from the frontend and become file names: letters, digits,
/// `-` and `_` only, so nothing can climb out of its folder.
pub fn check_id(id: &str) -> Result<()> {
    if id.is_empty() || id.len() > 80 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(Error::msg(format!("Invalid id “{id}”")));
    }
    Ok(())
}

fn dir(data: &Path) -> PathBuf {
    data.join("conversations")
}

fn index_path(data: &Path) -> PathBuf {
    dir(data).join("index.json")
}

fn summary_of(c: &Value) -> Summary {
    let s = |k: &str| c[k].as_str().unwrap_or("").to_string();
    let n = |k: &str| c[k].as_u64().unwrap_or(0);
    Summary {
        id: s("id"),
        title: s("title"),
        role: s("role"),
        field: s("field"),
        topic: s("topic"),
        created_ms: n("createdMs"),
        updated_ms: n("updatedMs"),
        turns: c["messages"].as_array().map(|m| m.len() as u64).unwrap_or(0),
        has_notes: !c["notes"].as_str().unwrap_or("").trim().is_empty(),
    }
}

fn write_index(data: &Path, list: &[Summary]) -> Result<()> {
    std::fs::write(index_path(data), serde_json::to_string(list)?)?;
    Ok(())
}

/// Rebuild the index from the conversations themselves: on first run, or
/// if the index went missing or unreadable.
fn rebuild_index(data: &Path) -> Result<Vec<Summary>> {
    let mut list = Vec::new();
    for entry in std::fs::read_dir(dir(data))?.flatten() {
        let p = entry.path();
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if name == "index.json" || !name.ends_with(".json") {
            continue;
        }
        if let Some(c) = std::fs::read_to_string(&p).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            list.push(summary_of(&c));
        }
    }
    write_index(data, &list)?;
    Ok(list)
}

pub fn list(data: &Path) -> Result<Vec<Summary>> {
    let mut list = match std::fs::read_to_string(index_path(data)).ok().and_then(|t| serde_json::from_str(&t).ok()) {
        Some(l) => l,
        None => rebuild_index(data)?,
    };
    list.sort_by(|a: &Summary, b: &Summary| b.updated_ms.cmp(&a.updated_ms));
    Ok(list)
}

pub fn load(data: &Path, id: &str) -> Result<Value> {
    check_id(id)?;
    let text = std::fs::read_to_string(dir(data).join(format!("{id}.json")))
        .map_err(|_| Error::msg("That conversation could not be found"))?;
    Ok(serde_json::from_str(&text)?)
}

/// Write a conversation atomically (a temp file, then a rename, so a crash
/// mid-save never leaves half of one) and refresh its index row.
pub fn save(data: &Path, c: &Value) -> Result<Summary> {
    let summary = summary_of(c);
    check_id(&summary.id)?;
    let tmp = dir(data).join(format!("{}.json.tmp", summary.id));
    std::fs::write(&tmp, serde_json::to_string(c)?)?;
    std::fs::rename(&tmp, dir(data).join(format!("{}.json", summary.id)))?;
    let mut rows = list(data).unwrap_or_default();
    match rows.iter_mut().find(|d| d.id == summary.id) {
        Some(row) => *row = summary.clone(),
        None => rows.push(summary.clone()),
    }
    write_index(data, &rows)?;
    Ok(summary)
}

pub fn delete(data: &Path, id: &str) -> Result<()> {
    check_id(id)?;
    let _ = std::fs::remove_file(dir(data).join(format!("{id}.json")));
    let mut rows = list(data).unwrap_or_default();
    rows.retain(|d| d.id != id);
    write_index(data, &rows)
}
