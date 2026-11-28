// The notes kept alongside a conversation: what the person wants to keep
// of what the expert said (saved from the replies, or words selected in
// them), and their own thoughts. Saved with the conversation, and copied
// out with it. Topics covered, an outline of the conversation, folds out
// at the foot.
import { useEffect, useRef } from "react";
import type { EditorView } from "@codemirror/view";
import { createNotesEditor, syncNotes, wordCount } from "../../editor/notes";
import { updateCurrent } from "../../lib/conversations";
import { useApp, usePrefs } from "../../lib/store";
import { CopyIcon } from "../Icons";
import { copyText } from "../chat/MessageBubble";
import { TopicsCovered } from "./TopicsCovered";

export function NotesPane() {
  const id = useApp((s) => s.current?.id);
  const notes = useApp((s) => s.current?.notes ?? "");
  const fontSize = usePrefs((s) => s.notesFontSize);
  const toast = useApp((s) => s.toast);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);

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

  const words = wordCount(notes);
  return (
    <div className="notes" style={{ "--notes-font-size": `${fontSize}px` } as React.CSSProperties}>
      <div className="notes-bar">
        <span className="notes-title">Notes</span>
        <span className="notes-count">{words ? `${words} word${words === 1 ? "" : "s"}` : ""}</span>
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
      <TopicsCovered />
    </div>
  );
}
