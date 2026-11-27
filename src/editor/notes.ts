// The notes editor: CodeMirror 6 with Markdown, styled after Nudge's (and
// Hush's) document editor but without its writing modes and shortcuts,
// which belong to drafting, not note-taking. Passages saved from the
// conversation arrive as quotations at the end; dictation goes in at the
// caret.
import { EditorState } from "@codemirror/state";
import { drawSelection, EditorView, keymap, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

const style = HighlightStyle.define([
  { tag: tags.heading1, fontSize: "1.35em", fontWeight: "700" },
  { tag: tags.heading2, fontSize: "1.2em", fontWeight: "700" },
  { tag: tags.heading3, fontSize: "1.08em", fontWeight: "600" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.quote, color: "var(--fg-soft)" },
  { tag: tags.link, textDecoration: "underline", color: "var(--link)" },
  { tag: tags.url, textDecoration: "underline", opacity: "0.7", color: "var(--link)" },
  { tag: tags.monospace, fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", fontSize: "0.9em" },
  { tag: tags.processingInstruction, opacity: "0.4" },
]);

export function createNotesEditor(parent: HTMLElement, content: string, onChange: (text: string) => void): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc: content,
      extensions: [
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(style),
        placeholder("Your notes. Save passages from the conversation with Save to notes, or dictate with the microphone."),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({ spellcheck: "true", autocorrect: "on", autocapitalize: "sentences" }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange(u.state.doc.toString());
        }),
      ],
    }),
  });
}

/** Make the editor show `text`, changed elsewhere (a passage saved from
 *  the conversation), and bring the end into view if it grew there. */
export function syncNotes(view: EditorView, text: string): void {
  const cur = view.state.doc.toString();
  if (cur === text) return;
  const grewAtEnd = text.startsWith(cur.replace(/\s+$/, ""));
  view.dispatch({
    changes: { from: 0, to: cur.length, insert: text },
    selection: grewAtEnd ? { anchor: text.length } : undefined,
    scrollIntoView: grewAtEnd,
  });
}

/** Put dictated words in at the caret, spaced from what's around them. */
export function insertAtCaret(view: EditorView, text: string): void {
  const { from, to } = view.state.selection.main;
  const doc = view.state.doc;
  const prev = doc.sliceString(Math.max(0, from - 1), from);
  const next = doc.sliceString(to, to + 1);
  const insert = (prev && !/\s/.test(prev) ? " " : "") + text.trim() + (next && !/\s/.test(next) ? " " : "");
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true, userEvent: "input.dictate" });
}

export function wordCount(md: string): number {
  return (md.replace(/[#>*_`[\]()-]/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) ?? []).length;
}
