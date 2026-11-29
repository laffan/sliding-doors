// Topics covered, at the foot of the lexicon: folded away by default; opened,
// an outline of the conversation so far (lib/ai/outline.ts), each topic and
// point a link that scrolls the conversation to where it came up. It is
// made when first opened, and remade while open once the conversation has
// moved on by a couple of messages (or on Refresh).
import { useEffect, useState } from "react";
import { makeOutline } from "../../lib/ai/outline";
import { readyFor } from "../../lib/settings";
import { useApp } from "../../lib/store";
import type { OutlineItem } from "../../lib/types";
import { ChevronIcon, RetryIcon, Spinner } from "../Icons";

function Item({ item }: { item: OutlineItem }) {
  const focus = useApp((s) => s.focusMessage);
  return (
    <li>
      {/* A link rather than a button, so a long title wraps under its bullet. */}
      <a
        className="topic-link"
        href="#"
        role="button"
        onClick={(e) => {
          e.preventDefault();
          focus(item.messageId);
        }}
      >
        {item.title}
      </a>
      {item.children.length > 0 && (
        <ul>
          {item.children.map((c, i) => (
            <Item key={`${c.messageId}-${i}`} item={c} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function TopicsCovered() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const id = useApp((s) => s.current?.id);
  const count = useApp((s) => s.current?.messages.length ?? 0);
  const outline = useApp((s) => s.current?.outline ?? null);
  const streaming = useApp((s) => Boolean(s.streaming));
  const settings = useApp((s) => s.settings);
  const keys = useApp((s) => s.keys);
  const ready = readyFor(settings, keys);
  const behind = outline ? count - outline.messages : count;

  const refresh = async () => {
    setBusy(true);
    setWhy("");
    const r = await makeOutline();
    setBusy(false);
    if (!r.ok && r.why) setWhy(r.why);
  };

  useEffect(() => setWhy(""), [id]);
  // Made on first opening; remade, while open, once two more messages are in.
  useEffect(() => {
    if (!open || busy || streaming || !ready.ok || count < 2) return;
    if (outline && behind < 2) return;
    const t = setTimeout(() => void refresh(), outline ? 3000 : 0);
    return () => clearTimeout(t);
  }, [open, id, count, streaming, ready.ok, Boolean(outline)]);

  return (
    <div className={`topics${open ? " open" : ""}`}>
      <button className="topics-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={`chev${open ? " open" : ""}`}>
          <ChevronIcon size={14} />
        </span>
        Topics covered
        {outline && <span className="topics-count">{outline.items.length}</span>}
        {busy && <Spinner size={12} />}
      </button>
      {open && (
        <div className="topics-body">
          {!ready.ok ? (
            <p className="topics-note">{ready.why}.</p>
          ) : count < 2 ? (
            <p className="topics-note">The outline starts once the expert has answered.</p>
          ) : outline ? (
            <ul className="topics-list">
              {outline.items.map((item, i) => (
                <Item key={`${item.messageId}-${i}`} item={item} />
              ))}
            </ul>
          ) : (
            <p className="topics-note">{busy ? "Outlining the conversation…" : why || ""}</p>
          )}
          {outline && why && <p className="topics-note error">{why}</p>}
          {ready.ok && count >= 2 && (
            <div className="topics-foot">
              <span>{outline ? `Through message ${outline.messages} of ${count}` : ""}</span>
              <button className="link" disabled={busy || streaming} onClick={() => void refresh()}>
                <RetryIcon size={12} /> Refresh
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
