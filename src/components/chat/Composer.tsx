// Typing to the expert: Nudge's composer, with dictation added. The
// microphone listens until it's tapped again, then puts what was said into
// the box at the caret, to be read over and sent (or not).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sendMessage, stopReply } from "../../lib/ai/chat";
import { useApp } from "../../lib/store";
import { useDictation } from "../../lib/voice/dictate";
import { MicIcon, SendIcon, Spinner, StopIcon } from "../Icons";

function insertAt(el: HTMLTextAreaElement | null, draft: string, text: string): string {
  const at = el && document.activeElement === el ? el.selectionStart : draft.length;
  const before = draft.slice(0, at);
  const after = draft.slice(at);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^\s/.test(after) ? " " : "";
  return `${before}${lead}${text}${trail}${after}`;
}

export function Composer({ busy }: { busy: boolean }) {
  const [draft, setDraft] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const request = useApp((s) => s.composerRequest);
  const dictation = useDictation((text) => useApp.getState().addToComposer(text));

  useEffect(() => {
    if (request) setDraft((d) => insertAt(ref.current, d, request.text));
  }, [request]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const send = () => {
    const t = draft.trim();
    if (!t || busy) return;
    setDraft("");
    void sendMessage(t);
  };
  const listening = dictation.state === "listening";
  return (
    <div className={`composer${listening ? " listening" : ""}`}>
      <textarea
        id="chat-composer"
        ref={ref}
        rows={1}
        value={listening && dictation.partial ? insertAt(null, draft, dictation.partial) : draft}
        readOnly={listening}
        placeholder={listening ? "Listening…" : dictation.state === "transcribing" ? "Writing it down…" : "Ask the expert…"}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
            e.preventDefault();
            send();
          }
        }}
      />
      <button
        className={`mic-btn${listening ? " on" : ""}`}
        title={listening ? "Stop dictating" : "Dictate"}
        aria-label={listening ? "Stop dictating" : "Dictate"}
        disabled={dictation.state === "transcribing"}
        style={listening ? ({ "--level": dictation.level } as React.CSSProperties) : undefined}
        onClick={() => void dictation.toggle()}
      >
        {dictation.state === "transcribing" ? <Spinner size={14} /> : <MicIcon size={18} />}
      </button>
      {busy ? (
        <button className="send-btn stop" title="Stop the reply" aria-label="Stop the reply" onClick={stopReply}>
          <StopIcon />
        </button>
      ) : (
        <button className="send-btn" title="Send" aria-label="Send" disabled={!draft.trim() || listening} onClick={send}>
          <SendIcon />
        </button>
      )}
    </div>
  );
}
