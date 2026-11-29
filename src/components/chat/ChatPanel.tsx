// The open conversation. At its head, the expert (role and field) and a
// menu; then the opening question as a card with the two starters under it
// (Tell me about your work, Tell me a story from your work; each until it
// has been told), the conversation, and under the expert's latest reply a
// row of follow-ups: the moves a newcomer most needs to keep up with an
// expert, the role's next topic, and any starter not yet used.
//
// On a wide screen the composer sits under the conversation and the desk
// (Voice above the Lexicon) has the column to the right, where Nudge kept
// its document. On the iPhone the desk is the dock at the foot of the
// screen, with Type, Voice and Lexicon as its tabs. While a voice conversation is
// live its turns appear here as they're said, and the text follow-ups step
// aside.
import { useEffect, useRef, useState } from "react";
import { nextTopic } from "../../lib/ai/context";
import { askForReply, retryLast, sendMessage } from "../../lib/ai/chat";
import { formatUsd } from "../../lib/ai/models";
import { FOLLOW_UPS } from "../../lib/ai/prompts";
import { closeConversation, deleteConversation, transcript } from "../../lib/conversations";
import { useApp, usePrefs } from "../../lib/store";
import type { Conversation } from "../../lib/types";
import { endVoice } from "../../lib/voice/session";
import { BackIcon, CopyIcon, GearIcon, MoreIcon, RetryIcon, SidebarIcon, TrashIcon } from "../Icons";
import { Resizer } from "../Resizer";
import { Desk, Dock } from "../desk/Desk";
import { Composer } from "./Composer";
import { LiveBubble, MessageBubble, OpenerCard, StreamingBubble, copyText } from "./MessageBubble";
import { STARTERS, starterUsed, tellStarter } from "../../lib/starters";

function ChatHead({ conv, wide }: { conv: Conversation; wide: boolean }) {
  const [menu, setMenu] = useState(false);
  const [armed, setArmed] = useState(false);
  const sidebarOpen = usePrefs((s) => s.sidebarOpen);
  const setPref = usePrefs((s) => s.set);
  const toast = useApp((s) => s.toast);
  const total = conv.costUsd + (conv.voiceUsd ?? 0);
  const live = useApp((s) => s.voice.phase !== "off");
  const close = () => (setMenu(false), setArmed(false));
  return (
    <header className="chat-head">
      {!wide ? (
        <button className="icon-btn back" aria-label="Conversations" onClick={() => void closeConversation()}>
          <BackIcon size={22} />
        </button>
      ) : (
        !sidebarOpen && <span className="head-gap" />
      )}
      <div className="chat-who">
        <div className="chat-role">{conv.title || conv.role}</div>
        <div className="chat-field">{conv.field}</div>
      </div>
      {live && <span className="mode-badge">Voice</span>}
      <button className="icon-btn" aria-label="Conversation menu" onClick={() => setMenu((m) => !m)}>
        <MoreIcon size={20} />
      </button>
      {menu && (
        <>
          <div className="menu-scrim" onClick={close} />
          <div className="menu head-menu">
            <button
              onClick={() => {
                copyText(transcript(conv));
                toast("Conversation copied as Markdown");
                close();
              }}
            >
              <CopyIcon size={15} /> Copy conversation
            </button>
            <button onClick={() => (useApp.getState().openSettings("ai"), close())}>
              <GearIcon size={15} /> Settings
            </button>
            {wide && !sidebarOpen && (
              <button onClick={() => (setPref("sidebarOpen", true), close())}>
                <SidebarIcon size={15} /> Show conversations
              </button>
            )}
            <button
              className={armed ? "danger" : ""}
              onClick={() => {
                if (!armed) return setArmed(true);
                close();
                void deleteConversation(conv.id);
              }}
            >
              <TrashIcon size={15} /> {armed ? "Tap again to delete" : "Delete conversation"}
            </button>
            <div className="menu-note-row">
              {total > 0 ? `This conversation: ${formatUsd(total)}` : "Nothing spent yet"}
              {conv.voiceUsd > 0 && ` (voice ${formatUsd(conv.voiceUsd)})`}
            </div>
          </div>
        </>
      )}
    </header>
  );
}

/** Tell me about your work / a story from your work: their answers come
 *  from the companion files, at once (lib/starters.ts). */
function Starters({ conv, chips }: { conv: Conversation; chips?: boolean }) {
  const busy = useApp((s) => Boolean(s.streaming));
  const left = STARTERS.filter((s) => !starterUsed(conv, s.kind));
  if (!left.length) return null;
  const buttons = left.map((s) => (
    <button key={s.kind} className={chips ? "chip starter-chip" : "btn starter-btn"} disabled={busy} onClick={() => void tellStarter(s.kind)}>
      {s.label}
    </button>
  ));
  return chips ? <>{buttons}</> : <div className="starters">{buttons}</div>;
}

function FollowUps({ conv }: { conv: Conversation }) {
  const next = nextTopic(conv);
  return (
    <div className="follow-ups" aria-label="Suggested follow-ups">
      {/* By now the buttons under the opening card may have scrolled away. */}
      {conv.messages.length > 3 && <Starters conv={conv} chips />}
      {FOLLOW_UPS.map((f) => (
        <button key={f.label} className="chip" onClick={() => void sendMessage(f.text)}>
          {f.label}
        </button>
      ))}
      {next && (
        <button className="chip next" title={next.question} onClick={() => void sendMessage(next.question, { topicId: next.id })}>
          Next: {next.title}
        </button>
      )}
    </div>
  );
}

function Messages({ conv }: { conv: Conversation }) {
  const streaming = useApp((s) => (s.streaming && s.streaming.convId === conv.id ? s.streaming : null));
  const anyStreaming = useApp((s) => Boolean(s.streaming));
  const showPrompts = usePrefs((s) => s.showPrompts);
  const live = useApp((s) => s.voice.live);
  const voiceOn = useApp((s) => s.voice.phase !== "off");
  const fontSize = usePrefs((s) => s.chatFontSize);
  const scroller = useRef<HTMLDivElement>(null);
  const focus = useApp((s) => s.focusRequest);
  const stick = useRef(true);
  const messages = conv.messages;

  // Follow the conversation as it grows, unless the person has scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !stick.current) return;
    el.scrollTop = el.scrollHeight;
    // Again once the frame has laid out (the follow-ups, a late font).
    const raf = requestAnimationFrame(() => stick.current && (el.scrollTop = el.scrollHeight));
    return () => cancelAnimationFrame(raf);
  }, [messages.length, streaming?.text, streaming?.status, anyStreaming, live]);
  useEffect(() => {
    stick.current = true;
  }, [conv.id]);
  // Topics covered: scroll to the message an item points at, and light it.
  useEffect(() => {
    const el = focus && scroller.current?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(focus.id)}"]`);
    if (!el) return;
    stick.current = false;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
    const t = setTimeout(() => el.classList.remove("flash"), 1800);
    return () => clearTimeout(t);
  }, [focus]);

  const last = messages[messages.length - 1];
  // In voice mode the session answers; "No reply yet" is text mode's.
  const awaiting = last?.role === "user" && !streaming && !voiceOn;
  const who = conv.role;
  return (
    <>
      <div
        className="chat-scroll"
        ref={scroller}
        style={{ "--chat-font-size": `${fontSize}px` } as React.CSSProperties}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
      >
        <OpenerCard topic={conv.topic} question={conv.question} id={messages.find((m) => m.kind === "opener")?.id} />
        <Starters conv={conv} />
        {messages.map((m) =>
          m.kind === "opener" ? null : <MessageBubble key={m.id} message={m} who={who} />,
        )}
        {streaming && <StreamingBubble text={streaming.text} status={streaming.status} />}
        {live.map((item) => (
          <LiveBubble key={item.id} item={item} />
        ))}
        {awaiting && (
          <div className="msg-retry">
            No reply yet.{" "}
            <button className="link" disabled={anyStreaming} onClick={() => void (messages.length === 1 ? askForReply() : retryLast())}>
              <RetryIcon size={12} /> Ask again
            </button>
          </div>
        )}
        {showPrompts && last?.role === "assistant" && !anyStreaming && !voiceOn && <FollowUps conv={conv} />}
      </div>
    </>
  );
}

export function ChatPanel({ wide }: { wide: boolean }) {
  const conv = useApp((s) => s.current);
  const busy = useApp((s) => Boolean(s.streaming && s.streaming.convId === s.current?.id));
  const deskWidth = usePrefs((s) => s.deskWidth);
  const setPref = usePrefs((s) => s.set);
  const id = conv?.id;

  // A voice conversation belongs to the conversation it began in.
  useEffect(() => () => endVoice(), [id]);

  if (!conv) return null;
  if (!wide) {
    return (
      <div className="conversation narrow">
        <section className="chat">
          <ChatHead conv={conv} wide={false} />
          <Messages conv={conv} />
          <Dock busy={busy} />
        </section>
      </div>
    );
  }
  return (
    <div className="conversation wide">
      <section className="chat">
        <ChatHead conv={conv} wide />
        <Messages conv={conv} />
        <div className="chat-foot">
          <Composer busy={busy} />
        </div>
      </section>
      <Resizer onDrag={(dx) => setPref("deskWidth", Math.min(640, Math.max(300, usePrefs.getState().deskWidth - dx)))} />
      <aside className="desk-col" style={{ width: deskWidth }}>
        <Desk />
      </aside>
    </div>
  );
}
