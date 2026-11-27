// The conversations, newest first: the iPhone's home screen, and the
// sidebar on a wider screen. Each row is the expert's role, its field, and
// the topic the conversation opened on. Before there are any, it explains
// the app and offers the first one.
import { useState } from "react";
import { randomRole, randomTopic, ROLE_COUNT } from "../lib/atlas";
import { deleteConversation, openConversation } from "../lib/conversations";
import { useApp, usePrefs } from "../lib/store";
import type { ConversationSummary } from "../lib/types";
import { DoorsIcon, GearIcon, MoreIcon, NotesIcon, PlusIcon, ShuffleIcon, SidebarIcon, TrashIcon } from "./Icons";
import { pickerStart } from "./Picker";

/** Where the sidebar floats over the conversation rather than beside it
 *  (layout.css). */
export const FLOATING_QUERY = "(min-width: 768px) and (max-width: 1000px)";

export function when(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

function Row({ c, active }: { c: ConversationSummary; active: boolean }) {
  const [menu, setMenu] = useState(false);
  const [armed, setArmed] = useState(false);
  return (
    <li className={`conv-row${active ? " active" : ""}`}>
      <button
        className="conv-open"
        onClick={() => {
          // Where the list floats over the conversation, it gets out of the way.
          if (window.matchMedia(FLOATING_QUERY).matches) usePrefs.getState().set("sidebarOpen", false);
          void openConversation(c.id);
        }}
      >
        <span className="conv-top">
          <span className="conv-role">{c.title || c.role}</span>
          <span className="conv-when">{when(c.updatedMs)}</span>
        </span>
        <span className="conv-field">{c.field}</span>
        <span className="conv-topic">
          {c.hasNotes && (
            <span className="conv-notes" title="Has notes">
              <NotesIcon size={12} />
            </span>
          )}
          {c.topic}
        </span>
      </button>
      <button className="icon-btn conv-more" title="More" aria-label={`More for ${c.title || c.role}`} onClick={() => setMenu((m) => !m)}>
        <MoreIcon />
      </button>
      {menu && (
        <>
          <div className="menu-scrim" onClick={() => (setMenu(false), setArmed(false))} />
          <div className="menu conv-menu">
            <button
              className={armed ? "danger" : ""}
              onClick={() => {
                if (!armed) return setArmed(true);
                setMenu(false);
                void deleteConversation(c.id);
              }}
            >
              <TrashIcon size={15} /> {armed ? "Tap again to delete" : "Delete conversation"}
            </button>
          </div>
        </>
      )}
    </li>
  );
}

export function ConversationList({ inSidebar = false }: { inSidebar?: boolean }) {
  const list = useApp((s) => s.list);
  const currentId = useApp((s) => s.current?.id);
  const setPicking = useApp((s) => s.setPicking);
  const openSettings = useApp((s) => s.openSettings);
  const setPref = usePrefs((s) => s.set);

  const surprise = () => {
    const ref = randomRole();
    pickerStart.current = { ref, topic: randomTopic(ref.role) };
    setPicking(true);
  };

  return (
    <section className={`conv-list${inSidebar ? " in-sidebar" : ""}`}>
      <header className="list-head">
        {inSidebar && (
          <button className="icon-btn" title="Hide conversations" onClick={() => setPref("sidebarOpen", false)}>
            <SidebarIcon />
          </button>
        )}
        <h1 className="list-title">Sliding Doors</h1>
        <button className="icon-btn" title="Settings" aria-label="Settings" onClick={() => openSettings("ai")}>
          <GearIcon size={19} />
        </button>
        <button className="icon-btn accent" title="New conversation" aria-label="New conversation" onClick={() => setPicking(true)}>
          <PlusIcon size={21} />
        </button>
      </header>
      <div className="list-scroll">
        {list.length === 0 && inSidebar ? (
          <p className="list-none">No conversations yet.</p>
        ) : list.length === 0 ? (
          <div className="list-empty">
            <DoorsIcon size={34} />
            <p className="lede">Talk with experts at the far edges of their fields.</p>
            <p>
              Choose one of {ROLE_COUNT} professions, from surgeon to master electrician to oral-history curator. The conversation opens on
              one of five questions that get at what practitioners know and outsiders rarely hear. Type, or talk; keep notes as
              you go.
            </p>
            <div className="list-empty-actions">
              <button className="btn primary" onClick={() => setPicking(true)}>
                <PlusIcon size={15} /> Choose an expert
              </button>
              <button className="btn" onClick={surprise}>
                <ShuffleIcon size={15} /> Surprise me
              </button>
            </div>
          </div>
        ) : (
          <ul className="conv-rows">
            {list.map((c) => (
              <Row key={c.id} c={c} active={c.id === currentId} />
            ))}
          </ul>
        )}
      </div>
      {list.length > 0 && (
        <footer className="list-foot">
          <button className="btn wide-btn" onClick={surprise}>
            <ShuffleIcon size={15} /> Surprise me
          </button>
        </footer>
      )}
    </section>
  );
}
