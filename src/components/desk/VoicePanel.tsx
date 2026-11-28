// Voice mode's controls. Off: a button to start it, or to resume it once
// the conversation has had voice in it (a typed question pauses voice), or
// what it needs. Live: who is speaking, the microphone's level, mute, stop
// the expert mid-answer, end. Either way, the voice can be changed: live, the
// session starts again in the new voice and carries on. The transcript
// itself is the conversation, where the live turns show as they're said.
import { REALTIME_VOICES, realtimeLabel } from "../../lib/ai/models";
import { voicePrefs, voiceReady } from "../../lib/settings";
import { useApp } from "../../lib/store";
import { changeVoice, endVoice, interrupt, startVoice, toggleMute } from "../../lib/voice/session";
import { MicIcon, Spinner, StopIcon, WaveIcon } from "../Icons";

const TURN_LABEL = {
  listening: "Listening",
  user: "Hearing you",
  thinking: "Thinking",
  expert: "The expert is speaking",
} as const;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function VoicePicker({ disabled }: { disabled?: boolean }) {
  const settings = useApp((s) => s.settings);
  const voice = voicePrefs(settings).voice;
  return (
    <label className="voice-picker">
      <span>Voice</span>
      <select value={voice} disabled={disabled} onChange={(e) => void changeVoice(e.target.value)} aria-label="Voice">
        {REALTIME_VOICES.map((x) => (
          <option key={x} value={x}>
            {cap(x)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function VoicePanel() {
  const voice = useApp((s) => s.voice);
  const keys = useApp((s) => s.keys);
  const settings = useApp((s) => s.settings);
  const openSettings = useApp((s) => s.openSettings);
  const ready = voiceReady(keys);
  const v = voicePrefs(settings);
  const what = `OpenAI Realtime · ${realtimeLabel(v.model)}`;
  const hadVoice = useApp((s) => Boolean(s.current?.messages.some((m) => m.via === "voice")));

  if (voice.phase === "off") {
    return (
      <div className="voice off">
        <button className="voice-orb" disabled={!ready.ok} aria-label={hadVoice ? "Resume voice conversation" : "Start a voice conversation"} onClick={() => void startVoice()}>
          <MicIcon size={28} />
        </button>
        <div className="voice-body">
          {ready.ok ? (
            <>
              <div className="voice-label">{hadVoice ? "Resume voice conversation" : "Start a voice conversation"}</div>
              <div className="voice-note">
                {hadVoice ? "Picks up where the conversation is now." : "Speak with the expert; it's written down here as you go. Typing a question pauses voice."}
              </div>
            </>
          ) : (
            <div className="voice-note">
              {ready.why}.{" "}
              <button className="link" onClick={() => openSettings("ai")}>
                Settings
              </button>
            </div>
          )}
          {voice.error && <div className="voice-error">{voice.error}</div>}
          <div className="voice-row">
            {ready.ok && <VoicePicker />}
            <button className="voice-what" onClick={() => openSettings("voice")} title="Voice settings">
              {what}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const connecting = voice.phase === "connecting";
  const expert = voice.turn === "expert";
  return (
    <div className={`voice live turn-${voice.turn}`}>
      <button
        className={`voice-orb on${voice.muted ? " muted" : ""}`}
        style={{ "--level": voice.muted ? 0 : voice.level } as React.CSSProperties}
        aria-label={expert ? "Stop the expert" : voice.muted ? "Unmute" : "Mute"}
        disabled={connecting}
        onClick={() => (expert ? interrupt() : toggleMute())}
      >
        {connecting ? <Spinner size={22} /> : expert ? <WaveIcon size={26} /> : voice.turn === "thinking" ? <Spinner size={22} /> : <MicIcon size={28} />}
      </button>
      <div className="voice-body">
        <div className="voice-label" aria-live="polite">
          {connecting ? "Connecting…" : voice.muted ? "Muted" : TURN_LABEL[voice.turn]}
        </div>
        <div className="voice-note">{connecting ? what : expert ? "Speak, or tap, to interrupt." : voice.muted ? "Tap to unmute." : "Tap to mute."}</div>
        <div className="voice-actions">
          <VoicePicker disabled={connecting} />
          {!connecting && (
            <button className="btn small" onClick={toggleMute}>
              {voice.muted ? "Unmute" : "Mute"}
            </button>
          )}
          <button className="btn small end" onClick={() => endVoice()}>
            <StopIcon size={12} /> End voice
          </button>
        </div>
      </div>
    </div>
  );
}
