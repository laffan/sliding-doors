// Settings → Voice: who hears (OpenAI's transcription, or the device's
// recognizer) and who speaks (an OpenAI voice, a system voice, or no one),
// at what rate, and how Talk behaves. Prices are OpenAI's published rates;
// the device's own speech is free.
import { useEffect, useState } from "react";
import { OPENAI_VOICES, SPEECH_MODELS, TRANSCRIBE_MODELS } from "../../lib/ai/models";
import { patchVoice, voicePrefs } from "../../lib/settings";
import { useApp } from "../../lib/store";
import { deviceRecognitionSupported, deviceSpeechSupported, deviceVoices } from "../../lib/voice/device";
import { Speaker } from "../../lib/voice/speaker";
import { speakingManner } from "../../lib/ai/prompts";
import { SpeakerIcon } from "../Icons";

function useDeviceVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState(deviceVoices);
  useEffect(() => {
    if (!deviceSpeechSupported()) return;
    const on = () => setVoices(deviceVoices());
    speechSynthesis.addEventListener("voiceschanged", on);
    return () => speechSynthesis.removeEventListener("voiceschanged", on);
  }, []);
  return voices;
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="ai-use">
      <div className="ai-use-label">
        <div className="ai-title">{title}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
      <div className="ai-use-pickers">{children}</div>
    </div>
  );
}

export function VoiceSettings() {
  const settings = useApp((s) => s.settings);
  const keys = useApp((s) => s.keys);
  const voices = useDeviceVoices();
  const lang = (navigator.language || "en").slice(0, 2);
  const local = voices.filter((x) => x.lang.startsWith(lang));
  if (!settings) return null;
  const v = voicePrefs(settings, keys);
  const canRecognize = deviceRecognitionSupported();
  const sample = () => {
    const s = new Speaker(v.speak === "off" ? { ...v, speak: keys.openai ? "openai" : "device" } : v, speakingManner("geologist"));
    s.push("Every rock you walk past is a record of something that happened, if you know how to read it.");
    s.end();
  };

  return (
    <>
      <p className="hint">
        Talk turns what you say into text, sends it to the expert, and reads the reply aloud. Everything said is kept in
        the conversation as text.
      </p>
      <h3>Hearing</h3>
      <div className="ai-uses">
        <Row title="Who listens" hint={v.hear === "openai" ? "Recordings go to OpenAI to be transcribed, with the profession's terms as hints." : "Free, and handled by the device's own recognizer."}>
          <select value={v.hear} onChange={(e) => void patchVoice({ hear: e.target.value as "openai" | "device" })}>
            <option value="openai" disabled={!keys.openai}>
              OpenAI{keys.openai ? "" : " (add a key in AI)"}
            </option>
            <option value="device" disabled={!canRecognize}>
              This device{canRecognize ? "" : " (not offered here)"}
            </option>
          </select>
          {v.hear === "openai" && (
            <select value={v.hearModel} onChange={(e) => void patchVoice({ hearModel: e.target.value })}>
              {TRANSCRIBE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.blurb}
                </option>
              ))}
            </select>
          )}
        </Row>
      </div>
      <h3>Speaking</h3>
      <div className="ai-uses">
        <Row title="Who speaks the replies" hint="In Talk. Any reply can also be read aloud from its speaker button.">
          <select value={v.speak} onChange={(e) => void patchVoice({ speak: e.target.value as "openai" | "device" | "off" })}>
            <option value="openai" disabled={!keys.openai}>
              OpenAI{keys.openai ? "" : " (add a key in AI)"}
            </option>
            <option value="device">This device's voice (free)</option>
            <option value="off">Nobody: show replies only</option>
          </select>
          {v.speak === "openai" && (
            <>
              <select value={v.speakModel} onChange={(e) => void patchVoice({ speakModel: e.target.value })}>
                {SPEECH_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.blurb}
                  </option>
                ))}
              </select>
              <select value={v.voice} onChange={(e) => void patchVoice({ voice: e.target.value })} aria-label="OpenAI voice">
                {OPENAI_VOICES.map((x) => (
                  <option key={x} value={x}>
                    {x.charAt(0).toUpperCase() + x.slice(1)}
                  </option>
                ))}
              </select>
            </>
          )}
          {v.speak === "device" && (
            <select value={v.deviceVoice} onChange={(e) => void patchVoice({ deviceVoice: e.target.value })} aria-label="Device voice">
              <option value="">The system's default</option>
              {(local.length ? local : voices).map((x) => (
                <option key={x.voiceURI} value={x.voiceURI}>
                  {x.name} ({x.lang})
                </option>
              ))}
            </select>
          )}
          <button className="btn small" onClick={sample}>
            <SpeakerIcon size={14} /> Hear a sample
          </button>
        </Row>
        <Row title="Rate" hint={`${v.rate.toFixed(2)}×`}>
          <input type="range" min={0.75} max={1.5} step={0.05} value={v.rate} onChange={(e) => void patchVoice({ rate: Number(e.target.value) })} aria-label="Speaking rate" />
        </Row>
      </div>
      <h3>Talk</h3>
      <div className="ai-uses">
        <Row title="Hands-free" hint="Listen again as soon as the expert finishes speaking. Off: tap for each turn.">
          <label className="switch">
            <input type="checkbox" checked={v.handsFree} onChange={(e) => void patchVoice({ handsFree: e.target.checked })} />
            <span>{v.handsFree ? "On" : "Off"}</span>
          </label>
        </Row>
        <Row title="Quicker spoken replies" hint="Claude deliberates less on spoken turns (effort low), so it answers sooner. Typed turns keep the AI setting.">
          <label className="switch">
            <input type="checkbox" checked={v.quickReplies} onChange={(e) => void patchVoice({ quickReplies: e.target.checked })} />
            <span>{v.quickReplies ? "On" : "Off"}</span>
          </label>
        </Row>
        <Row title="Language" hint="For transcription. Automatic works for most speech; set it if words come back in the wrong language.">
          <select value={v.language} onChange={(e) => void patchVoice({ language: e.target.value })}>
            <option value="">Automatic</option>
            {["en", "es", "fr", "de", "it", "pt", "nl", "ja", "zh", "ko"].map((c) => (
              <option key={c} value={c}>
                {new Intl.DisplayNames([navigator.language || "en"], { type: "language" }).of(c) ?? c}
              </option>
            ))}
          </select>
        </Row>
      </div>
    </>
  );
}
