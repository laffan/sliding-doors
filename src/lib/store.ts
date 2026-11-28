// App state in two stores. `useApp` is what's open and happening: the
// conversation list, the open conversation, the reply being streamed, the
// voice loop's state, which screens and dialogs are up. `usePrefs` is this
// device's preferences, persisted in localStorage and never written to a
// conversation.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Conversation, ConversationSummary, KeyStatus, Settings } from "./types";

export interface Streaming {
  convId: string;
  requestId: string;
  text: string;
  status: string;
}

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "error";
}

/** A voice conversation (lib/voice/session.ts): off; connecting; live
 *  (who is speaking, the microphone's level 0–1, muted or not); or ended
 *  with an error. */
export type VoicePhase = "off" | "connecting" | "live";

export interface LiveItem {
  id: string;
  role: "user" | "assistant";
  text: string;
  done: boolean;
}

export interface VoiceState {
  phase: VoicePhase;
  /** In a live session: the person speaking, the expert working out a
   *  reply, the expert speaking, or neither. */
  turn: "listening" | "user" | "thinking" | "expert";
  level: number;
  muted: boolean;
  error: string;
  /** What has been said in this session and isn't in the conversation yet
   *  (still being transcribed, or waiting for an earlier turn to finish). */
  live: LiveItem[];
}

/** The space beside the conversation (a column on the iPad, the dock on
 *  the iPhone): typing (iPhone only), voice, or notes. */
export type DeskTab = "type" | "voice" | "notes";

export type SettingsTab = "ai" | "voice" | "usage" | "appearance";

interface AppState {
  settings: Settings | null;
  keys: KeyStatus;
  list: ConversationSummary[];
  current: Conversation | null;
  streaming: Streaming | null;
  /** The new-conversation sheet: who to talk to, then the opening question. */
  picking: boolean;
  settingsTab: SettingsTab | null;
  desk: DeskTab;
  voice: VoiceState;
  /** What is being read aloud (a reply's id, or a voice sample's), and
   *  whether it is still connecting or playing (lib/voice/speak.ts). */
  reading: { id: string; state: "connecting" | "playing" } | null;
  /** A message to scroll the conversation to (Topics covered). */
  focusRequest: { id: string; nonce: number } | null;
  toasts: Toast[];

  setSettings: (s: Settings) => void;
  setKeys: (k: KeyStatus) => void;
  setList: (l: ConversationSummary[]) => void;
  setCurrent: (c: Conversation | null) => void;
  setStreaming: (s: Streaming | null) => void;
  setPicking: (b: boolean) => void;
  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  setDesk: (d: DeskTab) => void;
  setVoice: (patch: Partial<VoiceState>) => void;
  setReading: (r: AppState["reading"]) => void;
  focusMessage: (id: string) => void;
  toast: (text: string, kind?: "info" | "error") => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useApp = create<AppState>((set, get) => ({
  settings: null,
  keys: { anthropic: false, openai: false },
  list: [],
  current: null,
  streaming: null,
  picking: false,
  settingsTab: null,
  desk: "type",
  voice: { phase: "off", turn: "listening", level: 0, muted: false, error: "", live: [] },
  reading: null,
  focusRequest: null,
  toasts: [],

  setSettings: (settings) => set({ settings }),
  setKeys: (keys) => set({ keys }),
  setList: (list) => set({ list }),
  setCurrent: (current) => set({ current }),
  setStreaming: (streaming) => set({ streaming }),
  setPicking: (picking) => set({ picking }),
  openSettings: (tab = "ai") => set({ settingsTab: tab }),
  closeSettings: () => set({ settingsTab: null }),
  setDesk: (desk) => set({ desk }),
  setVoice: (patch) => set({ voice: { ...get().voice, ...patch } }),
  setReading: (reading) => set({ reading }),
  focusMessage: (id) => set({ focusRequest: { id, nonce: Date.now() + Math.random() } }),
  toast: (text, kind = "info") => {
    const id = ++toastId;
    set({ toasts: [...get().toasts, { id, text, kind }] });
    setTimeout(() => get().dismissToast(id), kind === "error" ? 8000 : 3500);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export type Theme = "system" | "light" | "dark";

export interface Prefs {
  theme: Theme;
  /** Text size of the conversation, in px. */
  chatFontSize: number;
  /** Text size of the notes, in px. */
  notesFontSize: number;
  /** iPad: the conversation list beside the conversation. */
  sidebarOpen: boolean;
  /** iPad: the desk column's width, in px. */
  deskWidth: number;
  /** Show the suggested follow-ups under the expert's latest reply. */
  showPrompts: boolean;
  set: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      theme: "system",
      chatFontSize: 16,
      notesFontSize: 16,
      sidebarOpen: true,
      deskWidth: 380,
      showPrompts: true,
      set: (key, value) => set({ [key]: value } as Partial<Prefs>),
    }),
    { name: "sliding-doors-prefs" },
  ),
);

export function toast(text: string, kind: "info" | "error" = "info"): void {
  useApp.getState().toast(text, kind);
}

/** An error as the person should read it. */
export function errorText(e: unknown): string {
  return String(e instanceof Error ? e.message : e)
    .replace(/^Error:\s*/, "")
    .replace(/^OFFLINE:\s*/, "");
}
