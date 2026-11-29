// The desk: where Nudge kept its document, this app keeps voice and the
// profession's lexicon. On a wide screen it is a column beside the
// conversation, Voice above the Lexicon, so the terms are at hand while one
// talks. On the iPhone it is the dock at the foot of the conversation, a
// tab at a time: Type (the composer), Voice, Lexicon. A voice conversation
// keeps going on another tab, and its tab shows a dot while it does.
import { useApp } from "../../lib/store";
import { Composer } from "../chat/Composer";
import { BookIcon, KeyboardIcon, MicIcon } from "../Icons";
import { LexiconPane } from "./LexiconPane";
import { VoicePanel } from "./VoicePanel";

export function Desk() {
  return (
    <div className="desk">
      <VoicePanel />
      <LexiconPane />
    </div>
  );
}

const TABS = [
  { id: "type", label: "Type", Icon: KeyboardIcon },
  { id: "voice", label: "Voice", Icon: MicIcon },
  { id: "lexicon", label: "Lexicon", Icon: BookIcon },
] as const;

export function Dock({ busy }: { busy: boolean }) {
  const tab = useApp((s) => s.desk);
  const setTab = useApp((s) => s.setDesk);
  const live = useApp((s) => s.voice.phase !== "off");
  return (
    <div className={`dock tab-${tab}`}>
      <div className="dock-panel">
        {tab === "type" && <Composer busy={busy} />}
        {tab === "voice" && <VoicePanel />}
        {tab === "lexicon" && <LexiconPane />}
      </div>
      <nav className="dock-tabs" role="tablist">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`dock-tab${tab === id ? " on" : ""}`} onClick={() => setTab(id)}>
            <span className="dock-icon">
              <Icon size={20} />
              {id === "voice" && live && tab !== "voice" && <i className="live-dot" />}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
