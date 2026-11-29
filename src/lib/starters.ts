// The two starters every conversation offers: "Tell me about your work"
// (the role's profile) and "Tell me a story from your work" (its invented
// story). Their answers come from the companion files (data/), not from a
// model: they go into the conversation at once, at no cost, marked as what
// they are, and from then on are part of what the expert (text or voice)
// has said. A starter typed or pressed during voice pauses it, as a typed
// question does.
import { roleDetail } from "./atlas";
import { newId, updateConversation } from "./conversations";
import { toast, useApp } from "./store";
import type { ChatMessage, Conversation } from "./types";
import { endVoice } from "./voice/session";

export type StarterKind = "profile" | "story";

export const STARTERS: { kind: StarterKind; label: string }[] = [
  { kind: "profile", label: "Tell me about your work" },
  { kind: "story", label: "Tell me a story from your work" },
];

export function starterUsed(c: Conversation, kind: StarterKind): boolean {
  return c.messages.some((m) => m.kind === kind);
}

export async function tellStarter(kind: StarterKind): Promise<void> {
  const app = useApp.getState();
  const c = app.current;
  if (!c || app.streaming) return;
  const d = await roleDetail(c.roleId);
  if (!d) {
    toast("This profession's profile and story aren't available", "error");
    return;
  }
  if (app.voice.phase !== "off") endVoice();
  const label = STARTERS.find((s) => s.kind === kind)!.label;
  const ts = Date.now();
  const asked: ChatMessage = { id: newId("msg"), role: "user", content: `${label}.`, ts };
  const told: ChatMessage = {
    id: newId("msg"),
    role: "assistant",
    kind,
    content: kind === "profile" ? d.profile : `**${d.story.title}**\n\n${d.story.text}`,
    ts: ts + 1,
  };
  await updateConversation(c.id, (x) => ({ ...x, messages: [...x.messages, asked, told] }));
}
