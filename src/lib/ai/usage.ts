// The usage log (Settings → Usage, after Nudge's and Snorkle's): one entry
// per request, kept by the Rust core (src-tauri/src/usage.rs), totalled
// here by model and by local day. Three kinds of request: the expert's
// replies (tokens), transcription (seconds of audio heard) and speech
// (characters spoken). Costs are estimates from the price table in
// models.ts. Nothing about what was said is kept.
import { invoke } from "../tauri";
import type { Provider, Usage } from "../types";

export type UsageUse = "chat" | "hear" | "speak";

export interface UsageEvent {
  atMs: number;
  use: UsageUse;
  provider: Provider;
  model: string;
  /** Tokens, for chat. */
  input: number;
  output: number;
  cached: number;
  /** Seconds of audio, for hear; characters, for speak. */
  seconds?: number;
  chars?: number;
  costUsd: number;
  /** False when the model isn't in the price table: its cost shows as "≥". */
  priced: boolean;
}

export function logChat(provider: Provider, model: string, u: Usage, costUsd: number): void {
  add({
    atMs: Date.now(),
    use: "chat",
    provider,
    model,
    input: u.inputTokens + u.cachedInputTokens + u.cacheWriteTokens,
    output: u.outputTokens,
    cached: u.cachedInputTokens,
    costUsd,
    priced: costUsd > 0 || u.inputTokens + u.outputTokens === 0,
  });
}

export function logSpeech(use: "hear" | "speak", model: string, amount: number, costUsd: number): void {
  add({
    atMs: Date.now(),
    use,
    provider: "openai",
    model,
    input: 0,
    output: 0,
    cached: 0,
    ...(use === "hear" ? { seconds: amount } : { chars: amount }),
    costUsd,
    priced: costUsd > 0,
  });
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
  seconds: number;
  chars: number;
  costUsd: number;
  unpriced: boolean;
}

function row(key: string, e: UsageEvent): UsageRow {
  return { key, use: e.use, provider: e.provider, model: e.model, requests: 0, input: 0, output: 0, seconds: 0, chars: 0, costUsd: 0, unpriced: false };
}

function tally(r: UsageRow, e: UsageEvent): void {
  r.requests += 1;
  r.input += e.input;
  r.output += e.output;
  r.seconds += e.seconds ?? 0;
  r.chars += e.chars ?? 0;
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

/** What a row's amount is, in its own unit. */
export function amountOf(r: UsageRow): string {
  if (r.use === "hear") return r.seconds >= 90 ? `${(r.seconds / 60).toFixed(1)} min heard` : `${Math.round(r.seconds)} s heard`;
  if (r.use === "speak") return `${r.chars.toLocaleString()} characters spoken`;
  return `${r.input.toLocaleString()} in · ${r.output.toLocaleString()} out`;
}
