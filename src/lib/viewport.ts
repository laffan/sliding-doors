// Fitting the app to the screen it's on. The iPhone gets one column at a
// time (the list, or a conversation with its dock); a wider screen (an
// iPad, a Mac window) gets the list, the conversation and the desk side by
// side. And the on-screen keyboard: iOS shrinks the visual viewport rather
// than the page, and scrolls the page to keep the caret in view, which
// would push the header off the top. The app is sized and placed to the
// visual viewport instead (--app-height, --app-top), so the composer sits
// on the keyboard and the header stays put.
import { useEffect, useState } from "react";

/** Wide enough for the conversation and the desk side by side. */
export const WIDE_QUERY = "(min-width: 768px)";

export function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

export function trackViewport(): void {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const apply = () => {
    const height = vv ? vv.height : window.innerHeight;
    root.style.setProperty("--app-height", `${Math.round(height)}px`);
    root.style.setProperty("--app-top", `${Math.round(vv?.offsetTop ?? 0)}px`);
    // With the keyboard up, the home indicator's inset isn't needed.
    root.classList.toggle("kb-open", window.innerHeight - height > 120);
  };
  apply();
  vv?.addEventListener("resize", apply);
  vv?.addEventListener("scroll", apply);
  window.addEventListener("resize", apply);
}
