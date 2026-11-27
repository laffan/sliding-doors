// What the app knows by name and price: the language models that can
// play the expert in text, and the Realtime models that play it in voice.
// Settings → AI also lists whatever each provider offers now
// (ai_list_models), so a text model newer than this table can be picked;
// its cost then shows as unknown.
//
// Prices are USD per million tokens: text models from Anthropic's and
// OpenAI's pricing (November 2026; Nudge's catalog), Realtime and
// transcription from OpenAI's pricing page
// (developers.openai.com/api/docs/pricing, November 2026). The per-minute
// figures shown beside the Realtime models are rough: OpenAI counts a token
// per 100 ms of the person's audio and per 50 ms of the model's, and each
// reply also re-reads the conversation (mostly at the cached rate).
import type { Provider, Usage } from "../types";

export interface OnlineModel {
  id: string;
  label: string;
  provider: Provider;
  input: number;
  cachedInput: number;
  cacheWrite: number;
  output: number;
  blurb: string;
}

export const ONLINE_MODELS: OnlineModel[] = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", provider: "anthropic", input: 4, cachedInput: 0.2, cacheWrite: 5, output: 20, blurb: "Anthropic's default: deep and careful" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2", provider: "anthropic", input: 8, cachedInput: 0.2, cacheWrite: 10, output: 40, blurb: "The most capable" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", provider: "anthropic", input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10, blurb: "Quicker, and half the price of Opus" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", provider: "anthropic", input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5, blurb: "Fastest and cheapest" },
  { id: "gpt-6.2-astra", label: "GPT-6.2 Astra", provider: "openai", input: 8, cachedInput: 0.4, cacheWrite: 10, output: 40, blurb: "OpenAI's most capable" },
  { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", provider: "openai", input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10, blurb: "Speed and judgement balanced" },
  { id: "gpt-6.1-terra", label: "GPT-6.1 Terra", provider: "openai", input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5, blurb: "The everyday tier" },
  { id: "gpt-6-luna", label: "GPT-6 Luna", provider: "openai", input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5, blurb: "Cheapest" },
];

export function findOnline(id: string): OnlineModel | undefined {
  return ONLINE_MODELS.find((m) => m.id === id || id.startsWith(`${m.id}-`));
}

export function modelLabel(id: string): string {
  return findOnline(id)?.label ?? id;
}

/** What a turn cost; 0 for unknown models. */
export function usageCost(model: string, u: Usage | undefined): number {
  const m = findOnline(model);
  if (!m || !u) return 0;
  return (u.inputTokens * m.input + u.cachedInputTokens * m.cachedInput + u.cacheWriteTokens * m.cacheWrite + u.outputTokens * m.output) / 1_000_000;
}

/** A Realtime model's prices, USD per million tokens. */
export interface RealtimeModel {
  id: string;
  label: string;
  blurb: string;
  audioIn: number;
  audioCached: number;
  audioOut: number;
  textIn: number;
  textCached: number;
  textOut: number;
}

export const REALTIME_MODELS: RealtimeModel[] = [
  { id: "gpt-realtime-2.1-mini", label: "GPT Realtime 2.1 mini", blurb: "roughly 3¢ a minute of conversation", audioIn: 10, audioCached: 0.3, audioOut: 20, textIn: 0.6, textCached: 0.06, textOut: 2.4 },
  { id: "gpt-realtime-2.1", label: "GPT Realtime 2.1", blurb: "roughly 10¢ a minute; deeper answers", audioIn: 32, audioCached: 0.4, audioOut: 64, textIn: 4, textCached: 0.4, textOut: 24 },
];

/** The voices the Realtime API speaks with (marin and cedar are its own). */
export const REALTIME_VOICES = ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"];

/** The models that transcribe what the person says, for the transcript,
 *  USD per million tokens. */
export const TRANSCRIBE_MODELS = [
  { id: "gpt-4o-mini-transcribe", label: "GPT-4o mini Transcribe", blurb: "about 0.3¢ a minute", input: 1.25, output: 5 },
  { id: "gpt-4o-transcribe", label: "GPT-4o Transcribe", blurb: "about 0.6¢ a minute; better with accents and noise", input: 2.5, output: 10 },
];

/** A Realtime response's usage, as response.done reports it. */
export interface RealtimeUsage {
  input_tokens?: number;
  output_tokens?: number;
  input_token_details?: {
    text_tokens?: number;
    audio_tokens?: number;
    cached_tokens?: number;
    cached_tokens_details?: { text_tokens?: number; audio_tokens?: number };
  };
  output_token_details?: { text_tokens?: number; audio_tokens?: number };
}

export function realtimeCost(model: string, u: RealtimeUsage | undefined): number {
  const m = REALTIME_MODELS.find((x) => model === x.id || model.startsWith(`${x.id}-`));
  if (!m || !u) return 0;
  const inD = u.input_token_details ?? {};
  const cached = inD.cached_tokens_details ?? {};
  const audioCached = cached.audio_tokens ?? 0;
  const textCached = cached.text_tokens ?? 0;
  const audioIn = Math.max(0, (inD.audio_tokens ?? 0) - audioCached);
  const textIn = Math.max(0, (inD.text_tokens ?? 0) - textCached);
  const out = u.output_token_details ?? {};
  return (
    (audioIn * m.audioIn + audioCached * m.audioCached + textIn * m.textIn + textCached * m.textCached + (out.audio_tokens ?? 0) * m.audioOut + (out.text_tokens ?? 0) * m.textOut) /
    1_000_000
  );
}

/** What transcribing one of the person's turns cost, from the usage the
 *  transcription event reports (tokens), if it reports any. */
export function transcribeCost(model: string, usage: { input_tokens?: number; output_tokens?: number } | undefined): number {
  const m = TRANSCRIBE_MODELS.find((x) => x.id === model);
  if (!m || !usage) return 0;
  return ((usage.input_tokens ?? 0) * m.input + (usage.output_tokens ?? 0) * m.output) / 1_000_000;
}

export function realtimeLabel(id: string): string {
  return REALTIME_MODELS.find((m) => id === m.id || id.startsWith(`${m.id}-`))?.label ?? id;
}

/** Dollars, to the cent; amounts under a cent to four places, since a
 *  turn with a cheap model costs a fraction of one. */
export function formatUsd(n: number): string {
  if (n === 0) return "$0.00";
  if (n < 0.0001) return "<$0.0001";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}
