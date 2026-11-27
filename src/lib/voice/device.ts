// The device's own speech, free and on the device where the platform does
// it there: recognition through the Web Speech API (WebKit hands it to
// Apple's recognizer; Chromium sends it to Google's), and the system's
// voices through speechSynthesis (AVSpeechSynthesizer on iOS). Whether the
// recognizer exists inside a given web view varies, so it is checked rather
// than assumed; Settings → Voice says when it is missing.

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function deviceRecognitionSupported(): boolean {
  return typeof window !== "undefined" && recognitionCtor() !== null;
}

export function deviceSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export interface DeviceRecognition {
  done: Promise<string>;
  /** Stop listening and keep what was heard. */
  finish: () => void;
  cancel: () => void;
}

/** Listen with the device's recognizer. With `continuous` off it ends by
 *  itself at the first pause (Talk); on, it runs until `finish`
 *  (dictation). `onPartial` gets the words so far. */
export function recognizeOnDevice(opts: { lang: string; continuous: boolean; onPartial?: (text: string) => void }): DeviceRecognition {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    return { done: Promise.reject(new Error("This device offers no speech recognition here — choose OpenAI in Settings → Voice")), finish: () => {}, cancel: () => {} };
  }
  const r = new Ctor();
  r.lang = opts.lang || navigator.language || "en-US";
  r.continuous = opts.continuous;
  r.interimResults = true;
  let finals = "";
  let interim = "";
  let cancelled = false;
  const done = new Promise<string>((resolve, reject) => {
    r.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals += `${res[0].transcript} `;
        else interim += res[0].transcript;
      }
      opts.onPartial?.(`${finals}${interim}`.trim());
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        reject(new Error("Speech recognition is off for Sliding Doors — allow it in Settings → Sliding Doors, or choose OpenAI in Settings → Voice"));
      } else reject(new Error(`Speech recognition stopped (${e.error})`));
    };
    r.onend = () => resolve(cancelled ? "" : `${finals}${interim}`.trim());
  });
  r.start();
  return {
    done,
    finish: () => r.stop(),
    cancel: () => {
      cancelled = true;
      r.abort();
    },
  };
}

export function deviceVoices(): SpeechSynthesisVoice[] {
  if (!deviceSpeechSupported()) return [];
  return speechSynthesis.getVoices();
}

/** Say `text` with a system voice. Resolves when it has been said (or
 *  after a generous estimate, should the engine never report the end). */
export function speakOnDevice(text: string, opts: { voiceURI: string; rate: number }): { done: Promise<void>; stop: () => void } {
  if (!deviceSpeechSupported()) return { done: Promise.resolve(), stop: () => {} };
  const u = new SpeechSynthesisUtterance(text);
  const voice = opts.voiceURI ? speechSynthesis.getVoices().find((v) => v.voiceURI === opts.voiceURI) : undefined;
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  }
  u.rate = opts.rate;
  let end = () => {};
  const done = new Promise<void>((resolve) => {
    const limit = setTimeout(() => end(), (text.length / 12 / Math.max(0.5, opts.rate)) * 1000 * 1.6 + 3000);
    end = () => {
      clearTimeout(limit);
      resolve();
    };
    u.onend = () => end();
    u.onerror = () => end();
  });
  speechSynthesis.speak(u);
  return {
    done,
    stop: () => {
      speechSynthesis.cancel();
      end();
    },
  };
}
