// The desk: where Nudge kept its document, this app keeps the voice and
// the notes. On a wide screen it is a column beside the conversation, Talk
// above Notes, so one can listen and take notes at once. On the iPhone it
// is the dock at the foot of the conversation, a tab at a time: Type (the
// composer), Talk, Notes. Talk keeps going on another tab; its tab shows a
// dot while it does.
import { useApp } from "../../lib/store";
import { Composer } from "../chat/Composer";
import { KeyboardIcon, MicIcon, NotesIcon } from "../Icons";
import { NotesPane } from "./NotesPane";
import { TalkPanel } from "./TalkPanel";

export function Desk() {
  return (
    <div className="desk">
      <TalkPanel />
      <NotesPane />
    </div>
  );
}

const TABS = [
  { id: "type", label: "Type", Icon: KeyboardIcon },
  { id: "talk", label: "Talk", Icon: MicIcon },
  { id: "notes", label: "Notes", Icon: NotesIcon },
] as const;

export function Dock({ busy }: { busy: boolean }) {
  const tab = useApp((s) => s.desk);
  const setTab = useApp((s) => s.setDesk);
  const talking = useApp((s) => s.talk.phase !== "off");
  const hasNotes = useApp((s) => Boolean(s.current?.notes.trim()));
  return (
    <div className={`dock tab-${tab}`}>
      <div className="dock-panel">
        {tab === "type" && <Composer busy={busy} />}
        {tab === "talk" && <TalkPanel />}
        {tab === "notes" && <NotesPane />}
      </div>
      <nav className="dock-tabs" role="tablist">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`dock-tab${tab === id ? " on" : ""}`} onClick={() => setTab(id)}>
            <span className="dock-icon">
              <Icon size={20} />
              {id === "talk" && talking && tab !== "talk" && <i className="live-dot" />}
              {id === "notes" && hasNotes && tab !== "notes" && <i className="has-dot" />}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
