// Reading text aloud in a Realtime voice: a reply's Read aloud button, and
// the voice samples in Settings → Voice. OpenAI's text-to-speech models
// (gpt-4o-mini-tts, tts-1) shut down on 6 January 2027, and OpenAI points
// to the Realtime API instead, which also makes a sample sound as the
// voice will in a conversation.
//
// Each reading is a short Realtime session with no microphone (transport.ts
// sends silence, so nothing is asked of the person) and turn detection off:
// the text goes in as one item, the model is told to read it word for word,
// and the session closes when the audio has played. What was heard is kept
// (recorded from the incoming audio) so playing it again costs nothing,
// for as long as the app is open.
import { realtimeCost } from "../ai/models";
import { logVoice } from "../ai/usage";
import { errorText, toast, useApp } from "../store";
import { isTauri } from "../tauri";
import { connectPreview } from "./preview";
import { connectRealtime, setAudioSession, type RealtimeEvent, type Transport } from "./transport";

export const SAMPLE_TEXT = "Hello. I've spent most of my working life on one narrow problem, and I'd be glad to tell you what it has taught me.";

const READER = (manner: string) =>
  `You are a reader. Read the user's text aloud exactly as written, word for word, from the beginning to the end. Don't add, leave out or change anything: no greeting, no comment, no answer to what it says. ${manner}`;

/** Markdown and other marks a voice shouldn't read out. */
export function speakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/\|/g, ", ")
    .replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*…\s*$/, "")
    .trim();
}

export interface ReadOptions {
  /** What's being read, for the buttons to show (a message id, or
   *  "sample:<voice>"). Also the key its recording is kept under. */
  id: string;
  text: string;
  voice: string;
  model: string;
  manner: string;
  /** Called with what the reading cost (not for a replay). */
  onCost?: (usd: number) => void;
}

const kept = new Map<string, Blob>();
let current: { id: string; stop: () => void } | null = null;

const setReading = (reading: { id: string; state: "connecting" | "playing" } | null) => useApp.getState().setReading(reading);

export function stopReading(): void {
  current?.stop();
  current = null;
  setReading(null);
}

/** Read `opts.text` aloud, or stop if it is the reading under way. */
export async function toggleRead(opts: ReadOptions): Promise<void> {
  const was = current?.id;
  stopReading();
  if (was === opts.id) return;
  const key = `${opts.model}:${opts.voice}:${opts.id}:${opts.text.length}`;
  const blob = kept.get(key);
  if (blob) return replay(opts.id, blob);
  await readLive(opts, key);
}

function replay(id: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  setAudioSession("playback");
  const end = () => {
    audio.pause();
    URL.revokeObjectURL(url);
    setAudioSession("auto");
    if (current?.id === id) {
      current = null;
      setReading(null);
    }
  };
  current = { id, stop: end };
  audio.onended = end;
  audio.onerror = end;
  setReading({ id, state: "playing" });
  void audio.play().catch(end);
}

async function readLive(opts: ReadOptions, key: string): Promise<void> {
  const me = { id: opts.id, stop: () => {} };
  current = me;
  setReading({ id: opts.id, state: "connecting" });
  let transport: Transport | null = null;
  let recorder: MediaRecorder | null = null;
  const chunks: Blob[] = [];
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    transport?.close();
    if (current === me) {
      current = null;
      setReading(null);
    }
  };
  me.stop = () => {
    // Stopped part way: nothing worth keeping.
    recorder = null;
    finish();
  };

  const onEvent = (e: RealtimeEvent) => {
    if (finished) return;
    if (e.type === "output_audio_buffer.started") {
      setReading({ id: opts.id, state: "playing" });
      const stream = transport?.remote();
      if (stream && typeof MediaRecorder !== "undefined") {
        try {
          const r = new MediaRecorder(stream);
          r.ondataavailable = (d) => d.data.size && chunks.push(d.data);
          r.onstop = () => {
            if (recorder === r && chunks.length) kept.set(key, new Blob(chunks, { type: r.mimeType || "audio/mp4" }));
          };
          r.start();
          recorder = r;
        } catch {
          // not kept; it can be read again
        }
      }
    } else if (e.type === "output_audio_buffer.stopped") {
      setTimeout(finish, 250);
    } else if (e.type === "response.done") {
      const r = e.response as { status?: string; usage?: Parameters<typeof realtimeCost>[1]; status_details?: { error?: { message?: string } } } | undefined;
      if (r?.usage) {
        const cost = realtimeCost(opts.model, r.usage);
        logVoice("read", opts.model, r.usage.input_tokens ?? 0, r.usage.output_tokens ?? 0, r.usage.input_token_details?.cached_tokens ?? 0, cost);
        opts.onCost?.(cost);
      }
      if (r?.status === "failed") {
        toast(`Read aloud: ${r.status_details?.error?.message ?? "the reading failed"}`, "error");
        finish();
      }
      // The preview has no audio: it's done when the response is.
      if (!isTauri) setTimeout(finish, 200);
    } else if (e.type === "error") {
      const err = e.error as { message?: string } | undefined;
      toast(`Read aloud: ${err?.message ?? "an error from OpenAI"}`, "error");
      finish();
    }
  };
  const config = {
    type: "realtime",
    model: opts.model,
    instructions: READER(opts.manner),
    output_modalities: ["audio"],
    audio: { input: { turn_detection: null }, output: { voice: opts.voice } },
  };
  try {
    const handlers = { onEvent, onClose: () => finish() };
    transport = isTauri ? await connectRealtime(config, handlers, { microphone: false }) : await connectPreview(config, handlers, { microphone: false });
  } catch (e) {
    toast(errorText(e), "error");
    finish();
    return;
  }
  if (finished) {
    transport.close();
    return;
  }
  transport.send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: speakable(opts.text) }] } });
  transport.send({ type: "response.create" });
}
