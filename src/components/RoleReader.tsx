// Reading about a profession before talking to it: the Introduction (its
// profile), an Anecdote (its invented story) and its Lexicon, opened from
// the picker's opening screen. They come from the role's file bundled with
// the app (roleDetail in lib/atlas.ts), so they need no network, no key and
// no conversation, and reading them costs nothing. Inside a conversation the
// same material arrives as the two starters and the desk's lexicon.
import { useEffect, useState } from "react";
import { roleDetail, type RoleDetail, type RoleRef } from "../lib/atlas";
import { ReplyMarkdown } from "./chat/MessageBubble";
import { LexiconGroup } from "./desk/LexiconPane";

export type Reading = "intro" | "anecdote" | "lexicon";

export const READINGS: { kind: Reading; label: string }[] = [
  { kind: "intro", label: "Introduction" },
  { kind: "anecdote", label: "Anecdote" },
  { kind: "lexicon", label: "Lexicon" },
];

export function readingLabel(kind: Reading): string {
  return READINGS.find((r) => r.kind === kind)!.label;
}

/** The three buttons, under the profession's name on the opening screen. */
export function ReadingButtons({ onRead }: { onRead: (kind: Reading) => void }) {
  return (
    <div className="readings" aria-label="Read about this profession">
      {READINGS.map((r) => (
        <button key={r.kind} className="btn small reading-btn" onClick={() => onRead(r.kind)}>
          {r.label}
        </button>
      ))}
    </div>
  );
}

function Body({ kind, detail, ref_ }: { kind: Reading; detail: RoleDetail; ref_: RoleRef }) {
  if (kind === "intro") {
    return (
      <>
        <div className="starter-label">The profession · a profile written for this app</div>
        <ReplyMarkdown content={detail.profile} />
      </>
    );
  }
  if (kind === "anecdote") {
    return (
      <>
        <div className="starter-label">A story · invented for this app, not an account of a real event</div>
        <ReplyMarkdown content={`**${detail.story.title}**\n\n${detail.story.text}`} />
      </>
    );
  }
  if (!detail.lexicon.length) return <p className="lexicon-none">No lexicon for this profession.</p>;
  return (
    <>
      <LexiconGroup title={`${/^[aeiou]/i.test(ref_.role.name) ? "An" : "A"} ${ref_.role.name.toLowerCase()}'s terms`} terms={detail.lexicon.filter((t) => t.kind === "specialist")} messages={[]} />
      <LexiconGroup title={`Across ${ref_.field.name}`} terms={detail.lexicon.filter((t) => t.kind === "field")} messages={[]} />
    </>
  );
}

/** One of the three, in place of the opening; the sheet's Back returns. */
export function RoleReader({ ref_, kind }: { ref_: RoleRef; kind: Reading }) {
  const [detail, setDetail] = useState<RoleDetail | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void roleDetail(ref_.role.id).then((d) => live && setDetail(d));
    return () => {
      live = false;
    };
  }, [ref_.role.id]);
  return (
    <div className="picker-scroll reader">
      <div className="opening-who">
        <h2>{ref_.role.name}</h2>
        <p>{ref_.field.name}</p>
      </div>
      <div className={`reader-body ${kind}`}>
        {detail === undefined ? null : detail === null ? (
          <p className="lexicon-none">This profession's profile, story and lexicon aren't available.</p>
        ) : (
          <Body kind={kind} detail={detail} ref_={ref_} />
        )}
      </div>
    </div>
  );
}
