// One message of the conversation. The opening question shows as a card
// at the head; the person's messages as bubbles; the expert's replies as
// Markdown, with their tools: copy, read aloud (in the chosen Realtime
// voice, lib/voice/speak.ts). The answers to the two starters (the
// profession's profile, a story from its work) are marked as written for
// the app, the story as invented. Turns from
// a voice conversation carry a small microphone, and the expert's name the
// Realtime model that spoke them.
// Unlike Nudge, where the guide's words stay out of the writer's document,
// here the expert's words are the material worth keeping.
import { memo, useMemo } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { modelLabel, realtimeLabel } from "../../lib/ai/models";
import { readingManner } from "../../lib/ai/prompts";
import { voicePrefs } from "../../lib/settings";
import { useApp, type LiveItem } from "../../lib/store";
import type { ChatMessage } from "../../lib/types";
import { addVoiceCost } from "../../lib/voice/session";
import { toggleRead } from "../../lib/voice/speak";
import { CopyIcon, MicIcon, SpeakerIcon, Spinner, StopIcon } from "../Icons";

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

export function OpenerCard({ topic, question, id }: { topic: string; question: string; id?: string }) {
  return (
    <div className="opener-head" data-msg={id}>
      <div className="opener-label">Opening question · {topic}</div>
      <p className="opener-question">{question}</p>
    </div>
  );
}

/** Read aloud: in the chosen voice, through OpenAI's Realtime API; off
 *  while a voice conversation is live, and without an OpenAI key. */
function ReadAloud({ message, role }: { message: ChatMessage; role: string }) {
  const state = useApp((s) => (s.reading?.id === message.id ? s.reading.state : null));
  const live = useApp((s) => s.voice.phase !== "off");
  const openai = useApp((s) => s.keys.openai);
  const why = !openai ? "Read aloud needs an OpenAI key (Settings → AI)" : live ? "End the voice conversation to read aloud" : undefined;
  const read = () => {
    const app = useApp.getState();
    const v = voicePrefs(app.settings);
    const convId = app.current?.id;
    void toggleRead({
      id: message.id,
      text: message.content,
      voice: v.voice,
      model: v.model,
      manner: readingManner(role),
      onCost: (usd) => convId && addVoiceCost(convId, usd),
    });
  };
  return (
    <button title={why ?? (state ? "Stop reading" : "Read aloud")} disabled={Boolean(why)} onClick={read}>
      {state === "connecting" ? <Spinner size={12} /> : state === "playing" ? <StopIcon size={13} /> : <SpeakerIcon size={15} />}
      {state === "playing" ? "Stop" : "Read aloud"}
    </button>
  );
}

export const MessageBubble = memo(function MessageBubble({ message, who }: { message: ChatMessage; who: string }) {
  const toast = useApp((s) => s.toast);
  const voice = message.via === "voice";

  if (message.role === "user") {
    return (
      <div className="msg msg-user" data-msg={message.id}>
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

  const starter = message.kind === "profile" || message.kind === "story";
  return (
    <div className={`msg msg-expert${voice ? " spoken" : ""}${starter ? ` starter ${message.kind}` : ""}`} data-msg={message.id}>
      {starter && (
        <div className="starter-label">
          {message.kind === "profile"
            ? "The profession · a profile written for this app"
            : "A story · invented for this app, not an account of a real event"}
        </div>
      )}
      <ReplyMarkdown content={message.content} />
      <div className="msg-tools">
        <button
          title="Copy"
          aria-label="Copy"
          onClick={() => {
            copyText(message.content);
            toast("Copied");
          }}
        >
          <CopyIcon size={14} />
        </button>
        <ReadAloud message={message} role={who} />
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
