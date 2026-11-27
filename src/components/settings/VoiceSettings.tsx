// Settings → Voice: voice conversations run on OpenAI's Realtime API
// (speech to speech); this chooses its model, its voice, the model that
// writes down what the person says, how soon the expert takes its turn, and
// the microphone's noise reduction. Changes apply to the next voice
// conversation.
import { REALTIME_MODELS, REALTIME_VOICES, TRANSCRIBE_MODELS } from "../../lib/ai/models";
import { patchVoice, voicePrefs } from "../../lib/settings";
import { useApp } from "../../lib/store";
import type { VoicePrefs } from "../../lib/types";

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

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function VoiceSettings() {
  const settings = useApp((s) => s.settings);
  const keys = useApp((s) => s.keys);
  if (!settings) return null;
  const v = voicePrefs(settings);
  return (
    <>
      <p className="hint">
        Voice conversations use OpenAI's Realtime API: the model hears you and answers aloud itself, with no separate
        speech-to-text and text-to-speech steps. It is a different model from the one that answers in text. Anthropic
        doesn't offer a voice API, so Claude answers in text mode only.
      </p>
      {!keys.openai && <p className="hint warn-line">Add an OpenAI key in Settings → AI to use voice.</p>}
      <h3>The voice expert</h3>
      <div className="ai-uses">
        <Row title="Model" hint="Prices are per token; the per-minute figures are rough. Settings → Usage shows what each conversation actually cost.">
          <select value={v.model} onChange={(e) => void patchVoice({ model: e.target.value })} aria-label="Realtime model">
            {REALTIME_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.blurb}
              </option>
            ))}
          </select>
        </Row>
        <Row title="Voice">
          <select value={v.voice} onChange={(e) => void patchVoice({ voice: e.target.value })} aria-label="Voice">
            {REALTIME_VOICES.map((x) => (
              <option key={x} value={x}>
                {cap(x)}
                {x === "marin" || x === "cedar" ? " (recommended by OpenAI)" : ""}
              </option>
            ))}
          </select>
        </Row>
      </div>
      <h3>Listening</h3>
      <div className="ai-uses">
        <Row title="Your side of the transcript" hint="The model that writes down what you say. The expert hears your voice directly; this is for the record.">
          <select value={v.transcribeModel} onChange={(e) => void patchVoice({ transcribeModel: e.target.value })} aria-label="Transcription model">
            {TRANSCRIBE_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.blurb}
              </option>
            ))}
          </select>
        </Row>
        <Row title="Taking turns" hint="How soon the expert answers after you pause. Patient suits thinking aloud; quick suits short questions.">
          <select value={v.eagerness} onChange={(e) => void patchVoice({ eagerness: e.target.value as VoicePrefs["eagerness"] })} aria-label="Turn-taking">
            <option value="auto">Automatic</option>
            <option value="low">Patient</option>
            <option value="medium">Balanced</option>
            <option value="high">Quick</option>
          </select>
        </Row>
        <Row title="Noise reduction">
          <select value={v.noise} onChange={(e) => void patchVoice({ noise: e.target.value as VoicePrefs["noise"] })} aria-label="Noise reduction">
            <option value="near_field">Phone close to you</option>
            <option value="far_field">Device at arm's length (an iPad on a stand)</option>
            <option value="off">Off</option>
          </select>
        </Row>
      </div>
    </>
  );
}
