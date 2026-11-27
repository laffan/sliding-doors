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

/** Where Talk is (lib/voice/talk.ts): off; waiting for a tap; listening
 *  (with the microphone's level, 0–1, and any words heard so far);
 *  turning the recording into text; waiting for the expert; speaking. */
export type TalkPhase = "off" | "idle" | "listening" | "transcribing" | "thinking" | "speaking";

export interface TalkState {
  phase: TalkPhase;
  level: number;
  /** What the device recognizer has heard so far, or the last thing said. */
  heard: string;
  error: string;
}

/** The space beside the conversation (a column on the iPad, the dock on
 *  the iPhone): typing (iPhone only), talking, or notes. */
export type DeskTab = "type" | "talk" | "notes";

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
  talk: TalkState;
  toasts: Toast[];
  /** Text to put into the composer at its caret (dictation). */
  composerRequest: { text: string; nonce: number } | null;

  setSettings: (s: Settings) => void;
  setKeys: (k: KeyStatus) => void;
  setList: (l: ConversationSummary[]) => void;
  setCurrent: (c: Conversation | null) => void;
  setStreaming: (s: Streaming | null) => void;
  setPicking: (b: boolean) => void;
  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  setDesk: (d: DeskTab) => void;
  setTalk: (patch: Partial<TalkState>) => void;
  toast: (text: string, kind?: "info" | "error") => void;
  dismissToast: (id: number) => void;
  addToComposer: (text: string) => void;
}

let toastId = 0;
const nonce = () => Date.now() + Math.random();

export const useApp = create<AppState>((set, get) => ({
  settings: null,
  keys: { anthropic: false, openai: false },
  list: [],
  current: null,
  streaming: null,
  picking: false,
  settingsTab: null,
  desk: "type",
  talk: { phase: "off", level: 0, heard: "", error: "" },
  toasts: [],
  composerRequest: null,

  setSettings: (settings) => set({ settings }),
  setKeys: (keys) => set({ keys }),
  setList: (list) => set({ list }),
  setCurrent: (current) => set({ current }),
  setStreaming: (streaming) => set({ streaming }),
  setPicking: (picking) => set({ picking }),
  openSettings: (tab = "ai") => set({ settingsTab: tab }),
  closeSettings: () => set({ settingsTab: null }),
  setDesk: (desk) => set({ desk }),
  setTalk: (patch) => set({ talk: { ...get().talk, ...patch } }),
  toast: (text, kind = "info") => {
    const id = ++toastId;
    set({ toasts: [...get().toasts, { id, text, kind }] });
    setTimeout(() => get().dismissToast(id), kind === "error" ? 8000 : 3500);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  addToComposer: (text) => set({ composerRequest: { text, nonce: nonce() } }),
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
