//! Sliding Doors' Rust core: storage, settings, the language models and
//! speech. Every command the frontend calls is declared here; each one is a
//! thin wrapper over the module that does the work. Its shape is Nudge's
//! (github.com/laffan/nudge), with sources, Zotero and the on-device model
//! left out and speech added.

mod ai;
mod error;
mod settings;
mod state;
mod storage;
mod usage;
mod voice;

pub use error::{Error, Result};

use serde_json::Value;
use state::AppState;
use tauri::ipc::{Channel, InvokeBody, Request, Response};
use tauri::{Manager, State};

// ---------------------------------------------------------------- settings

#[tauri::command]
async fn load_settings(state: State<'_, AppState>) -> Result<settings::Settings> {
    Ok(state.settings.read().await.without_keys())
}

/// Everything but the API keys, which only `ai_set_key` and
/// `ai_delete_key` change (the frontend never holds them).
#[tauri::command]
async fn save_settings(state: State<'_, AppState>, settings: settings::Settings) -> Result<()> {
    let mut next = settings;
    {
        let cur = state.settings.read().await;
        next.anthropic_api_key = cur.anthropic_api_key.clone();
        next.openai_api_key = cur.openai_api_key.clone();
    }
    settings::save(&state.data_dir, &next)?;
    *state.settings.write().await = next;
    Ok(())
}

#[derive(serde::Serialize)]
struct KeyStatus {
    anthropic: bool,
    openai: bool,
}

async fn key_status(state: &AppState) -> KeyStatus {
    let s = state.settings.read().await;
    KeyStatus { anthropic: !s.anthropic_api_key.trim().is_empty(), openai: !s.openai_api_key.trim().is_empty() }
}

/// Which API keys are saved (not the keys themselves).
#[tauri::command]
async fn ai_status(state: State<'_, AppState>) -> Result<KeyStatus> {
    Ok(key_status(&state).await)
}

async fn set_key(state: &AppState, provider: &str, key: &str) -> Result<()> {
    let mut s = state.settings.write().await;
    match provider {
        "anthropic" => s.anthropic_api_key = key.trim().to_string(),
        "openai" => s.openai_api_key = key.trim().to_string(),
        other => return Err(Error::msg(format!("Unknown provider “{other}”"))),
    }
    settings::save(&state.data_dir, &s)
}

#[tauri::command]
async fn ai_set_key(state: State<'_, AppState>, provider: String, key: String) -> Result<KeyStatus> {
    if key.trim().is_empty() {
        return Err(Error::msg("Paste a key first"));
    }
    set_key(&state, &provider, &key).await?;
    Ok(key_status(&state).await)
}

#[tauri::command]
async fn ai_delete_key(state: State<'_, AppState>, provider: String) -> Result<KeyStatus> {
    set_key(&state, &provider, "").await?;
    Ok(key_status(&state).await)
}

// ---------------------------------------------------------------- conversations

#[tauri::command]
fn list_conversations(state: State<'_, AppState>) -> Result<Vec<storage::Summary>> {
    storage::list(&state.data_dir)
}

#[tauri::command]
fn load_conversation(state: State<'_, AppState>, id: String) -> Result<Value> {
    storage::load(&state.data_dir, &id)
}

#[tauri::command]
fn save_conversation(state: State<'_, AppState>, conversation: Value) -> Result<storage::Summary> {
    storage::save(&state.data_dir, &conversation)
}

#[tauri::command]
fn delete_conversation(state: State<'_, AppState>, id: String) -> Result<()> {
    storage::delete(&state.data_dir, &id)
}

// ---------------------------------------------------------------- AI

#[tauri::command]
async fn ai_chat(state: State<'_, AppState>, request: ai::ChatRequest, on_event: Channel<ai::ChatEvent>) -> Result<()> {
    ai::chat(&state, request, on_event).await
}

#[tauri::command]
fn ai_cancel(state: State<'_, AppState>, id: String) {
    state.cancel(&id);
}

#[tauri::command]
async fn ai_list_models(state: State<'_, AppState>, service: String, key: Option<String>) -> Result<Vec<ai::models::ListedModel>> {
    ai::models::list(&state, &service, key).await
}

// ---------------------------------------------------------------- voice

/// A recorded turn: its bytes are the raw request body, and the type,
/// model and recognizer hints ride in the `x-meta` header.
#[tauri::command]
async fn voice_transcribe(state: State<'_, AppState>, request: Request<'_>) -> Result<voice::Transcript> {
    let meta = request
        .headers()
        .get("x-meta")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| Error::msg("Missing recording details"))
        .and_then(voice::decode_meta)?;
    let audio = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(_) => return Err(Error::msg("Expected the recording's bytes")),
    };
    voice::transcribe(&state, meta, audio).await
}

/// Text as MP3 bytes (a raw response, not JSON).
#[tauri::command]
async fn voice_speak(state: State<'_, AppState>, request: voice::SpeakRequest) -> Result<Response> {
    Ok(Response::new(voice::speak(&state, request).await?))
}

// ---------------------------------------------------------------- usage

#[tauri::command]
fn usage_add(state: State<'_, AppState>, event: Value) -> Result<()> {
    usage::add(&state.data_dir, event)
}

#[tauri::command]
fn usage_list(state: State<'_, AppState>) -> Vec<Value> {
    usage::list(&state.data_dir)
}

#[tauri::command]
fn usage_reset(state: State<'_, AppState>) -> Result<()> {
    usage::reset(&state.data_dir)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            app.manage(AppState::new(dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            ai_status,
            ai_set_key,
            ai_delete_key,
            list_conversations,
            load_conversation,
            save_conversation,
            delete_conversation,
            ai_chat,
            ai_cancel,
            ai_list_models,
            voice_transcribe,
            voice_speak,
            usage_add,
            usage_list,
            usage_reset,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sliding Doors");
}
