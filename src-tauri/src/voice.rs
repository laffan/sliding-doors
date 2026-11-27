//! Voice conversations through OpenAI's Realtime API (speech to speech).
//!
//! The web view makes the WebRTC connection itself (its microphone, the
//! expert's audio, and the "oai-events" data channel all run straight
//! between the web view and OpenAI), but the offer goes through here: the
//! Rust core posts it, with the session's configuration, to
//! `/v1/realtime/calls` using the saved key, and hands back OpenAI's
//! answer. The key never reaches the web view, and no short-lived token is
//! needed (OpenAI's "unified interface" for WebRTC).
//!
//! Anthropic offers no speech API (November 2026), so voice is OpenAI's
//! only; Claude answers in text mode.

use crate::state::AppState;
use crate::{Error, Result};
use serde::Deserialize;
use serde_json::Value;
use std::time::Duration;

const CALLS_API: &str = "https://api.openai.com/v1/realtime/calls";

#[derive(Debug, Deserialize)]
pub struct ConnectRequest {
    /// The web view's WebRTC offer.
    pub sdp: String,
    /// The Realtime session: model, instructions, voice, transcription,
    /// turn detection. Its shape belongs to the frontend
    /// (src/lib/voice/session.ts).
    pub session: Value,
}

/// Exchange the offer for OpenAI's answer, starting the session.
pub async fn connect(state: &AppState, req: ConnectRequest) -> Result<String> {
    let key = state.settings.read().await.openai_api_key.trim().to_string();
    if key.is_empty() {
        return Err(Error::msg("Voice needs an OpenAI key — add one in Settings → AI"));
    }
    if !req.sdp.starts_with("v=") {
        return Err(Error::msg("The connection offer was not valid"));
    }
    let form = reqwest::multipart::Form::new()
        .text("sdp", req.sdp)
        .text("session", serde_json::to_string(&req.session)?);
    let resp = match state
        .http
        .post(CALLS_API)
        .header("authorization", format!("Bearer {key}"))
        .timeout(Duration::from_secs(30))
        .multipart(form)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) if crate::ai::is_offline_error(&e) => {
            return Err(Error::msg(format!("{} OpenAI could not be reached ({e})", crate::ai::OFFLINE_PREFIX)))
        }
        Err(e) => return Err(e.into()),
    };
    let status = resp.status();
    let text = resp.text().await?;
    if !status.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v["error"]["message"].as_str().map(str::to_string))
            .unwrap_or_else(|| text.chars().take(300).collect());
        return Err(Error::msg(format!("OpenAI Realtime error (HTTP {status}): {msg}")));
    }
    Ok(text)
}
