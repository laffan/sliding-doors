// The shapes everything shares. A conversation is the unit of work: who
// it is with (a role from the atlas, src/lib/atlas.ts), the question it
// opened on, the messages, and the notes taken along the way. It is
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

/** How speech is heard and spoken (Settings → Voice). Kept by the Rust
 *  core with the rest of the settings; read through `voicePrefs`, which
 *  fills in what isn't set. */
export interface VoicePrefs {
  /** Who turns speech into text: OpenAI's transcription, or the device's
   *  own recognizer (free, where the web view offers one). */
  hear: "openai" | "device";
  hearModel: string;
  /** Who speaks the expert's replies in Talk, or nobody. */
  speak: "openai" | "device" | "off";
  speakModel: string;
  /** An OpenAI voice. */
  voice: string;
  /** A device voice (its voiceURI), or "" for the system's default. */
  deviceVoice: string;
  /** Speaking rate, 0.75–1.5. */
  rate: number;
  /** In Talk, listen again as soon as the expert has finished speaking. */
  handsFree: boolean;
  /** Spoken turns ask Claude for less deliberation, to answer sooner. */
  quickReplies: boolean;
  /** ISO-639-1 code for transcription, or "" to let the model tell. */
  language: string;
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
   *  opening card rather than as a bubble. */
  kind?: "opener";
  /** Said aloud in Talk rather than typed (dictated text counts as typed:
   *  it was read over before it was sent). */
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
  /** The notes taken alongside, as Markdown. */
  notes: string;
  /** What the conversation has cost: the expert's replies, and speech
   *  (transcription and spoken replies). */
  costUsd: number;
  speechUsd: number;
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
  hasNotes: boolean;
}

export type StreamEvent =
  | { type: "status"; message: string }
  | { type: "delta"; text: string }
  | { type: "done"; usage: Usage; model: string; stop: string };
