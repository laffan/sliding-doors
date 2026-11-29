// The shapes everything shares. A conversation is the unit of work: who
// it is with (a role from the atlas, src/lib/atlas.ts), the question it
// opened on, and the messages. It is
// stored whole as JSON by the Rust core (src-tauri/src/storage.rs), which
// reads only the fields its list needs.

export type Provider = "anthropic" | "openai";

/** The uses of a language model, each with a service and model of its own
 *  (Settings → AI). One for now: the expert's side of the conversation. */
export type UseId = "chat";

export interface UseChoice {
  provider: Provider;
  model: string;
}

/** Voice conversations (Settings → Voice): OpenAI's Realtime API, speech
 *  to speech. Kept by the Rust core with the rest of the settings; read
 *  through `voicePrefs`, which fills in what isn't set. */
export interface VoicePrefs {
  /** A Realtime model: gpt-realtime-2.1-mini or gpt-realtime-2.1. */
  model: string;
  /** One of the Realtime voices (marin, cedar, …). */
  voice: string;
  /** The model that writes down what the person says, for the transcript. */
  transcribeModel: string;
  /** How soon the expert takes its turn after the person pauses
   *  (semantic turn detection's eagerness). */
  eagerness: "auto" | "low" | "medium" | "high";
  /** Microphone noise reduction: a phone held close, a device at arm's
   *  length, or none. */
  noise: "near_field" | "far_field" | "off";
}

export interface Settings {
  uses: Partial<Record<UseId, UseChoice>>;
  voice: Partial<VoicePrefs>;
  /** The keys never come back from the Rust core once saved (these stay
   *  empty here); `KeyStatus` says which are. */
  anthropicApiKey: string;
  openaiApiKey: string;
  effort: "low" | "medium" | "high";
}

/** Which API keys are saved in the Rust core. */
export interface KeyStatus {
  anthropic: boolean;
  openai: boolean;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
  /** "opener": the question the conversation began with, shown as the
   *  opening card rather than as a bubble. "profile" and "story": the
   *  answers to the two starters, from the companion files rather than a
   *  model (lib/starters.ts). */
  kind?: "opener" | "profile" | "story";
  /** Part of a voice conversation: said aloud, or typed into it (the
   *  transcript of the Realtime session). */
  via?: "voice";
  /** The atlas topic this message asked about (the opener, or a topic
   *  taken up later from the follow-ups). */
  topicId?: string;
  provider?: Provider;
  model?: string;
  usage?: Usage;
  costUsd?: number;
}

export interface Conversation {
  id: string;
  /** The list's name for it: the role, unless renamed. */
  title: string;
  createdMs: number;
  updatedMs: number;
  /** The atlas role ("02.01") and its names, kept as they were when the
   *  conversation began. */
  roleId: string;
  role: string;
  field: string;
  /** The topic it opened on, and the question as it was asked. */
  topicId: string;
  topic: string;
  question: string;
  messages: ChatMessage[];
  /** What the conversation has cost: in text mode, and in voice mode
   *  (conversation, readings aloud). */
  costUsd: number;
  voiceUsd: number;
  /** Topics covered (lib/ai/outline.ts): made by the text model, and how
   *  many messages it had seen. */
  outline?: Outline | null;
}

export interface OutlineItem {
  title: string;
  /** The message where it is first discussed. */
  messageId: string;
  children: OutlineItem[];
}

export interface Outline {
  items: OutlineItem[];
  messages: number;
  model: string;
  ts: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  role: string;
  field: string;
  topic: string;
  createdMs: number;
  updatedMs: number;
  turns: number;
}

export type StreamEvent =
  | { type: "status"; message: string }
  | { type: "delta"; text: string }
  | { type: "done"; usage: Usage; model: string; stop: string };
