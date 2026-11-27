// Talk: a spoken conversation with the expert, one turn at a time.
//
//   listening → (a pause) → transcribing → thinking → speaking → listening …
//
// The big button does what the moment needs: starts listening, ends the
// turn early, or interrupts the expert (cutting the reply off where it is
// and listening again). With hands-free off, Talk waits for a tap after
// each reply instead of listening again by itself. Every turn lands in the
// conversation as text, so Talk and typing can be mixed freely.
//
// Also here: reading one reply aloud (the message's speaker button), and
// speech's share of a conversation's cost.
import { addSpeechCost, sendMessage, stopReply } from "../ai/chat";
import { speakingManner } from "../ai/prompts";
import { voicePrefs } from "../settings";
import { errorText, useApp } from "../store";
import { hintsFor, listen, type Listening } from "./listen";
import { Speaker } from "./speaker";

interface Session {
  stopped: boolean;
  interrupted: boolean;
  listening: Listening | null;
  speaker: Speaker | null;
}

let session: Session | null = null;

const set = (patch: Parameters<ReturnType<typeof useApp.getState>["setTalk"]>[0]) => useApp.getState().setTalk(patch);

/** Talk is open (its panel is showing), listening or not. */
export function talkOpen(): boolean {
  return useApp.getState().talk.phase !== "off";
}

/** Show Talk, waiting for a tap. */
export function openTalk(): void {
  if (useApp.getState().talk.phase === "off") set({ phase: "idle", heard: "", error: "", level: 0 });
}

/** The big button. */
export function tapTalk(): void {
  const { phase } = useApp.getState().talk;
  if (phase === "off" || phase === "idle") {
    session = { stopped: false, interrupted: false, listening: null, speaker: null };
    void turn(session);
  } else if (phase === "listening") {
    session?.listening?.finish();
  } else if (phase === "thinking" || phase === "speaking") {
    if (!session) return;
    session.interrupted = true;
    stopReply();
    session.speaker?.stop();
  }
}

/** Close Talk: stop listening and speaking. A reply already on its way
 *  still arrives, as text. */
export function endTalk(): void {
  if (session) {
    session.stopped = true;
    session.listening?.cancel();
    session.speaker?.stop();
    session = null;
  }
  set({ phase: "off", level: 0, heard: "", error: "" });
}

async function turn(s: Session): Promise<void> {
  const app = useApp.getState();
  const conv = app.current;
  if (!conv || s.stopped) return;
  if (app.streaming) {
    set({ phase: "idle", error: "Wait for the reply to finish, or stop it first" });
    return;
  }
  const v = voicePrefs(app.settings, app.keys);
  s.interrupted = false;
  set({ phase: "listening", heard: "", error: "", level: 0 });

  let heard;
  try {
    s.listening = listen(v, hintsFor(conv), {
      autoStop: true,
      onLevel: (level) => set({ level }),
      onPartial: (text) => set({ heard: text }),
      onTranscribing: () => set({ phase: "transcribing", level: 0 }),
    });
    heard = await s.listening.done;
  } catch (e) {
    if (!s.stopped) set({ phase: "idle", level: 0, error: errorText(e) });
    return;
  } finally {
    s.listening = null;
  }
  if (s.stopped) return;
  if (!heard) {
    set({ phase: "idle", level: 0, heard: "" });
    return;
  }
  addSpeechCost(conv.id, heard.costUsd);
  set({ phase: "thinking", level: 0, heard: heard.text });

  const speaker = v.speak === "off" ? null : new Speaker(v, speakingManner(conv.role));
  s.speaker = speaker;
  if (speaker) speaker.onStart = () => !s.stopped && set({ phase: "speaking" });
  const reply = await sendMessage(heard.text, { spoken: true, onText: (d) => speaker?.push(d) });
  if (!reply) speaker?.stop();
  else speaker?.end();
  const spoken = speaker ? await speaker.done : null;
  s.speaker = null;
  if (spoken) addSpeechCost(conv.id, spoken.costUsd);
  if (s.stopped || useApp.getState().current?.id !== conv.id) return;
  if (s.interrupted || (reply && v.handsFree)) void turn(s);
  else set({ phase: "idle", level: 0 });
}

// ---------------------------------------------------------------- read aloud

let reading: { id: string; speaker: Speaker } | null = null;
const readers = new Set<(id: string | null) => void>();

/** Which message is being read aloud, for its button to show. */
export function onReading(fn: (id: string | null) => void): () => void {
  readers.add(fn);
  return () => readers.delete(fn);
}

function announce(id: string | null): void {
  for (const fn of readers) fn(id);
}

/** Read a reply aloud, or stop reading it if it is being read. */
export async function toggleReadAloud(id: string, text: string): Promise<void> {
  const was = reading?.id;
  reading?.speaker.stop();
  reading = null;
  announce(null);
  if (was === id) return;
  const app = useApp.getState();
  const conv = app.current;
  const v = voicePrefs(app.settings, app.keys);
  const speaker = new Speaker({ ...v, speak: v.speak === "off" ? (app.keys.openai ? "openai" : "device") : v.speak }, speakingManner(conv?.role ?? "expert"));
  reading = { id, speaker };
  announce(id);
  speaker.push(text);
  speaker.end();
  const spoken = await speaker.done;
  if (conv) addSpeechCost(conv.id, spoken.costUsd);
  if (reading?.speaker === speaker) {
    reading = null;
    announce(null);
  }
}

export function stopReading(): void {
  reading?.speaker.stop();
  reading = null;
  announce(null);
}
