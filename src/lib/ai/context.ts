// Turning a conversation into a request: what the expert is told once
// (its instructions and the conversation's frame, the stable head the
// providers cache) and the conversation itself, with anything particular to
// this turn riding on the latest message.
import { roleById, topicsLeft } from "../atlas";
import type { Conversation } from "../types";
import { SPOKEN_TURN, expertSystem } from "./prompts";

export interface Built {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
}

/** The atlas topics a conversation has asked about so far. */
export function askedTopics(c: Conversation): string[] {
  const ids = new Set([c.topicId]);
  for (const m of c.messages) if (m.topicId) ids.add(m.topicId);
  return [...ids];
}

export function buildRequest(c: Conversation, spoken: boolean): Built {
  const ref = roleById(c.roleId);
  // The role's other topics, as they stood when the conversation began
  // (kept stable, so the cached head stays the same turn to turn).
  const others = ref ? ref.role.topics.filter((t) => t.id !== c.topicId) : [];
  const system = expertSystem(c, others);
  const messages = c.messages.map((m) => ({ role: m.role, content: m.content }));
  // Chat formats expect turns to alternate; two user messages in a row (a
  // reply that failed, then another message) are joined.
  const merged: Built["messages"] = [];
  for (const m of messages) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === m.role) prev.content = `${prev.content}\n\n${m.content}`;
    else merged.push({ ...m });
  }
  const last = merged[merged.length - 1];
  if (spoken && last?.role === "user") last.content = `${last.content}\n\n${SPOKEN_TURN}`;
  return { system, messages: merged };
}

/** The next of the role's topics to offer, after those already asked. */
export function nextTopic(c: Conversation) {
  const ref = roleById(c.roleId);
  if (!ref) return undefined;
  return topicsLeft(ref.role, askedTopics(c))[0];
}
