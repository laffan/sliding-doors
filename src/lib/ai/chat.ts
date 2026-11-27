// Running the conversation: asking the expert for a reply, sending the
// person's messages, streaming the reply into the store (and, in Talk, to
// whoever speaks it), and stopping one midway. Each reply takes the service
// and model Settings → AI chose. (Nudge's chat.ts, without reviews or the
// on-device model.)
import { newId, updateConversation } from "../conversations";
import { choiceFor, readyFor, voicePrefs } from "../settings";
import { invoke, invokeStreaming } from "../tauri";
import { errorText, toast, useApp } from "../store";
import type { ChatMessage, StreamEvent, Usage } from "../types";
import { buildRequest } from "./context";
import { usageCost } from "./models";
import { logChat } from "./usage";

export interface ReplyOptions {
  /** The turn was said aloud: the reply is written to be spoken. */
  spoken?: boolean;
  /** Each piece of the reply as it arrives (Talk speaks it). */
  onText?: (delta: string) => void;
}

export interface SendOptions extends ReplyOptions {
  /** The atlas topic the message asks about (a follow-up's next topic). */
  topicId?: string;
}

/** Send the person's message and wait for the expert's reply (null when
 *  there was none: stopped, failed, or already busy). */
export async function sendMessage(text: string, opts: SendOptions = {}): Promise<ChatMessage | null> {
  const t = text.trim();
  const app = useApp.getState();
  if (!t || app.streaming || !app.current) return null;
  const msg: ChatMessage = {
    id: newId("msg"),
    role: "user",
    content: t,
    ts: Date.now(),
    ...(opts.spoken ? { via: "voice" as const } : {}),
    ...(opts.topicId ? { topicId: opts.topicId } : {}),
  };
  await updateConversation(app.current.id, (c) => ({ ...c, messages: [...c.messages, msg] }));
  return askForReply(opts);
}

/** Ask again for the last reply (after an error, or to hear it otherwise). */
export async function retryLast(): Promise<void> {
  const c = useApp.getState().current;
  if (!c || useApp.getState().streaming) return;
  const last = c.messages[c.messages.length - 1];
  if (last?.role === "assistant") await updateConversation(c.id, (x) => ({ ...x, messages: x.messages.slice(0, -1) }));
  await askForReply();
}

export function stopReply(): void {
  const s = useApp.getState().streaming;
  if (s) void invoke("ai_cancel", { id: s.requestId });
}

/** The expert's reply to the conversation as it stands. */
export async function askForReply(opts: ReplyOptions = {}): Promise<ChatMessage | null> {
  const app = useApp.getState();
  const { settings, keys, current: conv } = app;
  if (!settings || !conv || app.streaming) return null;
  const ready = readyFor(settings, keys);
  if (!ready.ok) {
    toast(ready.why ?? "The expert can't answer yet", "error");
    return null;
  }
  const { provider, model } = choiceFor(settings, keys);
  const quick = opts.spoken && voicePrefs(settings, keys).quickReplies;
  const built = buildRequest(conv, Boolean(opts.spoken));
  const requestId = newId("req");
  app.setStreaming({ convId: conv.id, requestId, text: "", status: "" });

  let text = "";
  let usage: Usage | undefined;
  let servedBy = model;
  let stop = "";
  try {
    await invokeStreaming<StreamEvent>(
      "ai_chat",
      {
        request: {
          requestId,
          provider,
          model,
          system: built.system,
          messages: built.messages,
          // Room to think before answering; replies themselves are short.
          maxTokens: opts.spoken ? 8000 : 16000,
          effort: quick ? "low" : null,
        },
      },
      "onEvent",
      (e) => {
        const s = useApp.getState().streaming;
        if (!s || s.requestId !== requestId) return;
        if (e.type === "status") useApp.getState().setStreaming({ ...s, status: e.message });
        else if (e.type === "delta") {
          text += e.text;
          useApp.getState().setStreaming({ ...s, text, status: "" });
          opts.onText?.(e.text);
        } else if (e.type === "done") {
          usage = e.usage;
          if (e.model) servedBy = e.model;
          stop = e.stop;
        }
      },
    );
  } catch (e) {
    useApp.getState().setStreaming(null);
    toast(errorText(e), "error");
    return null;
  }

  const costUsd = usageCost(servedBy, usage);
  if (usage) logChat(provider, servedBy, usage, costUsd);
  if (!text.trim()) {
    useApp.getState().setStreaming(null);
    if (stop !== "stopped") toast("The expert returned an empty reply", "error");
    return null;
  }
  const reply: ChatMessage = {
    id: newId("msg"),
    role: "assistant",
    content: stop === "stopped" ? `${text.trim()} …` : text.trim(),
    ts: Date.now(),
    provider,
    model: servedBy,
    usage,
    costUsd,
  };
  // The reply belongs to the conversation it was asked in, even if another
  // is open by the time it arrives.
  // Added before the stream is cleared, so the conversation never shows a
  // moment with neither.
  await updateConversation(conv.id, (c) => ({ ...c, messages: [...c.messages, reply], costUsd: c.costUsd + costUsd }));
  useApp.getState().setStreaming(null);
  return reply;
}

/** Add what speech cost (transcribing, or speaking a reply) to a
 *  conversation's total. */
export function addSpeechCost(convId: string, usd: number): void {
  if (usd > 0) void updateConversation(convId, (c) => ({ ...c, speechUsd: (c.speechUsd ?? 0) + usd }));
}
