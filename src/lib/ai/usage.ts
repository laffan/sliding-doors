// The usage log (Settings → Usage, after Nudge's and Snorkle's): one entry
// per request, kept by the Rust core (src-tauri/src/usage.rs), totalled
// here by model and by local day. Five kinds of request, all counted in
// tokens: the expert's replies in text, its replies in a voice
// conversation (Realtime), the transcription of what the person says
// there, replies read aloud (Realtime, and voice samples), and the
// outline of topics covered. Costs are estimates from the price table in models.ts. Nothing
// about what was said is kept.
import { invoke } from "../tauri";
import type { Provider, Usage } from "../types";

export type UsageUse = "chat" | "voice" | "transcribe" | "read" | "outline";

export interface UsageEvent {
  atMs: number;
  use: UsageUse;
  provider: Provider;
  model: string;
  /** Tokens (audio and text together, for voice). */
  input: number;
  output: number;
  cached: number;
  costUsd: number;
  /** False when the model isn't in the price table: its cost shows as "≥". */
  priced: boolean;
}

export function logChat(provider: Provider, model: string, u: Usage, costUsd: number, use: "chat" | "outline" = "chat"): void {
  add({
    atMs: Date.now(),
    use,
    provider,
    model,
    input: u.inputTokens + u.cachedInputTokens + u.cacheWriteTokens,
    output: u.outputTokens,
    cached: u.cachedInputTokens,
    costUsd,
    priced: costUsd > 0 || u.inputTokens + u.outputTokens === 0,
  });
}

/** A Realtime response (use "voice") or the transcription of one of the
 *  person's turns (use "transcribe"). */
export function logVoice(use: "voice" | "transcribe" | "read", model: string, input: number, output: number, cached: number, costUsd: number): void {
  add({ atMs: Date.now(), use, provider: "openai", model, input, output, cached, costUsd, priced: costUsd > 0 || input + output === 0 });
}

function add(event: UsageEvent): void {
  void invoke("usage_add", { event }).catch(() => {});
}

export async function loadUsage(): Promise<UsageEvent[]> {
  return invoke<UsageEvent[]>("usage_list");
}

export async function resetUsage(): Promise<void> {
  await invoke("usage_reset");
}

export interface UsageRow {
  key: string;
  use: UsageUse;
  provider: Provider;
  model: string;
  requests: number;
  input: number;
  output: number;
  costUsd: number;
  unpriced: boolean;
}

function row(key: string, e: UsageEvent): UsageRow {
  return { key, use: e.use, provider: e.provider, model: e.model, requests: 0, input: 0, output: 0, costUsd: 0, unpriced: false };
}

function tally(r: UsageRow, e: UsageEvent): void {
  r.requests += 1;
  r.input += e.input;
  r.output += e.output;
  r.costUsd += e.costUsd;
  r.unpriced ||= !e.priced;
}

export function usageByModel(events: UsageEvent[]): UsageRow[] {
  const rows = new Map<string, UsageRow>();
  for (const e of events) {
    const key = `${e.use}:${e.provider}:${e.model}`;
    const r = rows.get(key) ?? row(key, e);
    tally(r, e);
    rows.set(key, r);
  }
  return [...rows.values()].sort((a, b) => b.costUsd - a.costUsd || b.requests - a.requests);
}

export interface UsageDay {
  key: string;
  label: string;
  costUsd: number;
  requests: number;
  unpriced: boolean;
}

export function usageByDay(events: UsageEvent[]): UsageDay[] {
  const days = new Map<string, UsageDay>();
  for (const e of events) {
    const d = new Date(e.atMs);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const day = days.get(key) ?? {
      key,
      label: d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }),
      costUsd: 0,
      requests: 0,
      unpriced: false,
    };
    day.costUsd += e.costUsd;
    day.requests += 1;
    day.unpriced ||= !e.priced;
    days.set(key, day);
  }
  return [...days.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** A row's tokens. */
export function amountOf(r: UsageRow): string {
  return `${r.input.toLocaleString()} tokens in · ${r.output.toLocaleString()} out`;
}
