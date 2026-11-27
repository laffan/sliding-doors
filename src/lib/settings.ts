// Loading and saving the settings the Rust core keeps (which model answers,
// how voice works), the status of the API keys (which the core never hands
// back once saved), and what a use of AI or of speech will take: its own
// choice if one was made, else a default that fits the keys there are.
import { invoke } from "./tauri";
import { toast, useApp } from "./store";
import type { KeyStatus, Provider, Settings, UseChoice, UseId, VoicePrefs } from "./types";

export const DEFAULT_MODEL: Record<Provider, string> = {
  anthropic: "claude-opus-5-5",
  openai: "gpt-6.2-sol",
};

export async function loadSettings(): Promise<void> {
  try {
    const [settings, keys] = await Promise.all([invoke<Settings>("load_settings"), invoke<KeyStatus>("ai_status")]);
    useApp.getState().setSettings({ ...settings, uses: settings.uses ?? {}, voice: settings.voice ?? {} });
    useApp.getState().setKeys(keys);
  } catch (e) {
    toast(`Could not load settings: ${e}`, "error");
  }
}

export async function saveSettings(next: Settings): Promise<void> {
  await invoke("save_settings", { settings: next });
  useApp.getState().setSettings(next);
}

/** Save a change to the settings now (Settings applies as it goes). */
export async function patchSettings(patch: Partial<Settings>): Promise<void> {
  const cur = useApp.getState().settings;
  if (!cur) return;
  try {
    await saveSettings({ ...cur, ...patch });
  } catch (e) {
    toast(`Could not save settings: ${e}`, "error");
  }
}

export async function patchVoice(patch: Partial<VoicePrefs>): Promise<void> {
  const cur = useApp.getState().settings;
  if (cur) await patchSettings({ voice: { ...cur.voice, ...patch } });
}

/** The service and model `id` takes: its own choice, else Anthropic if
 *  there is a key for it, else OpenAI's. */
export function choiceFor(s: Settings, keys: KeyStatus, id: UseId = "chat"): UseChoice {
  const own = s.uses?.[id];
  if (own?.provider) return { provider: own.provider, model: own.model || DEFAULT_MODEL[own.provider] };
  const provider: Provider = keys.anthropic || !keys.openai ? "anthropic" : "openai";
  return { provider, model: DEFAULT_MODEL[provider] };
}

export function providerLabel(p: Provider | "device"): string {
  return p === "anthropic" ? "Anthropic" : p === "openai" ? "OpenAI" : "This device";
}

/** Can the expert answer: is there a key for the service chosen? */
export function readyFor(s: Settings | null, keys: KeyStatus): { ok: boolean; why?: string } {
  if (!s) return { ok: false, why: "Settings are loading" };
  if (!keys.anthropic && !keys.openai) return { ok: false, why: "Add an Anthropic or OpenAI API key in Settings → AI" };
  const c = choiceFor(s, keys);
  if (!keys[c.provider]) return { ok: false, why: `Add an ${providerLabel(c.provider)} API key in Settings → AI, or choose the other service` };
  return { ok: true };
}

export const VOICE_DEFAULTS: VoicePrefs = {
  model: "gpt-realtime-2.1-mini",
  voice: "marin",
  transcribeModel: "gpt-4o-mini-transcribe",
  eagerness: "auto",
  noise: "near_field",
};

/** The voice settings in effect: those chosen, with the defaults for the
 *  rest. */
export function voicePrefs(s: Settings | null): VoicePrefs {
  return { ...VOICE_DEFAULTS, ...(s?.voice ?? {}) };
}

/** Can a voice conversation start? It runs on OpenAI's Realtime API, so it
 *  needs an OpenAI key, whichever service answers in text. */
export function voiceReady(keys: KeyStatus): { ok: boolean; why?: string } {
  return keys.openai ? { ok: true } : { ok: false, why: "Voice conversations run on OpenAI's Realtime API: add an OpenAI key in Settings → AI" };
}
