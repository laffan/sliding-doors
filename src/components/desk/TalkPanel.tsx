// Talk's controls: one big button whose meaning follows the moment (talk,
// finish, interrupt), what was heard, and whether Talk listens again by
// itself after each reply (hands-free). It says plainly when something it
// needs is missing: a key for the expert, a way to hear.
import { patchVoice, readyFor, voicePrefs } from "../../lib/settings";
import { useApp } from "../../lib/store";
import { deviceRecognitionSupported } from "../../lib/voice/device";
import { micSupported } from "../../lib/voice/recorder";
import { endTalk, tapTalk } from "../../lib/voice/talk";
import { MicIcon, Spinner, StopIcon, WaveIcon } from "../Icons";

const LABELS = {
  off: "Tap to talk",
  idle: "Tap to talk",
  listening: "Listening — pause when you're done, or tap",
  transcribing: "Writing down what you said…",
  thinking: "Thinking — tap to interrupt",
  speaking: "Speaking — tap to interrupt",
} as const;

function hearingProblem(hear: "openai" | "device"): string | null {
  if (hear === "device" && !deviceRecognitionSupported()) {
    return "This device offers no speech recognition here. Add an OpenAI key in Settings → AI to talk (transcription costs about 0.3¢ a minute).";
  }
  if (hear === "openai" && !micSupported()) return "This device's web view can't record from the microphone.";
  return null;
}

export function TalkPanel() {
  const talk = useApp((s) => s.talk);
  const settings = useApp((s) => s.settings);
  const keys = useApp((s) => s.keys);
  const openSettings = useApp((s) => s.openSettings);
  const v = voicePrefs(settings, keys);
  const ready = readyFor(settings, keys);
  const problem = !ready.ok ? ready.why : hearingProblem(v.hear);
  const { phase } = talk;
  const busy = phase === "transcribing" || phase === "thinking";
  const hearing = v.hear === "openai" ? "OpenAI transcription" : "device recognition";
  const speaking = v.speak === "off" ? "replies not spoken" : v.speak === "openai" ? `OpenAI voice “${v.voice}”` : "device voice";

  return (
    <div className={`talk phase-${phase}`}>
      <button
        className={`talk-orb ${phase}`}
        style={{ "--level": talk.level } as React.CSSProperties}
        disabled={Boolean(problem) || phase === "transcribing"}
        aria-label={LABELS[phase]}
        onClick={tapTalk}
      >
        {busy ? <Spinner size={22} /> : phase === "speaking" ? <WaveIcon size={26} /> : phase === "listening" ? <StopIcon size={22} /> : <MicIcon size={28} />}
      </button>
      <div className="talk-body">
        {problem ? (
          <div className="talk-problem">
            {problem}{" "}
            <button className="link" onClick={() => openSettings(ready.ok ? "voice" : "ai")}>
              Settings
            </button>
          </div>
        ) : (
          <>
            <div className="talk-label" aria-live="polite">
              {LABELS[phase]}
            </div>
            {talk.heard && <div className="talk-heard">“{talk.heard}”</div>}
            {talk.error && <div className="talk-error">{talk.error}</div>}
          </>
        )}
        <div className="talk-opts">
          <label className="switch">
            <input type="checkbox" checked={v.handsFree} onChange={(e) => void patchVoice({ handsFree: e.target.checked })} />
            <span>Hands-free</span>
          </label>
          {phase !== "off" && (
            <button className="link" onClick={endTalk}>
              End talk
            </button>
          )}
        </div>
        <button className="talk-services" onClick={() => openSettings("voice")} title="Voice settings">
          Hearing: {hearing} · {speaking}
        </button>
      </div>
    </div>
  );
}
