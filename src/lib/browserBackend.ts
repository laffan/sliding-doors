// A stand-in for the Rust core when the interface runs in a plain browser:
// conversations and settings in localStorage, and a scripted expert in
// place of the text models (voice has its own stand-in,
// lib/voice/preview.ts). It exists so the UI can be developed and tested
// without the native shell; inside the app it is never called.
import type { ConversationSummary, KeyStatus, Settings, StreamEvent } from "./types";

const LS = "sliding-doors-browser-";

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(LS + key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(LS + key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the stand-in just forgets
  }
}

const DEFAULT_SETTINGS: Settings = { uses: {}, voice: {}, anthropicApiKey: "", openaiApiKey: "", effort: "medium" };

function summary(c: Record<string, unknown>): ConversationSummary {
  return {
    id: String(c.id),
    title: String(c.title ?? ""),
    role: String(c.role ?? ""),
    field: String(c.field ?? ""),
    topic: String(c.topic ?? ""),
    createdMs: Number(c.createdMs ?? 0),
    updatedMs: Number(c.updatedMs ?? 0),
    turns: Array.isArray(c.messages) ? c.messages.length : 0,
    hasNotes: Boolean(String(c.notes ?? "").trim()),
  };
}

function keyStatus(): KeyStatus {
  const st = read<Partial<Settings>>("settings", {});
  return { anthropic: Boolean(st.anthropicApiKey), openai: Boolean(st.openaiApiKey) };
}

export async function browserInvoke<T>(cmd: string, args: unknown = {}, _options?: unknown): Promise<T> {
  const a = (args ?? {}) as Record<string, unknown>;
  const convs = read<Record<string, Record<string, unknown>>>("conversations", {});
  switch (cmd) {
    case "load_settings":
      return { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>("settings", {}), anthropicApiKey: "", openaiApiKey: "" } as T;
    case "save_settings": {
      // Keys stay where ai_set_key put them, as in the app.
      const keys = read<Partial<Settings>>("settings", {});
      write("settings", { ...(a.settings as Settings), anthropicApiKey: keys.anthropicApiKey ?? "", openaiApiKey: keys.openaiApiKey ?? "" });
      return undefined as T;
    }
    case "ai_status":
      return keyStatus() as T;
    case "ai_set_key":
    case "ai_delete_key": {
      const st = read<Partial<Settings>>("settings", {});
      const field = a.provider === "openai" ? "openaiApiKey" : "anthropicApiKey";
      write("settings", { ...st, [field]: cmd === "ai_set_key" ? String(a.key ?? "").trim() : "" });
      return keyStatus() as T;
    }
    case "usage_add":
      write("usage", [...read<unknown[]>("usage", []), a.event]);
      return undefined as T;
    case "usage_list":
      return read("usage", []) as T;
    case "usage_reset":
      write("usage", []);
      return undefined as T;
    case "list_conversations":
      return Object.values(convs)
        .map(summary)
        .sort((x, y) => y.updatedMs - x.updatedMs) as T;
    case "load_conversation": {
      const c = convs[String(a.id)];
      if (!c) throw new Error("That conversation could not be found");
      return c as T;
    }
    case "save_conversation": {
      const c = a.conversation as Record<string, unknown>;
      convs[String(c.id)] = c;
      write("conversations", convs);
      return summary(c) as T;
    }
    case "delete_conversation":
      delete convs[String(a.id)];
      write("conversations", convs);
      return undefined as T;
    case "ai_cancel":
      stopped = true;
      return undefined as T;
    case "voice_connect":
      // The preview's voice sessions run on lib/voice/preview.ts instead.
      throw new Error("Voice conversations need the app");
    case "ai_list_models":
      throw new Error("Model lists need the app");
    default:
      throw new Error(`“${cmd}” is only available in the app`);
  }
}

let stopped = false;

function scripted(role: string, field: string, turn: number): string {
  const r = role || "practitioner";
  const lines = [
    `That's the right place to start, because it's where people in ${field || "my field"} stop following the textbook. The textbook gives you a rule; practice gives you a feel for when the rule is about to fail you. As a ${r}, most of my judgment goes into noticing those moments early — the small signal that says this case isn't the ordinary one. Which part of that would you like to dig into: how we notice, or what we do once we have?`,
    `Here's a concrete version. Picture two cases that look identical on paper. One of them is fine; the other is heading for trouble, and the only difference is something you learn to see after years of being wrong about it. We have a name for that kind of hunch, and we argue about whether it can be taught or only earned.`,
    `People in my field genuinely disagree here. One camp says the formal method is the protection against our own overconfidence; the other says the method only works because experienced people quietly override it. I lean toward the second, but I've seen it go badly both ways.`,
  ];
  return `${lines[turn % lines.length]}\n\n_(A scripted reply: the browser preview has no model.)_`;
}

export async function browserStream(cmd: string, args: Record<string, unknown>, onEvent: (e: unknown) => void): Promise<void> {
  if (cmd !== "ai_chat") throw new Error(`“${cmd}” is only available in the app`);
  stopped = false;
  const req = args.request as { model: string; system: string; messages: { role: string; content: string }[] };
  if (req.system.startsWith("You outline conversations")) return scriptedOutline(req.messages[0]?.content ?? "", req.model, onEvent);
  const who = /You are speaking as an? (.+?) with decades of practice in (.+?):/.exec(req.system);
  const turn = req.messages.filter((m) => m.role === "assistant").length;
  const text = scripted(who?.[1] ?? "", who?.[2] ?? "", turn);
  const send = (e: StreamEvent) => onEvent(e);
  send({ type: "status", message: "Thinking…" });
  await new Promise((r) => setTimeout(r, 400));
  for (const word of text.split(/(?<= )/)) {
    if (stopped) break;
    send({ type: "delta", text: word });
    await new Promise((r) => setTimeout(r, 14));
  }
  send({
    type: "done",
    usage: { inputTokens: 1400, outputTokens: text.length >> 2, cachedInputTokens: 0, cacheWriteTokens: 0 },
    // As the app would: the model asked for, so its cost can be estimated.
    model: req.model || "preview",
    stop: stopped ? "stopped" : "end_turn",
  });
}

/** The preview's outline: each of the person's messages a topic, each of
 *  the expert's a point under it (its first words). */
function scriptedOutline(transcript: string, model: string, onEvent: (e: unknown) => void): Promise<void> {
  const lines: string[] = [];
  for (const m of transcript.matchAll(/^\[(\d+)\] (Person|Expert): (.+)$/gm)) {
    const words = m[3].replace(/[_*]/g, "").split(/\s+/).slice(0, 6).join(" ").replace(/[,.;:?!]+$/, "");
    lines.push(m[2] === "Person" ? `- [${m[1]}] ${words}` : `  - [${m[1]}] ${words}`);
  }
  const text = lines.join("\n");
  onEvent({ type: "delta", text } satisfies StreamEvent);
  onEvent({ type: "done", usage: { inputTokens: transcript.length >> 2, outputTokens: text.length >> 2, cachedInputTokens: 0, cacheWriteTokens: 0 }, model: model || "preview", stop: "end_turn" } satisfies StreamEvent);
  return new Promise((r) => setTimeout(r, 300));
}
