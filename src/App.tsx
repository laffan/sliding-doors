// The window. On the iPhone, one screen at a time: the list of
// conversations, or the open conversation with its dock (type, voice,
// lexicon). On a wider screen: the list beside the conversation, and the
// desk (voice and the lexicon) beside that, where Nudge had its document. The new
// conversation sheet and Settings open over either.
import { useEffect } from "react";
import { ChatPanel } from "./components/chat/ChatPanel";
import { ConversationList } from "./components/ConversationList";
import { Picker } from "./components/Picker";
import { SettingsDialog } from "./components/settings/SettingsDialog";
import { DoorsIcon, PlusIcon, SidebarIcon } from "./components/Icons";
import { ROLE_COUNT } from "./lib/atlas";
import { lastConversationId, openConversation, refreshList } from "./lib/conversations";
import { loadSettings } from "./lib/settings";
import { useApp, usePrefs } from "./lib/store";
import { useWide } from "./lib/viewport";

function useTheme(): void {
  const theme = usePrefs((s) => s.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);
}

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** The wide layout's empty middle, before a conversation is open. */
function Welcome() {
  const setPicking = useApp((s) => s.setPicking);
  return (
    <div className="welcome">
      <DoorsIcon size={40} />
      <h1>Sliding Doors</h1>
      <p>
        Knowledge has grown so specialised that most of it is out of reach of a good conversation. Pick one of {ROLE_COUNT}{" "}
        professions and talk with an expert about the part of their work that rarely leaves the room.
      </p>
      <button className="btn primary" onClick={() => setPicking(true)}>
        <PlusIcon size={15} /> New conversation
      </button>
    </div>
  );
}

export default function App() {
  const wide = useWide();
  const open = useApp((s) => Boolean(s.current));
  const picking = useApp((s) => s.picking);
  const settingsOpen = useApp((s) => Boolean(s.settingsTab));
  const sidebarOpen = usePrefs((s) => s.sidebarOpen);
  const setPref = usePrefs((s) => s.set);
  useTheme();

  useEffect(() => {
    void (async () => {
      await loadSettings();
      await refreshList();
      const last = lastConversationId();
      if (last && useApp.getState().list.some((c) => c.id === last)) await openConversation(last);
    })();
  }, []);

  return (
    <div className={`app ${wide ? "wide" : "narrow"}`}>
      {wide ? (
        <>
          {sidebarOpen ? (
            <>
              <aside className="sidebar">
                <ConversationList inSidebar />
              </aside>
              <div className="sidebar-scrim" onClick={() => setPref("sidebarOpen", false)} />
            </>
          ) : (
            <nav className="rail">
              <button className="icon-btn" title="Show conversations" onClick={() => setPref("sidebarOpen", true)}>
                <SidebarIcon />
              </button>
              <button className="icon-btn" title="New conversation" onClick={() => useApp.getState().setPicking(true)}>
                <PlusIcon />
              </button>
            </nav>
          )}
          <main className="main">{open ? <ChatPanel wide /> : <Welcome />}</main>
        </>
      ) : open ? (
        <ChatPanel wide={false} />
      ) : (
        <ConversationList />
      )}
      {picking && <Picker />}
      {settingsOpen && <SettingsDialog />}
      <Toasts />
    </div>
  );
}
