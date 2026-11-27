// Hearing one turn of speech, whichever service does it: OpenAI (record
// the turn, then send it for transcription with the conversation's terms
// as hints) or the device's recognizer (which listens itself). Talk uses it
// with `autoStop`, so a pause ends the turn; dictation without, so the
// person taps when they've finished.
import { roleById } from "../atlas";
import { errorText } from "../store";
import { invoke } from "../tauri";
import type { Conversation, VoicePrefs } from "../types";
import { transcribeCost } from "../ai/models";
import { logSpeech } from "../ai/usage";
import { recognizeOnDevice } from "./device";
import { startRecording, type ActiveRecording } from "./recorder";

export interface Heard {
  text: string;
  seconds: number;
  costUsd: number;
}

export interface ListenOptions {
  autoStop: boolean;
  onLevel?: (level: number) => void;
  /** Words heard so far (device recognition only). */
  onPartial?: (text: string) => void;
  /** The recording is done and is being turned into text (OpenAI only). */
  onTranscribing?: () => void;
}

export interface Listening {
  /** What was said; null if nothing was (or listening was cancelled). */
  done: Promise<Heard | null>;
  /** Stop listening and use what was heard. */
  finish: () => void;
  cancel: () => void;
}

/** Words the transcriber should expect: the profession, the field and its
 *  topics, so terms of art come back spelled as the field spells them. */
export function hintsFor(c: Conversation | null): string {
  if (!c) return "";
  const ref = roleById(c.roleId);
  const topics = ref ? ref.role.topics.map((t) => t.title).join("; ") : c.topic;
  return `A conversation with a ${c.role.toLowerCase()} (${c.field}). Topics: ${topics}.`;
}

/** Talk's limits: a turn ends after this much quiet following speech, or if
 *  nothing is said for a while; dictation runs until it's stopped, up to
 *  the longer limit. */
const PAUSE_MS = 1300;
const WAIT_MS = 9000;
const TALK_MAX_MS = 90_000;
const DICTATE_MAX_MS = 5 * 60_000;

export function listen(v: VoicePrefs, hints: string, opts: ListenOptions): Listening {
  return v.hear === "device" ? listenOnDevice(v, opts) : listenWithOpenAI(v, hints, opts);
}

function listenOnDevice(v: VoicePrefs, opts: ListenOptions): Listening {
  const started = performance.now();
  const r = recognizeOnDevice({ lang: v.language, continuous: !opts.autoStop, onPartial: opts.onPartial });
  const done = r.done.then((text) => (text ? { text, seconds: (performance.now() - started) / 1000, costUsd: 0 } : null));
  return { done, finish: r.finish, cancel: r.cancel };
}

function listenWithOpenAI(v: VoicePrefs, hints: string, opts: ListenOptions): Listening {
  let active: ActiveRecording | null = null;
  let finishWanted = false;
  let cancelled = false;
  let finish: () => void = () => {};
  const stopped = new Promise<void>((resolve) => {
    finish = () => {
      finishWanted = true;
      resolve();
    };
  });

  const done = (async (): Promise<Heard | null> => {
    active = await startRecording({
      onLevel: opts.onLevel,
      silenceMs: opts.autoStop ? PAUSE_MS : undefined,
      waitMs: opts.autoStop ? WAIT_MS : undefined,
      maxMs: opts.autoStop ? TALK_MAX_MS : DICTATE_MAX_MS,
      onAutoStop: () => finish(),
    });
    if (cancelled) {
      active.cancel();
      return null;
    }
    if (!finishWanted) await stopped;
    if (cancelled) return null;
    const rec = await active.stop();
    if (!rec.heardSpeech || rec.seconds < 0.5) return null;
    opts.onTranscribing?.();
    const meta = { mime: rec.mime, model: v.hearModel, prompt: hints, language: v.language };
    const bytes = new Uint8Array(await rec.blob.arrayBuffer());
    const out = await invoke<{ text: string; model: string }>("voice_transcribe", bytes, {
      headers: { "x-meta": encodeURIComponent(JSON.stringify(meta)) },
    });
    const costUsd = transcribeCost(v.hearModel, rec.seconds);
    logSpeech("hear", v.hearModel, rec.seconds, costUsd);
    if (cancelled) return null;
    return out.text.trim() ? { text: out.text.trim(), seconds: rec.seconds, costUsd } : null;
  })().catch((e) => {
    throw new Error(errorText(e));
  });

  return {
    done,
    finish: () => finish(),
    cancel: () => {
      cancelled = true;
      finish();
      if (active) (active as ActiveRecording).cancel();
    },
  };
}
