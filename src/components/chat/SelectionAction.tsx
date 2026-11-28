// A "Send to notes" button just above words selected in the conversation
// (below them when they sit at the top of the view): the words go to the
// notes as a quotation, with who said them. Works on any message, the
// person's or the expert's, spoken or typed.
//
// The selection is read when the button is pressed, not when it is
// released: on a touch screen the tap itself can clear the selection
// before the click arrives, so the words are kept from the moment the
// finger lands, and the button stays up a moment after the selection goes.
import { useEffect, useRef, useState, type RefObject } from "react";
import { appendToNotes } from "../../lib/conversations";
import { useApp } from "../../lib/store";
import { SaveNoteIcon } from "../Icons";
import { asNote } from "./MessageBubble";

interface Spot {
  x: number;
  y: number;
  below: boolean;
  text: string;
  who: string;
}

const msgOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>("[data-msg]") ?? null;

export function SelectionAction({ scroller, role }: { scroller: RefObject<HTMLDivElement>; role: string }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const pressed = useRef<Spot | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const hideSoon = () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => !pressed.current && setSpot(null), 250);
    };
    const update = () => {
      const sel = window.getSelection();
      const root = scroller.current;
      if (!sel || sel.isCollapsed || !sel.rangeCount || !root) return hideSoon();
      const from = msgOf(sel.anchorNode);
      const to = msgOf(sel.focusNode);
      const text = sel.toString().trim();
      if (!from || !to || !root.contains(from) || !root.contains(to) || !text) return hideSoon();
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      const view = root.getBoundingClientRect();
      if (rect.bottom < view.top || rect.top > view.bottom) return hideSoon();
      const top = Math.max(rect.top, view.top);
      const below = top - 56 < view.top;
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setSpot({
        x: Math.min(window.innerWidth - 90, Math.max(90, rect.left + rect.width / 2)),
        y: below ? Math.min(rect.bottom, view.bottom - 50) + 12 : top - 12,
        below,
        text,
        // One message: who said it. Across several: no single speaker.
        who: from !== to ? "" : from.classList.contains("msg-user") ? "You" : role,
      });
    };
    const root = scroller.current;
    document.addEventListener("selectionchange", update);
    root?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("selectionchange", update);
      root?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [scroller, role]);

  if (!spot) return null;
  const send = () => {
    const s = pressed.current ?? spot;
    pressed.current = null;
    appendToNotes(asNote(s.text, s.who));
    window.getSelection()?.removeAllRanges();
    setSpot(null);
    useApp.getState().toast("Sent to notes");
  };
  return (
    <button
      className={`selection-action${spot.below ? " below" : ""}`}
      style={{ left: spot.x, top: spot.y }}
      // Keep the selection (and its words) through the press.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={() => (pressed.current = spot)}
      onClick={send}
    >
      <SaveNoteIcon size={14} /> Send to notes
    </button>
  );
}
