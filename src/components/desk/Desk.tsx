// The desk: where Nudge kept its document, this app keeps voice and notes.
// On a wide screen it is a column beside the conversation, Voice above
// Notes, so one can talk and write at once. On the iPhone it is the dock at
// the foot of the conversation, a tab at a time: Type (the composer), Voice,
// Notes. A voice conversation keeps going on another tab; its tab shows a
// dot while it does, and the Type tab then types into it.
import { useApp } from "../../lib/store";
import { Composer } from "../chat/Composer";
import { KeyboardIcon, MicIcon, NotesIcon } from "../Icons";
import { NotesPane } from "./NotesPane";
import { VoicePanel } from "./VoicePanel";

export function Desk() {
  return (
    <div className="desk">
      <VoicePanel />
      <NotesPane />
    </div>
  );
}

const TABS = [
  { id: "type", label: "Type", Icon: KeyboardIcon },
  { id: "voice", label: "Voice", Icon: MicIcon },
  { id: "notes", label: "Notes", Icon: NotesIcon },
] as const;

export function Dock({ busy }: { busy: boolean }) {
  const tab = useApp((s) => s.desk);
  const setTab = useApp((s) => s.setDesk);
  const live = useApp((s) => s.voice.phase !== "off");
  const hasNotes = useApp((s) => Boolean(s.current?.notes.trim()));
  return (
    <div className={`dock tab-${tab}`}>
      <div className="dock-panel">
        {tab === "type" && <Composer busy={busy} />}
        {tab === "voice" && <VoicePanel />}
        {tab === "notes" && <NotesPane />}
      </div>
      <nav className="dock-tabs" role="tablist">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`dock-tab${tab === id ? " on" : ""}`} onClick={() => setTab(id)}>
            <span className="dock-icon">
              <Icon size={20} />
              {id === "voice" && live && tab !== "voice" && <i className="live-dot" />}
              {id === "notes" && hasNotes && tab !== "notes" && <i className="has-dot" />}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
