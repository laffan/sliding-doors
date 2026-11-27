// The microphone, through the web view: getUserMedia for the stream,
// MediaRecorder for the recording (AAC in MP4 on iOS, Opus in WebM in
// Chromium; the transcription endpoint takes either), and an AnalyserNode
// for the level meter and for noticing when the person has stopped
// talking.
//
// The stream is opened per recording and closed after it, rather than held
// for the whole of Talk: while iOS has the microphone open it routes audio
// as a call (play-and-record), and the expert's voice comes out quieter.
// `navigator.audioSession` (WebKit, iOS 16.4 and later) is set to match.

export interface Recording {
  blob: Blob;
  mime: string;
  seconds: number;
  /** Whether anything louder than the room was heard. */
  heardSpeech: boolean;
}

export interface RecordOptions {
  /** The microphone's level, 0–1, about twenty times a second. */
  onLevel?: (level: number) => void;
  /** Ask to stop after speech followed by this much quiet. */
  silenceMs?: number;
  /** Ask to stop if no speech begins within this long. */
  waitMs?: number;
  /** Ask to stop after this long whatever happens. */
  maxMs?: number;
  /** Called (once) when one of the limits above is reached. */
  onAutoStop?: () => void;
}

export interface ActiveRecording {
  stop: () => Promise<Recording>;
  cancel: () => void;
}

type SessionType = "auto" | "playback" | "play-and-record";

/** Tell WebKit how the app is using audio (no-op where unsupported). */
export function setAudioSession(type: SessionType): void {
  const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (s) {
    try {
      s.type = type;
    } catch {
      // not settable here
    }
  }
}

export function micSupported(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
}

function pickMime(): string {
  const wanted = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
  return wanted.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";
}

let ctx: AudioContext | null = null;

/** One AudioContext for the app, made (and resumed) on first use, which is
 *  always a tap, so iOS lets it run. */
export function audioContext(): AudioContext {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

export async function startRecording(opts: RecordOptions = {}): Promise<ActiveRecording> {
  if (!micSupported()) throw new Error("This device's web view offers no microphone recording");
  setAudioSession("play-and-record");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    setAudioSession("auto");
    const name = (e as DOMException)?.name;
    if (name === "NotAllowedError") throw new Error("Microphone access is off for Sliding Doors — turn it on in Settings → Sliding Doors → Microphone");
    throw new Error(`The microphone could not be opened (${name || e})`);
  }
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  rec.start(250);
  const started = performance.now();

  // Level and pauses. The room's noise floor is learned as it goes; speech
  // is anything well above it.
  const ac = audioContext();
  const source = ac.createMediaStreamSource(stream);
  const analyser = ac.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let floor = 0.008;
  let speechMs = 0;
  let quietMs = 0;
  let heard = false;
  let asked = false;
  const STEP = 50;
  const ask = () => {
    if (!asked) {
      asked = true;
      opts.onAutoStop?.();
    }
  };
  const tick = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const rms = Math.sqrt(sum / buf.length);
    opts.onLevel?.(Math.min(1, rms * 9));
    const loud = rms > Math.max(0.012, floor * 2.6);
    if (loud) {
      speechMs += STEP;
      quietMs = 0;
      if (speechMs >= 200) heard = true;
    } else {
      floor = floor * 0.96 + rms * 0.04;
      quietMs += STEP;
    }
    const elapsed = performance.now() - started;
    if (opts.silenceMs && heard && quietMs >= opts.silenceMs) ask();
    if (opts.waitMs && !heard && elapsed >= opts.waitMs) ask();
    if (opts.maxMs && elapsed >= opts.maxMs) ask();
  }, STEP);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(tick);
    try {
      source.disconnect();
    } catch {
      // already
    }
    stream.getTracks().forEach((t) => t.stop());
    setAudioSession("auto");
  };

  return {
    stop: () =>
      new Promise<Recording>((resolve) => {
        const finish = () => {
          close();
          const type = rec.mimeType || mime || "audio/mp4";
          resolve({ blob: new Blob(chunks, { type }), mime: type, seconds: (performance.now() - started) / 1000, heardSpeech: heard });
        };
        if (rec.state === "inactive") finish();
        else {
          rec.onstop = finish;
          rec.stop();
        }
      }),
    cancel: () => {
      if (rec.state !== "inactive") rec.stop();
      close();
    },
  };
}
