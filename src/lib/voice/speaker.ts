// Speaking the expert's reply as it streams in. Text arrives in pieces;
// it is cut at sentence ends into chunks, each chunk is synthesized as soon
// as it is complete (OpenAI's speech endpoint, or a system voice), and the
// chunks play one after another, so the first sentence is heard while the
// rest is still being written. The first chunk is kept short to start
// sooner; later ones are longer, which reads more naturally and costs fewer
// requests.
import { errorText, toast } from "../store";
import { invoke } from "../tauri";
import type { VoicePrefs } from "../types";
import { speechCost } from "../ai/models";
import { logSpeech } from "../ai/usage";
import { deviceSpeechSupported, speakOnDevice } from "./device";
import { setAudioSession } from "./recorder";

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

/** Where `buf` can be cut after a whole sentence, at or past `min`
 *  characters; -1 if not yet. */
function sentenceCut(buf: string, min: number): number {
  const re = /[.!?…:;]["'”’)\]]*\s+|\n{2,}/g;
  let cut = -1;
  for (let m = re.exec(buf); m; m = re.exec(buf)) {
    const end = m.index + m[0].length;
    if (end >= min) return end;
    cut = end;
  }
  return cut >= min ? cut : -1;
}

interface Chunk {
  text: string;
  audio?: Promise<Blob | null>;
}

export interface Spoken {
  chars: number;
  costUsd: number;
}

export class Speaker {
  private buf = "";
  private queue: Chunk[] = [];
  private ended = false;
  private stopped = false;
  private playing = false;
  private started = false;
  private chars = 0;
  private useDevice: boolean;
  private audio: HTMLAudioElement | null = null;
  private deviceStop: (() => void) | null = null;
  private wake: (() => void) | null = null;
  private resolveDone!: (s: Spoken) => void;
  readonly done: Promise<Spoken>;
  /** Called when the first sound starts. */
  onStart: (() => void) | null = null;

  constructor(
    private prefs: VoicePrefs,
    private manner: string,
  ) {
    this.useDevice = prefs.speak === "device";
    this.done = new Promise((r) => (this.resolveDone = r));
    void this.run();
  }

  push(delta: string): void {
    if (this.stopped) return;
    this.buf += delta;
    for (;;) {
      const cut = sentenceCut(this.buf, this.queue.length || this.started ? 180 : 24);
      if (cut < 0) break;
      this.enqueue(this.buf.slice(0, cut));
      this.buf = this.buf.slice(cut);
    }
  }

  /** The whole reply has arrived: speak what's left. */
  end(): void {
    if (this.stopped) return;
    if (this.buf.trim()) this.enqueue(this.buf);
    this.buf = "";
    this.ended = true;
    this.wake?.();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.queue = [];
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
    }
    this.deviceStop?.();
    this.wake?.();
  }

  private enqueue(raw: string): void {
    const text = speakable(raw);
    if (!/[\p{L}\p{N}]/u.test(text)) return;
    const chunk: Chunk = { text };
    if (!this.useDevice) chunk.audio = this.synthesize(text);
    this.queue.push(chunk);
    this.wake?.();
  }

  private async synthesize(text: string): Promise<Blob | null> {
    try {
      const bytes = await invoke<ArrayBuffer>("voice_speak", {
        request: {
          text,
          model: this.prefs.speakModel,
          voice: this.prefs.voice,
          instructions: this.manner,
          speed: this.prefs.rate === 1 ? null : this.prefs.rate,
        },
      });
      this.chars += text.length;
      return new Blob([bytes], { type: "audio/mpeg" });
    } catch (e) {
      if (!this.stopped && !this.useDevice) {
        // Carry on with the system's voice rather than fall silent.
        this.useDevice = deviceSpeechSupported();
        toast(`${errorText(e)}${this.useDevice ? " — using the device's voice" : ""}`, "error");
      }
      return null;
    }
  }

  private async run(): Promise<void> {
    while (!this.stopped) {
      const next = this.queue.shift();
      if (!next) {
        if (this.ended) break;
        await new Promise<void>((r) => (this.wake = r));
        this.wake = null;
        continue;
      }
      const blob = next.audio ? await next.audio : null;
      if (this.stopped) break;
      if (!this.started) {
        this.started = true;
        setAudioSession("playback");
        this.onStart?.();
      }
      if (blob) await this.play(blob);
      else if (this.useDevice || next.audio) await this.sayOnDevice(next.text);
    }
    setAudioSession("auto");
    const costUsd = this.chars ? speechCost(this.prefs.speakModel, this.chars, this.prefs.rate) : 0;
    if (this.chars) logSpeech("speak", this.prefs.speakModel, this.chars, costUsd);
    this.resolveDone({ chars: this.chars, costUsd });
  }

  private play(blob: Blob): Promise<void> {
    const url = URL.createObjectURL(blob);
    const audio = (this.audio ??= new Audio());
    this.playing = true;
    return new Promise<void>((resolve) => {
      const done = () => {
        audio.onended = audio.onerror = audio.onpause = null;
        URL.revokeObjectURL(url);
        this.playing = false;
        resolve();
      };
      audio.onended = done;
      audio.onerror = done;
      audio.onpause = () => {
        if (this.stopped) done();
      };
      audio.src = url;
      audio.play().catch(done);
    });
  }

  private async sayOnDevice(text: string): Promise<void> {
    if (!deviceSpeechSupported()) return;
    const s = speakOnDevice(text, { voiceURI: this.prefs.deviceVoice, rate: this.prefs.rate });
    this.deviceStop = s.stop;
    await s.done;
    this.deviceStop = null;
  }

  get isPlaying(): boolean {
    return this.playing;
  }
}
