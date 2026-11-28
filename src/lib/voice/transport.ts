// The connection to OpenAI's Realtime API, over WebRTC (as OpenAI
// recommends for browsers and mobile). The web view opens the microphone
// and makes the offer; the Rust core exchanges it for OpenAI's answer with
// the saved key (voice_connect, src-tauri/src/voice.rs); then the
// microphone, the expert's voice and the "oai-events" data channel run
// directly between the web view and OpenAI. The data channel carries the
// session's events both ways as JSON (lib/voice/session.ts reads them).
//
// Without the microphone (reading a reply aloud, a voice sample) the
// connection sends a silent track instead, so no permission is asked, and
// the session's turn detection is off.
//
// In a plain browser (the preview) there is no Rust core and no key: a
// stand-in (preview.ts) plays the same events.
import { invoke } from "../tauri";

export type RealtimeEvent = { type: string; [key: string]: unknown };

export interface Transport {
  send: (event: object) => void;
  /** The microphone's level, 0–1. */
  level: () => number;
  mute: (on: boolean) => void;
  /** The expert's audio as it arrives (for keeping a copy of a reading). */
  remote: () => MediaStream | null;
  close: () => void;
}

export type Handlers = { onEvent: (e: RealtimeEvent) => void; onClose: (why: string) => void };

export interface ConnectOptions {
  /** Open the microphone (a conversation), or send silence (a reading). */
  microphone: boolean;
}

function audioContextCtor(): typeof AudioContext {
  return window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
}

/** A track of silence, for a connection that only listens. */
function silentStream(): { stream: MediaStream; stop: () => void } {
  const ctx = new (audioContextCtor())();
  const dest = ctx.createMediaStreamDestination();
  return { stream: dest.stream, stop: () => void ctx.close().catch(() => {}) };
}

type SessionType = "auto" | "playback" | "play-and-record";

/** Tell WebKit how the app is using audio (iOS 16.4+; no-op elsewhere). */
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

export async function openMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This device's web view offers no microphone");
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === "NotAllowedError") throw new Error("Microphone access is off for Sliding Doors — turn it on in Settings → Sliding Doors → Microphone");
    throw new Error(`The microphone could not be opened (${name || e})`);
  }
}

/** The microphone's level, read on demand. */
export function levelMeter(stream: MediaStream): { read: () => number; stop: () => void } {
  const ctx = new (audioContextCtor())();
  void ctx.resume().catch(() => {});
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  return {
    read: () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      return Math.min(1, Math.sqrt(sum / buf.length) * 9);
    },
    stop: () => {
      source.disconnect();
      void ctx.close().catch(() => {});
    },
  };
}

export async function connectRealtime(session: object, h: Handlers, opts: ConnectOptions = { microphone: true }): Promise<Transport> {
  setAudioSession(opts.microphone ? "play-and-record" : "playback");
  const silent = opts.microphone ? null : silentStream();
  const mic = silent ? silent.stream : await openMicrophone();
  const pc = new RTCPeerConnection();
  const speaker = document.createElement("audio");
  speaker.autoplay = true;
  speaker.setAttribute("playsinline", "");
  speaker.style.display = "none";
  document.body.appendChild(speaker);
  let meter: ReturnType<typeof levelMeter> | null = null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    meter?.stop();
    silent?.stop();
    mic.getTracks().forEach((t) => t.stop());
    pc.getSenders().forEach((s) => s.track?.stop());
    pc.close();
    speaker.srcObject = null;
    speaker.remove();
    setAudioSession("auto");
  };

  try {
    pc.ontrack = (e) => {
      speaker.srcObject = e.streams[0];
      void speaker.play().catch(() => {});
    };
    const track = mic.getAudioTracks()[0];
    pc.addTrack(track, mic);
    const channel = pc.createDataChannel("oai-events");
    channel.onmessage = (m) => {
      try {
        h.onEvent(JSON.parse(String(m.data)) as RealtimeEvent);
      } catch {
        // not an event
      }
    };
    const opened = new Promise<void>((resolve, reject) => {
      channel.onopen = () => resolve();
      setTimeout(() => reject(new Error("The voice connection didn't open — check the network and try again")), 20_000);
    });
    channel.onclose = () => !closed && h.onClose("The voice connection closed");
    pc.onconnectionstatechange = () => {
      if (!closed && (pc.connectionState === "failed" || pc.connectionState === "closed")) h.onClose("The voice connection was lost");
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const answer = await invoke<string>("voice_connect", { request: { sdp: offer.sdp, session } });
    await pc.setRemoteDescription({ type: "answer", sdp: answer });
    await opened;
    if (opts.microphone) meter = levelMeter(mic);
    return {
      send: (e) => channel.readyState === "open" && channel.send(JSON.stringify(e)),
      level: () => (meter && track.enabled ? meter.read() : 0),
      mute: (on) => {
        track.enabled = !on;
      },
      remote: () => (speaker.srcObject as MediaStream | null) ?? null,
      close,
    };
  } catch (e) {
    close();
    throw e;
  }
}
