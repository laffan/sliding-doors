// One message of the conversation. The opening question shows as a card
// at the head; the person's messages as bubbles; the expert's replies as
// Markdown, with their tools: save to notes (the whole reply, or the words
// selected in it) and copy. Turns from a voice conversation carry a small
// microphone, and the expert's name the Realtime model that spoke them.
// Unlike Nudge, where the guide's words stay out of the writer's document,
// here the expert's words are the material worth keeping.
import { memo, useMemo } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { modelLabel, realtimeLabel } from "../../lib/ai/models";
import { appendToNotes } from "../../lib/conversations";
import { useApp, type LiveItem } from "../../lib/store";
import type { ChatMessage } from "../../lib/types";
import { CopyIcon, MicIcon, SaveNoteIcon } from "../Icons";

export function copyText(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  });
}

/** A passage of the expert's, as it goes into the notes. */
export function asNote(text: string, who: string): string {
  const quoted = text
    .trim()
    .split("\n")
    .map((l) => (l.trim() ? `> ${l}` : ">"))
    .join("\n");
  return `${quoted}\n> — ${who}`;
}

export function ReplyMarkdown({ content }: { content: string }) {
  const md = useMemo(() => content, [content]);
  return (
    <div className="msg-md">
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={defaultUrlTransform}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="md-table">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {md}
      </Markdown>
    </div>
  );
}

export function OpenerCard({ topic, question }: { topic: string; question: string }) {
  return (
    <div className="opener-head">
      <div className="opener-label">Opening question · {topic}</div>
      <p className="opener-question">{question}</p>
    </div>
  );
}

export const MessageBubble = memo(function MessageBubble({ message, who, selection }: { message: ChatMessage; who: string; selection?: string }) {
  const toast = useApp((s) => s.toast);
  const voice = message.via === "voice";

  if (message.role === "user") {
    return (
      <div className="msg msg-user">
        <div className="msg-user-body">
          {voice && (
            <span className="msg-via" title="In a voice conversation">
              <MicIcon size={12} />
            </span>
          )}
          <div className="msg-text">{message.content}</div>
        </div>
      </div>
    );
  }

  const save = () => {
    appendToNotes(asNote(selection || message.content, who));
    if (selection) window.getSelection()?.removeAllRanges();
    toast(selection ? "Selection saved to notes" : "Saved to notes");
  };
  return (
    <div className={`msg msg-expert${selection ? " selecting" : ""}${voice ? " spoken" : ""}`} data-msg={message.id}>
      <ReplyMarkdown content={message.content} />
      <div className="msg-tools">
        <button
          title={selection ? "Save the selected words to notes" : "Save to notes"}
          // The press mustn't clear the selection it's about to save.
          onMouseDown={(e) => e.preventDefault()}
          onClick={save}
        >
          <SaveNoteIcon size={14} /> {selection ? "Save selection" : "Save to notes"}
        </button>
        <button title="Copy" aria-label="Copy" onClick={() => copyText(message.content)}>
          <CopyIcon size={14} />
        </button>
        {message.model && (
          <span className="msg-model">
            {voice && <MicIcon size={11} />} {voice ? realtimeLabel(message.model) : modelLabel(message.model)}
          </span>
        )}
      </div>
    </div>
  );
});

export function Thinking({ status }: { status: string }) {
  return (
    <div className="msg-status">
      <span className="dots">
        <i />
        <i />
        <i />
      </span>
      {status || "Thinking…"}
    </div>
  );
}

/** A turn of a live voice conversation, not yet in the conversation (its
 *  words still arriving, or an earlier turn not yet complete). */
export function LiveBubble({ item }: { item: LiveItem }) {
  if (item.role === "user") {
    return (
      <div className="msg msg-user live">
        <div className="msg-user-body">
          <span className="msg-via">
            <MicIcon size={12} />
          </span>
          <div className="msg-text">{item.text || "…"}</div>
        </div>
      </div>
    );
  }
  return <div className="msg msg-expert spoken live">{item.text ? <div className="msg-md">{item.text}</div> : <Thinking status="" />}</div>;
}

/** The reply as it streams in. */
export function StreamingBubble({ text, status }: { text: string; status: string }) {
  return <div className="msg msg-expert streaming">{text ? <ReplyMarkdown content={text} /> : <Thinking status={status} />}</div>;
}
