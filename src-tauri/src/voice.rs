//! Speech through OpenAI: what is said into the microphone, as text (the
//! transcription endpoint), and the expert's replies, as audio (the speech
//! endpoint). Only the key's holder talks to OpenAI, so both go through
//! here rather than from the web view.
//!
//! The microphone itself is the web view's (getUserMedia and MediaRecorder,
//! src/lib/voice/recorder.ts). A recorded turn arrives as the raw body of
//! `voice_transcribe`, with what the request needs as percent-encoded JSON
//! in one header, so the audio never passes through JSON as a number array.
//! Device speech (the system's own recognizer and voices) never comes here:
//! the web view does that itself.

use crate::state::AppState;
use crate::{Error, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

const TRANSCRIBE_API: &str = "https://api.openai.com/v1/audio/transcriptions";
const SPEECH_API: &str = "https://api.openai.com/v1/audio/speech";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscribeMeta {
    /// The recording's type, as MediaRecorder made it (audio/mp4 on iOS,
    /// audio/webm in Chromium).
    pub mime: String,
    pub model: String,
    /// Words the recognizer should expect: the profession and the topic,
    /// so its terms of art come back spelled right.
    #[serde(default)]
    pub prompt: String,
    /// ISO-639-1, or empty to let the model tell.
    #[serde(default)]
    pub language: String,
}

#[derive(Debug, Serialize)]
pub struct Transcript {
    pub text: String,
    pub model: String,
}

#[derive(Debug, Deserialize)]
pub struct SpeakRequest {
    pub text: String,
    pub model: String,
    pub voice: String,
    /// How to speak (gpt-4o-mini-tts only): the expert's manner.
    #[serde(default)]
    pub instructions: String,
    #[serde(default)]
    pub speed: Option<f32>,
}

/// The `x-meta` header: percent-encoded (encodeURIComponent) JSON, since a
/// header value has to be ASCII and the prompt may not be.
pub fn decode_meta(raw: &str) -> Result<TranscribeMeta> {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok());
            if let Some(b) = hex {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    Ok(serde_json::from_slice(&out)?)
}

/// A file name the endpoint will accept for this type of recording (it
/// goes by the extension).
fn file_name(mime: &str) -> &'static str {
    let m = mime.split(';').next().unwrap_or("").trim();
    match m {
        "audio/webm" | "video/webm" => "speech.webm",
        "audio/ogg" => "speech.ogg",
        "audio/wav" | "audio/x-wav" | "audio/wave" => "speech.wav",
        "audio/mpeg" | "audio/mp3" => "speech.mp3",
        "audio/flac" => "speech.flac",
        // iOS records AAC in an MP4 container.
        _ => "speech.m4a",
    }
}

async fn openai_key(state: &AppState) -> Result<String> {
    let key = state.settings.read().await.openai_api_key.trim().to_string();
    if key.is_empty() {
        return Err(Error::msg("Speech through OpenAI needs an OpenAI key — add one in Settings → AI, or choose the device's speech in Settings → Voice"));
    }
    Ok(key)
}

async fn refusal(resp: reqwest::Response, what: &str) -> Error {
    let status = resp.status();
    let out: Value = resp.json().await.unwrap_or(Value::Null);
    let msg = out["error"]["message"].as_str().unwrap_or("unknown error");
    Error::msg(format!("OpenAI {what} error (HTTP {status}): {msg}"))
}

fn sent(e: reqwest::Error, what: &str) -> Error {
    if crate::ai::is_offline_error(&e) {
        Error::msg(format!("{} OpenAI {what} could not be reached ({e})", crate::ai::OFFLINE_PREFIX))
    } else {
        e.into()
    }
}

pub async fn transcribe(state: &AppState, meta: TranscribeMeta, audio: Vec<u8>) -> Result<Transcript> {
    if audio.len() < 1000 {
        return Err(Error::msg("That recording was too short to hear anything"));
    }
    let key = openai_key(state).await?;
    let part = reqwest::multipart::Part::bytes(audio)
        .file_name(file_name(&meta.mime))
        .mime_str(meta.mime.split(';').next().unwrap_or("audio/mp4"))?;
    let mut form = reqwest::multipart::Form::new()
        .text("model", meta.model.clone())
        .text("response_format", "json")
        .part("file", part);
    if !meta.prompt.trim().is_empty() {
        form = form.text("prompt", meta.prompt.clone());
    }
    if !meta.language.trim().is_empty() {
        form = form.text("language", meta.language.clone());
    }
    let resp = state
        .http
        .post(TRANSCRIBE_API)
        .header("authorization", format!("Bearer {key}"))
        .timeout(Duration::from_secs(120))
        .multipart(form)
        .send()
        .await
        .map_err(|e| sent(e, "transcription"))?;
    if !resp.status().is_success() {
        return Err(refusal(resp, "transcription").await);
    }
    let out: Value = resp.json().await?;
    Ok(Transcript { text: out["text"].as_str().unwrap_or("").trim().to_string(), model: meta.model })
}

/// The reply (or one sentence of it) as MP3.
pub async fn speak(state: &AppState, req: SpeakRequest) -> Result<Vec<u8>> {
    if req.text.trim().is_empty() {
        return Err(Error::msg("Nothing to say"));
    }
    let key = openai_key(state).await?;
    let mut body = json!({
        "model": req.model,
        "input": req.text,
        "voice": req.voice,
        "response_format": "mp3",
    });
    // tts-1 and tts-1-hd take no instructions.
    if !req.instructions.trim().is_empty() && !req.model.starts_with("tts-1") {
        body["instructions"] = json!(req.instructions);
    }
    if let Some(s) = req.speed {
        body["speed"] = json!(s.clamp(0.25, 4.0));
    }
    let resp = state
        .http
        .post(SPEECH_API)
        .header("authorization", format!("Bearer {key}"))
        .timeout(Duration::from_secs(120))
        .json(&body)
        .send()
        .await
        .map_err(|e| sent(e, "speech"))?;
    if !resp.status().is_success() {
        return Err(refusal(resp, "speech").await);
    }
    Ok(resp.bytes().await?.to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meta_round_trip() {
        // encodeURIComponent('{"mime":"audio/mp4","model":"m","prompt":"Anesthésiologist"}')
        let raw = "%7B%22mime%22%3A%22audio%2Fmp4%22%2C%22model%22%3A%22m%22%2C%22prompt%22%3A%22Anesth%C3%A9siologist%22%7D";
        let m = decode_meta(raw).unwrap();
        assert_eq!(m.mime, "audio/mp4");
        assert_eq!(m.prompt, "Anesthésiologist");
        assert_eq!(file_name("audio/webm;codecs=opus"), "speech.webm");
        assert_eq!(file_name("audio/mp4"), "speech.m4a");
    }
}
