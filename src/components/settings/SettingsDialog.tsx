// Settings: a sheet over the app (full screen on the iPhone). Every
// section applies as it changes. AI and Voice are kept by the Rust core;
// Appearance is this device's preferences.
import { useEffect } from "react";
import { useApp, usePrefs, type SettingsTab, type Theme } from "../../lib/store";
import { CloseIcon } from "../Icons";
import { AiSettings } from "./AiSettings";
import { UsageSettings } from "./UsageSettings";
import { VoiceSettings } from "./VoiceSettings";

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "ai", label: "AI" },
  { id: "voice", label: "Voice" },
  { id: "usage", label: "Usage" },
  { id: "appearance", label: "Appearance" },
];

function AppearanceSettings() {
  const p = usePrefs();
  return (
    <div className="ai-uses">
      <div className="ai-use">
        <div className="ai-use-label">
          <div className="ai-title">Theme</div>
        </div>
        <div className="ai-use-pickers">
          <select value={p.theme} onChange={(e) => p.set("theme", e.target.value as Theme)}>
            <option value="system">Follow the system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </div>
      <div className="ai-use">
        <div className="ai-use-label">
          <div className="ai-title">Conversation text</div>
          <div className="hint">{p.chatFontSize}px</div>
        </div>
        <div className="ai-use-pickers">
          <input type="range" min={13} max={22} value={p.chatFontSize} onChange={(e) => p.set("chatFontSize", Number(e.target.value))} aria-label="Conversation text size" />
        </div>
      </div>
      <div className="ai-use">
        <div className="ai-use-label">
          <div className="ai-title">Notes text</div>
          <div className="hint">{p.notesFontSize}px</div>
        </div>
        <div className="ai-use-pickers">
          <input type="range" min={13} max={22} value={p.notesFontSize} onChange={(e) => p.set("notesFontSize", Number(e.target.value))} aria-label="Notes text size" />
        </div>
      </div>
      <div className="ai-use">
        <div className="ai-use-label">
          <div className="ai-title">Suggested follow-ups</div>
          <div className="hint">“Simpler, please”, “An example”, the next topic, under the expert's latest reply.</div>
        </div>
        <div className="ai-use-pickers">
          <label className="switch">
            <input type="checkbox" checked={p.showPrompts} onChange={(e) => p.set("showPrompts", e.target.checked)} />
            <span>{p.showPrompts ? "Shown" : "Hidden"}</span>
          </label>
        </div>
      </div>
    </div>
  );
}

export function SettingsDialog() {
  const tab = useApp((s) => s.settingsTab);
  const openSettings = useApp((s) => s.openSettings);
  const close = useApp((s) => s.closeSettings);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  if (!tab) return null;
  return (
    <div className="sheet-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet settings" role="dialog" aria-label="Settings">
        <header className="sheet-head">
          <span className="sheet-head-gap" />
          <h2>Settings</h2>
          <button className="icon-btn" onClick={close} aria-label="Close settings">
            <CloseIcon size={18} />
          </button>
        </header>
        <nav className="segmented" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => openSettings(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="settings-pane" key={tab}>
          {tab === "ai" && <AiSettings />}
          {tab === "voice" && <VoiceSettings />}
          {tab === "usage" && <UsageSettings />}
          {tab === "appearance" && <AppearanceSettings />}
        </div>
      </div>
    </div>
  );
}
