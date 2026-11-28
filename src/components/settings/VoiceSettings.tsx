// Settings → Voice: voice conversations run on OpenAI's Realtime API
// (speech to speech); this chooses its model, its voice (each with a sample,
// spoken by that model in that voice), the model that writes down what the
// person says, how soon the expert takes its turn, and the microphone's
// noise reduction. A new voice applies at once to a live conversation
// (which reconnects); the rest apply to the next one.
import { REALTIME_MODELS, REALTIME_VOICES, TRANSCRIBE_MODELS } from "../../lib/ai/models";
import { readingManner } from "../../lib/ai/prompts";
import { patchVoice, voicePrefs } from "../../lib/settings";
import { useApp } from "../../lib/store";
import type { VoicePrefs } from "../../lib/types";
import { changeVoice } from "../../lib/voice/session";
import { SAMPLE_TEXT, toggleRead } from "../../lib/voice/speak";
import { CheckIcon, SpeakerIcon, Spinner, StopIcon } from "../Icons";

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

/** The voices, each with its sample; choosing one changes the voice. */
function VoiceList({ v, canPlay }: { v: VoicePrefs; canPlay: boolean }) {
  const reading = useApp((s) => s.reading);
  const live = useApp((s) => s.voice.phase !== "off");
  return (
    <ul className="voice-list" role="radiogroup" aria-label="Voice">
      {REALTIME_VOICES.map((x) => {
        const id = `sample:${x}`;
        const state = reading?.id === id ? reading.state : null;
        const chosen = v.voice === x;
        return (
          <li key={x} className={chosen ? "chosen" : ""}>
            <button className="voice-choice" role="radio" aria-checked={chosen} onClick={() => void changeVoice(x)}>
              <span className="voice-check">{chosen && <CheckIcon size={15} />}</span>
              {cap(x)}
              {(x === "marin" || x === "cedar") && <span className="voice-tag">OpenAI's pick</span>}
            </button>
            <button
              className="btn small sample-btn"
              disabled={!canPlay || live}
              title={live ? "End the voice conversation to hear samples" : undefined}
              aria-label={state ? `Stop the ${cap(x)} sample` : `Play a sample of ${cap(x)}`}
              onClick={() => void toggleRead({ id, text: SAMPLE_TEXT, voice: x, model: v.model, manner: readingManner("expert") })}
            >
              {state === "connecting" ? <Spinner size={12} /> : state === "playing" ? <StopIcon size={12} /> : <SpeakerIcon size={14} />}
              {state === "playing" ? "Stop" : "Sample"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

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
        <Row title="Voice" hint="Each sample is spoken live by the model above (a fraction of a cent), then kept for replays while the app is open. Also used for Read aloud.">
          <VoiceList v={v} canPlay={keys.openai} />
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
