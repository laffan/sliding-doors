// Topics covered: an outline of the conversation so far, at the foot of the
// lexicon. The text model (Settings → AI) reads the conversation, each
// message numbered, and writes a short nested list of the topics in the
// order they came up, each line starting with the number of the message
// where it begins; that number becomes a link that scrolls the
// conversation there. Kept with the conversation, with how many messages
// it had seen, so it is only remade once the conversation has moved on.
import { newId, updateConversation } from "../conversations";
import { choiceFor, readyFor } from "../settings";
import { useApp } from "../store";
import { invokeStreaming } from "../tauri";
import type { Conversation, Outline, OutlineItem, StreamEvent, Usage } from "../types";
import { usageCost } from "./models";
import { logChat } from "./usage";

const PER_MESSAGE = 1500;
const ALL_MESSAGES = 80_000;

function outliner(c: Conversation): string {
  return `You outline conversations. The user gives you a conversation between a curious person and an expert (${c.role.toLowerCase()}, ${c.field}), each message numbered in square brackets.

Write an outline of the topics covered so far, in the order they came up: a Markdown list of 2 to 10 top-level topics, each with up to 4 indented sub-points where the conversation went into detail. Start every line with the number of the message where that topic or point is first discussed, in square brackets:

- [1] Topic
  - [4] Sub-point

Name each topic as a short noun phrase (2 to 7 words) in the field's own terms, not as a question. Cover only what was actually discussed. Output only the list.`;
}

function numbered(c: Conversation): string {
  const cap = c.messages.length * PER_MESSAGE > ALL_MESSAGES ? Math.max(300, Math.floor(ALL_MESSAGES / c.messages.length)) : PER_MESSAGE;
  return c.messages
    .map((m, i) => {
      const text = m.content.length > cap ? `${m.content.slice(0, cap)} …` : m.content;
      return `[${i + 1}] ${m.role === "user" ? "Person" : "Expert"}: ${text}`;
    })
    .join("\n\n");
}

/** The model's list, as items linked to messages. Lines it can't place
 *  (no number, or one past the end) are left out. */
export function parseOutline(text: string, c: Conversation): OutlineItem[] {
  const items: OutlineItem[] = [];
  for (const line of text.split("\n")) {
    const m = /^(\s*)[-*+]\s+\[(\d+)\]\s*(.+?)\s*$/.exec(line);
    if (!m) continue;
    const msg = c.messages[Number(m[2]) - 1];
    if (!msg) continue;
    const item: OutlineItem = { title: m[3].replace(/\*\*/g, "").replace(/[.:]$/, ""), messageId: msg.id, children: [] };
    const nested = m[1].replace(/\t/g, "  ").length >= 2;
    if (nested && items.length) items[items.length - 1].children.push(item);
    else items.push(item);
  }
  return items;
}

const running = new Set<string>();

/** Make (or remake) the outline of the open conversation. */
export async function makeOutline(): Promise<{ ok: boolean; why?: string }> {
  const { settings, keys, current: c } = useApp.getState();
  if (!settings || !c) return { ok: false };
  const ready = readyFor(settings, keys);
  if (!ready.ok) return { ok: false, why: ready.why };
  if (running.has(c.id)) return { ok: true };
  running.add(c.id);
  const { provider, model } = choiceFor(settings, keys);
  let text = "";
  let usage: Usage | undefined;
  let servedBy = model;
  try {
    await invokeStreaming<StreamEvent>(
      "ai_chat",
      {
        request: {
          requestId: newId("outline"),
          provider,
          model,
          system: outliner(c),
          messages: [{ role: "user", content: `${numbered(c)}\n\nOutline the topics covered so far.` }],
          maxTokens: 6000,
          effort: "low",
        },
      },
      "onEvent",
      (e) => {
        if (e.type === "delta") text += e.text;
        else if (e.type === "done") {
          usage = e.usage;
          if (e.model) servedBy = e.model;
        }
      },
    );
  } catch (e) {
    return { ok: false, why: String(e instanceof Error ? e.message : e).replace(/^(Error|OFFLINE):\s*/, "") };
  } finally {
    running.delete(c.id);
  }
  const cost = usageCost(servedBy, usage);
  if (usage) logChat(provider, servedBy, usage, cost, "outline");
  const items = parseOutline(text, c);
  if (!items.length) return { ok: false, why: "The outline came back empty; try Refresh" };
  const outline: Outline = { items, messages: c.messages.length, model: servedBy, ts: Date.now() };
  await updateConversation(c.id, (x) => ({ ...x, outline, costUsd: x.costUsd + cost }));
  return { ok: true };
}
