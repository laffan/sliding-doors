// What the app knows by name and price: the language models that can
// play the expert, and the speech models that hear and speak. Settings → AI
// also lists whatever each provider offers now (ai_list_models), so a model
// newer than this table can be picked; its cost then shows as unknown.
//
// Chat prices are USD per million tokens, from Anthropic's and OpenAI's
// pricing (November 2026; Nudge's catalog). Speech prices are from OpenAI's
// pricing page (developers.openai.com/api/docs/pricing, November 2026):
// transcription is billed by the minute of audio; gpt-4o-mini-tts by
// tokens (60 cents per million in, 12 dollars per million audio out), which
// OpenAI put at about 1.5 cents a minute of speech when it launched, the
// estimate used here.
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

export interface SpeechModel {
  id: string;
  label: string;
  blurb: string;
  /** USD per minute of audio (heard, or spoken). */
  perMinute?: number;
  /** USD per million characters spoken. */
  perMillionChars?: number;
  /** Takes instructions on how to speak. */
  steerable?: boolean;
}

export const TRANSCRIBE_MODELS: SpeechModel[] = [
  { id: "gpt-4o-mini-transcribe", label: "GPT-4o mini Transcribe", perMinute: 0.003, blurb: "0.3¢ a minute" },
  { id: "gpt-4o-transcribe", label: "GPT-4o Transcribe", perMinute: 0.006, blurb: "0.6¢ a minute; better with accents and noise" },
];

export const SPEECH_MODELS: SpeechModel[] = [
  { id: "gpt-4o-mini-tts", label: "GPT-4o mini TTS", perMinute: 0.015, steerable: true, blurb: "About 1.5¢ a minute; speaks in the expert's manner" },
  { id: "tts-1", label: "TTS-1", perMillionChars: 15, blurb: "1.5¢ per thousand characters" },
  { id: "tts-1-hd", label: "TTS-1 HD", perMillionChars: 30, blurb: "3¢ per thousand characters" },
];

export const OPENAI_VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"];

/** Characters of English a minute of speech holds, roughly (about 150
 *  words), for pricing speech that is billed by the minute. */
const CHARS_PER_MINUTE = 850;

export function transcribeCost(model: string, seconds: number): number {
  const m = TRANSCRIBE_MODELS.find((x) => x.id === model);
  return m?.perMinute ? (m.perMinute * seconds) / 60 : 0;
}

export function speechCost(model: string, chars: number, rate = 1): number {
  const m = SPEECH_MODELS.find((x) => x.id === model);
  if (!m) return 0;
  if (m.perMillionChars) return (m.perMillionChars * chars) / 1_000_000;
  return ((m.perMinute ?? 0) * chars) / CHARS_PER_MINUTE / Math.max(0.5, rate);
}

/** Dollars, to the cent; amounts under a cent to four places, since a
 *  turn with a cheap model costs a fraction of one. */
export function formatUsd(n: number): string {
  if (n === 0) return "$0.00";
  if (n < 0.0001) return "<$0.0001";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}
