// Text mode: asking the expert for a reply, sending the person's
// messages, streaming the reply into the store, and stopping one midway.
// Each reply takes the service and model Settings → AI chose. (Nudge's
// chat.ts, without reviews or the on-device model.) Voice mode is separate:
// lib/voice/session.ts.
import { newId, updateConversation } from "../conversations";
import { choiceFor, readyFor } from "../settings";
import { invoke, invokeStreaming } from "../tauri";
import { errorText, toast, useApp } from "../store";
import type { ChatMessage, StreamEvent, Usage } from "../types";
import { buildRequest } from "./context";
import { usageCost } from "./models";
import { logChat } from "./usage";

export interface SendOptions {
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
    ...(opts.topicId ? { topicId: opts.topicId } : {}),
  };
  await updateConversation(app.current.id, (c) => ({ ...c, messages: [...c.messages, msg] }));
  return askForReply();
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
export async function askForReply(): Promise<ChatMessage | null> {
  const app = useApp.getState();
  const { settings, keys, current: conv } = app;
  if (!settings || !conv || app.streaming) return null;
  const ready = readyFor(settings, keys);
  if (!ready.ok) {
    toast(ready.why ?? "The expert can't answer yet", "error");
    return null;
  }
  const { provider, model } = choiceFor(settings, keys);
  const built = buildRequest(conv);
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
          maxTokens: 16000,
          effort: null,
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


