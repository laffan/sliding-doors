// Dictation: speak instead of typing, into the composer or the notes. The
// microphone button starts listening and a second tap stops; what was said
// is put in as text, to be read over before it's sent (a dictated message
// counts as typed). Uses the same hearing as Talk (Settings → Voice).
import { useEffect, useRef, useState } from "react";
import { addSpeechCost } from "../ai/chat";
import { voicePrefs } from "../settings";
import { errorText, toast, useApp } from "../store";
import { hintsFor, listen, type Listening } from "./listen";
import { stopReading } from "./talk";

export type DictationState = "idle" | "listening" | "transcribing";

export function useDictation(onText: (text: string) => void) {
  const [state, setState] = useState<DictationState>("idle");
  const [level, setLevel] = useState(0);
  const [partial, setPartial] = useState("");
  const active = useRef<Listening | null>(null);
  const deliver = useRef(onText);
  deliver.current = onText;

  useEffect(() => () => active.current?.cancel(), []);

  const toggle = async () => {
    if (state === "listening") {
      active.current?.finish();
      return;
    }
    if (state !== "idle") return;
    const app = useApp.getState();
    const phase = app.talk.phase;
    if (phase === "listening" || phase === "transcribing") {
      toast("Talk is listening — finish there first");
      return;
    }
    stopReading();
    const conv = app.current;
    setState("listening");
    try {
      const l = listen(voicePrefs(app.settings, app.keys), hintsFor(conv), {
        autoStop: false,
        onLevel: setLevel,
        onPartial: setPartial,
        onTranscribing: () => setState("transcribing"),
      });
      active.current = l;
      const heard = await l.done;
      if (heard) {
        deliver.current(heard.text);
        if (conv) addSpeechCost(conv.id, heard.costUsd);
      }
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      active.current = null;
      setState("idle");
      setLevel(0);
      setPartial("");
    }
  };

  const cancel = () => active.current?.cancel();
  return { state, level, partial, toggle, cancel };
}
