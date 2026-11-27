//! Settings the Rust core needs: the API keys, and the choices the
//! frontend owns (which model answers, how voice works), kept as given.
//! Plain JSON in the app's data folder. Device-local UI preferences (the
//! look, text size, column widths) live in the frontend's localStorage.

use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// Which service and model each use of AI takes:
    /// { "chat": { "provider": "anthropic", "model": "claude-opus-5-5" } }.
    /// Its shape belongs to the frontend (src/lib/settings.ts).
    pub uses: serde_json::Value,
    /// How speech is heard and spoken (src/lib/voice/prefs.ts): services,
    /// models, the voice. Also the frontend's shape.
    pub voice: serde_json::Value,
    pub anthropic_api_key: String,
    pub openai_api_key: String,
    /// "low", "medium" or "high": Anthropic's effort setting for typed turns.
    pub effort: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            uses: serde_json::Value::Object(Default::default()),
            voice: serde_json::Value::Object(Default::default()),
            anthropic_api_key: String::new(),
            openai_api_key: String::new(),
            effort: "medium".into(),
        }
    }
}

fn path(data_dir: &Path) -> std::path::PathBuf {
    data_dir.join("settings.json")
}

pub fn load(data_dir: &Path) -> Settings {
    std::fs::read_to_string(path(data_dir))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

impl Settings {
    /// As the frontend sees them: the API keys left out. A saved key is
    /// never shown again; `ai_status` says which are saved.
    pub fn without_keys(&self) -> Settings {
        Settings { anthropic_api_key: String::new(), openai_api_key: String::new(), ..self.clone() }
    }
}

pub fn save(data_dir: &Path, s: &Settings) -> crate::Result<()> {
    std::fs::write(path(data_dir), serde_json::to_string_pretty(s)?)?;
    Ok(())
}
