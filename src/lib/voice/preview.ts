// A stand-in for the Realtime connection in the browser preview (no Rust
// core, no key): it plays the server's side of the event protocol, so the
// transcript, its ordering and the voice controls can be worked on and
// tested without OpenAI. It hears one scripted turn shortly after it
// starts, answers whatever is typed into it, and, like the real service,
// reports the person's transcript a little after the expert has begun to
// answer. A reading (no microphone) reads back the text it was given,
// silently.
import type { ConnectOptions, Handlers, RealtimeEvent, Transport } from "./transport";
import { levelMeter, openMicrophone } from "./transport";

const HEARD = ["What's something you understand now that took you years to see?", "How would you explain that to someone on their first day?"];

function scripted(instructions: string, n: number): string {
  const who = /You are speaking as an? (.+?) with decades/.exec(instructions)?.[1] ?? "practitioner";
  const lines = [
    `Honestly, the thing that took me longest as a ${who} was learning which rules bend and which don't. Early on you treat every rule the same. Later you know the two or three that will hurt someone if you bend them, and you're relaxed about the rest.`,
    `I'd tell them to watch before they act. Spend the first week noticing what experienced people look at first, because that's where the judgment lives, and nobody writes it down.`,
  ];
  return `${lines[n % lines.length]} (A scripted voice reply: the preview has no connection to OpenAI.)`;
}

export async function connectPreview(session: { instructions?: string; model?: string }, h: Handlers, opts: ConnectOptions = { microphone: true }): Promise<Transport> {
  let stream: MediaStream | null = null;
  let meter: ReturnType<typeof levelMeter> | null = null;
  if (opts.microphone) {
    try {
      stream = await openMicrophone();
      meter = levelMeter(stream);
    } catch {
      // the preview runs without a microphone too
    }
  }
  let lastTyped = "";
  let closed = false;
  let muted = false;
  let lastId: string | null = null;
  let replies = 0;
  let heard = 0;
  let responding: { id: string; cancel: boolean } | null = null;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, fn: () => void) => timers.push(setTimeout(() => !closed && fn(), ms));
  const emit = (e: RealtimeEvent) => !closed && h.onEvent(e);
  const id = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
  const addItem = (item: Record<string, unknown>) => {
    emit({ type: "conversation.item.added", previous_item_id: lastId, item });
    lastId = String(item.id);
  };

  const respond = () => {
    if (responding) return;
    const rid = id("resp");
    const itemId = id("item");
    const me = { id: rid, cancel: false };
    responding = me;
    emit({ type: "response.created", response: { id: rid } });
    later(500, () => {
      addItem({ id: itemId, type: "message", role: "assistant", content: [] });
      emit({ type: "output_audio_buffer.started" });
      const text = opts.microphone ? scripted(session.instructions ?? "", replies++) : lastTyped;
      const words = text.split(/(?<= )/);
      words.forEach((w, i) =>
        later(i * 45, () => {
          if (!me.cancel) emit({ type: "response.output_audio_transcript.delta", item_id: itemId, delta: w });
        }),
      );
      later(words.length * 45 + 100, () => {
        emit({ type: "response.output_audio_transcript.done", item_id: itemId, transcript: me.cancel ? "" : text });
        emit({ type: "output_audio_buffer.stopped" });
        emit({
          type: "response.done",
          response: {
            id: rid,
            status: me.cancel ? "cancelled" : "completed",
            output: [{ id: itemId }],
            usage: { input_tokens: 2400, output_tokens: 900, input_token_details: { text_tokens: 2200, audio_tokens: 200, cached_tokens: 1800, cached_tokens_details: { text_tokens: 1800 } }, output_token_details: { text_tokens: 180, audio_tokens: 720 } },
          },
        });
        responding = null;
      });
    });
  };

  /** One turn "said" into the microphone. */
  const speak = () => {
    if (muted) return;
    const itemId = id("item");
    const text = HEARD[heard++ % HEARD.length];
    emit({ type: "input_audio_buffer.speech_started" });
    later(1200, () => {
      emit({ type: "input_audio_buffer.speech_stopped" });
      addItem({ id: itemId, type: "message", role: "user", content: [{ type: "input_audio", transcript: null }] });
      respond();
      later(900, () => {
        emit({ type: "conversation.item.input_audio_transcription.delta", item_id: itemId, delta: text });
        emit({ type: "conversation.item.input_audio_transcription.completed", item_id: itemId, transcript: text, usage: { type: "tokens", input_tokens: 60, output_tokens: 20 } });
      });
    });
  };

  later(300, () => emit({ type: "session.created", session: { model: session.model } }));
  if (opts.microphone) later(2500, speak);

  return {
    send: (e) => {
      const ev = e as { type: string; item?: Record<string, unknown> };
      if (ev.type === "conversation.item.create" && ev.item) {
        const content = (ev.item.content ?? []) as { text?: string }[];
        lastTyped = content.map((c) => c.text ?? "").join(" ");
        addItem({ id: ev.item.id ?? id("item"), ...ev.item });
      }
      else if (ev.type === "response.create") later(50, respond);
      else if (ev.type === "response.cancel" && responding) responding.cancel = true;
    },
    level: () => (meter && !muted ? meter.read() : 0),
    mute: (on) => {
      muted = on;
    },
    remote: () => null,
    close: () => {
      closed = true;
      timers.forEach(clearTimeout);
      meter?.stop();
      stream?.getTracks().forEach((t) => t.stop());
    },
  };
}
