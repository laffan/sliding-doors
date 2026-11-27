// The notes kept alongside a conversation: what the person wants to keep
// of what the expert said (saved from the replies), and their own
// thoughts, typed or dictated. Saved with the conversation, and copied out
// with it.
import { useEffect, useRef } from "react";
import type { EditorView } from "@codemirror/view";
import { createNotesEditor, insertAtCaret, syncNotes, wordCount } from "../../editor/notes";
import { updateCurrent } from "../../lib/conversations";
import { useApp, usePrefs } from "../../lib/store";
import { useDictation } from "../../lib/voice/dictate";
import { CopyIcon, MicIcon, Spinner } from "../Icons";
import { copyText } from "../chat/MessageBubble";

export function NotesPane() {
  const id = useApp((s) => s.current?.id);
  const notes = useApp((s) => s.current?.notes ?? "");
  const fontSize = usePrefs((s) => s.notesFontSize);
  const toast = useApp((s) => s.toast);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const dictation = useDictation((text) => {
    const v = view.current;
    if (v) insertAtCaret(v, text);
  });

  useEffect(() => {
    if (!host.current) return;
    const v = createNotesEditor(host.current, useApp.getState().current?.notes ?? "", (text) => updateCurrent((c) => ({ ...c, notes: text })));
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
  }, [id]);

  useEffect(() => {
    if (view.current) syncNotes(view.current, notes);
  }, [notes]);

  const listening = dictation.state === "listening";
  const words = wordCount(notes);
  return (
    <div className="notes" style={{ "--notes-font-size": `${fontSize}px` } as React.CSSProperties}>
      <div className="notes-bar">
        <span className="notes-title">Notes</span>
        <span className="notes-count">{words ? `${words} word${words === 1 ? "" : "s"}` : ""}</span>
        {listening && <span className="notes-partial">{dictation.partial || "Listening…"}</span>}
        <button
          className={`mic-btn small${listening ? " on" : ""}`}
          title={listening ? "Stop dictating" : "Dictate a note"}
          aria-label={listening ? "Stop dictating" : "Dictate a note"}
          disabled={dictation.state === "transcribing"}
          style={listening ? ({ "--level": dictation.level } as React.CSSProperties) : undefined}
          onClick={() => void dictation.toggle()}
        >
          {dictation.state === "transcribing" ? <Spinner size={13} /> : <MicIcon size={16} />}
        </button>
        <button
          className="icon-btn"
          title="Copy notes"
          aria-label="Copy notes"
          disabled={!notes.trim()}
          onClick={() => {
            copyText(notes);
            toast("Notes copied");
          }}
        >
          <CopyIcon size={16} />
        </button>
      </div>
      <div className="notes-editor" ref={host} />
    </div>
  );
}
