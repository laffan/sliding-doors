// Typing to the expert (Nudge's composer): always to the text model
// (Settings → AI), which answers in text. A question typed during a voice
// conversation ends the voice session first (everything said is kept), so
// the two modes never answer the same turn; the Voice panel then offers to
// resume.
import { useLayoutEffect, useRef, useState } from "react";
import { sendMessage, stopReply } from "../../lib/ai/chat";
import { useApp } from "../../lib/store";
import { endVoice } from "../../lib/voice/session";
import { SendIcon, StopIcon } from "../Icons";

export function Composer({ busy }: { busy: boolean }) {
  const [draft, setDraft] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const phase = useApp((s) => s.voice.phase);
  const voice = phase !== "off";

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const send = () => {
    const t = draft.trim();
    if (!t) return;
    if (busy) return;
    if (voice) endVoice();
    setDraft("");
    void sendMessage(t);
  };
  return (
    <div className={`composer${voice ? " voice-mode" : ""}`}>
      <textarea
        id="chat-composer"
        ref={ref}
        rows={1}
        value={draft}
        placeholder={voice ? "Type a question (pauses voice)…" : "Ask the expert…"}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
            e.preventDefault();
            send();
          }
        }}
      />
      {busy ? (
        <button className="send-btn stop" title="Stop the reply" aria-label="Stop the reply" onClick={stopReply}>
          <StopIcon />
        </button>
      ) : (
        <button className="send-btn" title="Send" aria-label="Send" disabled={!draft.trim()} onClick={send}>
          <SendIcon />
        </button>
      )}
    </div>
  );
}
