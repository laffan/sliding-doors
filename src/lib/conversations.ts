// Conversations: starting, opening, saving and deleting them. Edits land
// in the store at once and reach disk shortly after (coalesced: a streamed
// reply or a burst of note-taking is many store updates and one write), and
// any pending write is flushed before another conversation opens or the
// app is put away. (Nudge's documents.ts, for conversations.)
import type { RoleRef, Topic } from "./atlas";
import { invoke } from "./tauri";
import { toast, useApp } from "./store";
import type { Conversation, ConversationSummary } from "./types";

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function refreshList(): Promise<void> {
  try {
    useApp.getState().setList(await invoke<ConversationSummary[]>("list_conversations"));
  } catch (e) {
    toast(`Could not list conversations: ${e}`, "error");
  }
}

function blank(): Conversation {
  const now = Date.now();
  return {
    id: newId("conv"),
    title: "",
    createdMs: now,
    updatedMs: now,
    roleId: "",
    role: "",
    field: "",
    topicId: "",
    topic: "",
    question: "",
    messages: [],
    notes: "",
    costUsd: 0,
    voiceUsd: 0,
  };
}

/** A new conversation with `ref`'s role, opening on `question` (the
 *  topic's own, or as the person reworded it). It is opened, with the
 *  question as its first message; the caller asks for the reply. */
export async function startConversation(ref: RoleRef, topic: Topic, question: string): Promise<Conversation> {
  await flushSave();
  const conv: Conversation = {
    ...blank(),
    title: ref.role.name,
    roleId: ref.role.id,
    role: ref.role.name,
    field: ref.field.name,
    topicId: topic.id,
    topic: topic.title,
    question: question.trim(),
  };
  conv.messages = [{ id: newId("msg"), role: "user", kind: "opener", content: conv.question, ts: Date.now() }];
  useApp.getState().setCurrent(conv);
  await write(conv);
  remember(conv.id);
  return conv;
}

export async function openConversation(id: string): Promise<void> {
  const app = useApp.getState();
  if (app.current?.id === id) return;
  await flushSave();
  try {
    const loaded = await invoke<Conversation>("load_conversation", { id });
    // Conversations saved before a field existed get its default.
    useApp.getState().setCurrent({ ...blank(), ...loaded });
    remember(id);
  } catch (e) {
    toast(`Could not open the conversation: ${e}`, "error");
  }
}

export async function closeConversation(): Promise<void> {
  await flushSave();
  useApp.getState().setCurrent(null);
  remember("");
}

export async function deleteConversation(id: string): Promise<void> {
  const app = useApp.getState();
  if (app.current?.id === id) {
    cancelPendingSave();
    app.setCurrent(null);
    remember("");
  }
  try {
    await invoke("delete_conversation", { id });
  } catch (e) {
    toast(`Could not delete: ${e}`, "error");
  }
  await refreshList();
}

/** Change the open conversation and schedule its save. */
export function updateCurrent(fn: (c: Conversation) => Conversation): void {
  const cur = useApp.getState().current;
  if (!cur) return;
  useApp.getState().setCurrent({ ...fn(cur), updatedMs: Date.now() });
  scheduleSave();
}

/** Change conversation `id`, open or not (a reply that arrives after the
 *  person has moved to another conversation still belongs to its own). */
export async function updateConversation(id: string, fn: (c: Conversation) => Conversation): Promise<void> {
  if (useApp.getState().current?.id === id) {
    updateCurrent(fn);
    return;
  }
  try {
    const saved = await invoke<Conversation>("load_conversation", { id });
    await write({ ...fn({ ...blank(), ...saved }), updatedMs: Date.now() });
  } catch {
    // deleted meanwhile
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const c = useApp.getState().current;
    if (c) void write(c);
  }, 700);
}

function cancelPendingSave(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}

export async function flushSave(): Promise<void> {
  if (!timer) return;
  cancelPendingSave();
  const c = useApp.getState().current;
  if (c) await write(c);
}

async function write(c: Conversation): Promise<void> {
  try {
    const row = await invoke<ConversationSummary>("save_conversation", { conversation: c });
    const app = useApp.getState();
    app.setList([row, ...app.list.filter((d) => d.id !== row.id)].sort((a, b) => b.updatedMs - a.updatedMs));
  } catch (e) {
    toast(`Could not save: ${e}`, "error");
  }
}

const LAST = "sliding-doors-last";

function remember(id: string): void {
  try {
    localStorage.setItem(LAST, id);
  } catch {
    // not remembered; the app opens on the list instead
  }
}

export function lastConversationId(): string | null {
  try {
    return localStorage.getItem(LAST) || null;
  } catch {
    return null;
  }
}

/** Add a passage to the open conversation's notes, as a paragraph of its
 *  own at the end (the notes editor follows the change). */
export function appendToNotes(text: string): void {
  updateCurrent((c) => {
    const notes = c.notes.replace(/\s+$/, "");
    return { ...c, notes: `${notes ? `${notes}\n\n` : ""}${text.trim()}\n` };
  });
}

/** The conversation as Markdown, for copying out. */
export function transcript(c: Conversation): string {
  const lines = [`# ${c.title || c.role}`, "", `*${c.role} · ${c.field}* — opened on ${c.topic}`, ""];
  let voice = false;
  for (const m of c.messages) {
    if ((m.via === "voice") !== voice) {
      voice = m.via === "voice";
      lines.push(voice ? "*— voice —*" : "*— text —*", "");
    }
    lines.push(m.role === "user" ? `**You:** ${m.content}` : `**${c.role}:** ${m.content}`, "");
  }
  if (c.notes.trim()) lines.push("---", "", "## Notes", "", c.notes.trim(), "");
  return lines.join("\n");
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushSave();
  });
  window.addEventListener("beforeunload", () => void flushSave());
}
