// Voice mode: a live conversation with the expert through OpenAI's
// Realtime API, speech to speech. The session is told the expert's
// instructions and the conversation so far (instructions.ts); OpenAI hears
// the person, decides when they've finished, and answers aloud, and the
// person can interrupt by speaking. Typed text goes into the same session
// (sendVoiceText), so the transcript can be talked to or written to.
//
// The transcript: the session reports each turn as an item, in order, and
// then its words (the person's from the transcription model, often a moment
// after the expert has begun to answer; the expert's as it speaks). Items
// are kept in order here and moved into the conversation as messages
// (via: "voice") once they and every turn before them are complete, so the
// conversation's order is the order things were said. Until then they show
// as live items under the conversation.
//
// Text mode and voice mode don't mix: a question typed while a session is
// live ends the session (what was said is kept) and goes to the text model,
// which answers in text; the Voice panel then offers to resume. Resuming,
// or changing the voice, starts a new session that is told the
// conversation so far (OpenAI won't change a session's voice once it has
// spoken).
import { newId, updateConversation } from "../conversations";
import { logVoice } from "../ai/usage";
import { realtimeCost, transcribeCost, type RealtimeUsage } from "../ai/models";
import { patchVoice, voicePrefs, voiceReady } from "../settings";
import { errorText, toast, useApp, type LiveItem } from "../store";
import { isTauri } from "../tauri";
import type { ChatMessage } from "../types";
import { hintsFor, voiceInstructions } from "./instructions";
import { connectPreview } from "./preview";
import { stopReading } from "./speak";
import { connectRealtime, type RealtimeEvent, type Transport } from "./transport";

interface Item extends LiveItem {
  addedAt: number;
  /** Put into the session by the app (a question carried over from text),
   *  and already in the conversation: not added again. */
  seeded: boolean;
}

interface Session {
  convId: string;
  model: string;
  transcribeModel: string;
  transport: Transport | null;
  items: Item[];
  seeded: Set<string>;
  responding: boolean;
  ended: boolean;
  meterTimer: ReturnType<typeof setInterval> | null;
}

let session: Session | null = null;

const setVoice = (patch: Parameters<ReturnType<typeof useApp.getState>["setVoice"]>[0]) => useApp.getState().setVoice(patch);

/** A user turn whose transcript never arrives mustn't hold back the turns
 *  after it for longer than this. */
const TRANSCRIPT_WAIT_MS = 15_000;

export function voiceLive(): boolean {
  return useApp.getState().voice.phase !== "off";
}

function itemId(): string {
  return `sd_${Math.random().toString(36).slice(2, 14)}`;
}

/** Start a voice conversation in the open conversation. If it ends on a
 *  question still waiting for an answer, the expert answers it aloud. */
export async function startVoice(): Promise<void> {
  const app = useApp.getState();
  const conv = app.current;
  if (!conv || session) return;
  const ready = voiceReady(app.keys);
  if (!ready.ok) {
    setVoice({ error: ready.why ?? "" });
    return;
  }
  if (app.streaming) {
    toast("Wait for the text reply to finish, or stop it, before starting voice");
    return;
  }
  stopReading();
  const v = voicePrefs(app.settings);
  const { instructions, pending } = voiceInstructions(conv);
  const config = {
    type: "realtime",
    model: v.model,
    instructions,
    output_modalities: ["audio"],
    audio: {
      input: {
        transcription: { model: v.transcribeModel, prompt: hintsFor(conv) },
        turn_detection: { type: "semantic_vad", eagerness: v.eagerness },
        noise_reduction: v.noise === "off" ? null : { type: v.noise },
      },
      output: { voice: v.voice },
    },
  };
  const s: Session = {
    convId: conv.id,
    model: v.model,
    transcribeModel: v.transcribeModel,
    transport: null,
    items: [],
    seeded: new Set(),
    responding: false,
    ended: false,
    meterTimer: null,
  };
  session = s;
  setVoice({ phase: "connecting", turn: "listening", level: 0, muted: false, error: "", live: [] });
  try {
    const handlers = { onEvent: (e: RealtimeEvent) => session === s && handle(s, e), onClose: (why: string) => session === s && endVoice(why) };
    s.transport = isTauri ? await connectRealtime(config, handlers, { microphone: true }) : await connectPreview(config, handlers, { microphone: true });
  } catch (e) {
    if (session === s) session = null;
    setVoice({ phase: "off", error: errorText(e) });
    return;
  }
  if (s.ended) {
    s.transport.close();
    return;
  }
  setVoice({ phase: "live" });
  s.meterTimer = setInterval(() => {
    const level = s.transport?.level() ?? 0;
    if (Math.abs(level - useApp.getState().voice.level) > 0.03) setVoice({ level });
  }, 100);
  if (pending) {
    const id = itemId();
    s.seeded.add(id);
    s.transport.send({ type: "conversation.item.create", item: { id, type: "message", role: "user", content: [{ type: "input_text", text: pending }] } });
    s.transport.send({ type: "response.create" });
  }
}

/** End the session: what has been said so far goes into the conversation. */
export function endVoice(error = ""): void {
  const s = session;
  if (!s) {
    setVoice({ phase: "off", error });
    return;
  }
  s.ended = true;
  session = null;
  if (s.meterTimer) clearInterval(s.meterTimer);
  for (const it of s.items) it.done = true;
  flush(s);
  s.transport?.close();
  setVoice({ phase: "off", turn: "listening", level: 0, muted: false, error, live: [] });
}

/** Change the voice: saved for the next session, and if one is live it
 *  is started again in the new voice, carrying on the conversation. */
export async function changeVoice(voice: string): Promise<void> {
  await patchVoice({ voice });
  if (!session) return;
  endVoice();
  await startVoice();
  if (useApp.getState().voice.phase !== "off") toast(`Now speaking as ${voice.charAt(0).toUpperCase() + voice.slice(1)}`);
}

/** Stop the expert mid-answer. */
export function interrupt(): void {
  const s = session;
  if (!s?.transport) return;
  if (s.responding) s.transport.send({ type: "response.cancel" });
  s.transport.send({ type: "output_audio_buffer.clear" });
}

export function toggleMute(): void {
  const s = session;
  if (!s?.transport) return;
  const muted = !useApp.getState().voice.muted;
  s.transport.mute(muted);
  setVoice({ muted, level: 0 });
}

// ---------------------------------------------------------------- events

type Content = { type?: string; text?: string; transcript?: string | null };

function handle(s: Session, e: RealtimeEvent): void {
  const str = (k: string) => (typeof e[k] === "string" ? (e[k] as string) : "");
  switch (e.type) {
    // conversation.item.created is the beta name.
    case "conversation.item.added":
    case "conversation.item.created":
      add(s, e.item as Record<string, unknown>, str("previous_item_id"));
      break;
    case "conversation.item.input_audio_transcription.delta":
      append(s, str("item_id"), str("delta"));
      break;
    case "conversation.item.input_audio_transcription.completed": {
      settle(s, str("item_id"), str("transcript"));
      const usage = e.usage as { type?: string; input_tokens?: number; output_tokens?: number } | undefined;
      if (usage?.type === "tokens") {
        const cost = transcribeCost(s.transcribeModel, usage);
        logVoice("transcribe", s.transcribeModel, usage.input_tokens ?? 0, usage.output_tokens ?? 0, 0, cost);
        addCost(s, cost);
      }
      break;
    }
    case "conversation.item.input_audio_transcription.failed":
      settle(s, str("item_id"), null);
      break;
    case "response.output_audio_transcript.delta":
    case "response.audio_transcript.delta":
    case "response.output_text.delta":
    case "response.text.delta":
      append(s, str("item_id"), str("delta"));
      break;
    case "response.output_audio_transcript.done":
    case "response.audio_transcript.done":
      settle(s, str("item_id"), str("transcript") || null);
      break;
    case "response.output_text.done":
    case "response.text.done":
      settle(s, str("item_id"), str("text") || null);
      break;
    case "response.created":
      s.responding = true;
      if (useApp.getState().voice.turn !== "expert") setVoice({ turn: "thinking" });
      break;
    case "response.done":
      responseDone(s, e.response as { status?: string; output?: { id?: string }[]; usage?: RealtimeUsage; status_details?: { error?: { message?: string } } });
      break;
    case "input_audio_buffer.speech_started":
      setVoice({ turn: "user" });
      break;
    case "input_audio_buffer.speech_stopped":
      setVoice({ turn: "thinking" });
      break;
    case "output_audio_buffer.started":
      setVoice({ turn: "expert" });
      break;
    case "output_audio_buffer.stopped":
    case "output_audio_buffer.cleared":
      setVoice({ turn: s.responding ? "thinking" : "listening" });
      break;
    case "error": {
      const err = e.error as { message?: string; code?: string } | undefined;
      // Cancelling when nothing is being said is harmless.
      if (err?.code !== "response_cancel_not_active") toast(`Voice: ${err?.message ?? "an error from OpenAI"}`, "error");
      break;
    }
  }
  flush(s);
}

function add(s: Session, item: Record<string, unknown> | undefined, previous: string): void {
  if (!item || item.type !== "message") return;
  const role = item.role;
  if (role !== "user" && role !== "assistant") return;
  const id = String(item.id ?? "");
  if (!id || s.items.some((x) => x.id === id)) return;
  const content = (Array.isArray(item.content) ? item.content : []) as Content[];
  const typed = content.filter((c) => c.type === "input_text" || c.type === "text" || c.type === "output_text").map((c) => c.text ?? "");
  const spoken = content.filter((c) => c.type === "input_audio" || c.type === "audio" || c.type === "output_audio");
  const heard = spoken.map((c) => c.transcript ?? "").join(" ").trim();
  const it: Item = {
    id,
    role,
    text: [...typed, heard].filter(Boolean).join(" "),
    // A typed turn is complete as it arrives; spoken ones wait for their words.
    done: role === "user" && spoken.length === 0,
    addedAt: Date.now(),
    seeded: s.seeded.has(id),
  };
  const at = previous ? s.items.findIndex((x) => x.id === previous) : -1;
  if (at >= 0) s.items.splice(at + 1, 0, it);
  else s.items.push(it);
}

function append(s: Session, id: string, delta: string): void {
  const it = s.items.find((x) => x.id === id);
  if (it && !it.done) it.text += delta;
}

/** A turn's words are complete (null: keep what arrived so far). */
function settle(s: Session, id: string, text: string | null): void {
  const it = s.items.find((x) => x.id === id);
  if (!it) return;
  if (text !== null) it.text = text;
  it.done = true;
}

function responseDone(s: Session, r: { status?: string; output?: { id?: string }[]; usage?: RealtimeUsage; status_details?: { error?: { message?: string } } } | undefined): void {
  s.responding = false;
  for (const o of r?.output ?? []) {
    const it = s.items.find((x) => x.id === o.id);
    if (it) it.done = true;
  }
  if (r?.usage) {
    const u = r.usage;
    const cost = realtimeCost(s.model, u);
    logVoice("voice", s.model, u.input_tokens ?? 0, u.output_tokens ?? 0, u.input_token_details?.cached_tokens ?? 0, cost);
    addCost(s, cost);
  }
  if (r?.status === "failed") toast(`Voice: ${r.status_details?.error?.message ?? "the reply failed"}`, "error");
  if (useApp.getState().voice.turn === "thinking") setVoice({ turn: "listening" });
}

function addCost(s: Session, usd: number): void {
  addVoiceCost(s.convId, usd);
}

/** Add to a conversation's voice cost (a session's replies, a reading). */
export function addVoiceCost(convId: string, usd: number): void {
  if (usd > 0) void updateConversation(convId, (c) => ({ ...c, voiceUsd: (c.voiceUsd ?? 0) + usd }));
}

/** Move the turns that are complete, from the front, into the
 *  conversation; show the rest as live items. */
function flush(s: Session): void {
  const now = Date.now();
  s.items.forEach((it, i) => {
    if (!it.done && it.role === "user" && now - it.addedAt > TRANSCRIPT_WAIT_MS && s.items.slice(i + 1).some((x) => x.done)) it.done = true;
  });
  const ready: ChatMessage[] = [];
  while (s.items[0]?.done) {
    const it = s.items.shift()!;
    if (it.seeded || !it.text.trim()) continue;
    ready.push({
      id: newId("msg"),
      role: it.role,
      content: it.text.trim(),
      ts: Date.now(),
      via: "voice",
      provider: "openai",
      ...(it.role === "assistant" ? { model: s.model } : {}),
    });
  }
  if (ready.length) void updateConversation(s.convId, (c) => ({ ...c, messages: [...c.messages, ...ready] }));
  if (!s.ended) setVoice({ live: s.items.filter((x) => !x.seeded).map(({ id, role, text, done }) => ({ id, role, text, done })) });
}
