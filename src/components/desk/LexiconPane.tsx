// The profession's lexicon, beside the conversation: thirteen terms with
// plain definitions (data/professional_lexicon_150.json), this role's own
// five first, then the eight its field shares. A term that has come up in
// the conversation is marked, and pressing the mark scrolls the
// conversation to where it first did. Topics covered folds out at the foot.
import { useEffect, useMemo, useState } from "react";
import { roleDetail, type LexiconTerm } from "../../lib/atlas";
import { useApp } from "../../lib/store";
import type { ChatMessage } from "../../lib/types";
import { TopicsCovered } from "./TopicsCovered";

/** The first message that uses `term` (or, for "Term (ABC)", either form). */
function firstMention(term: string, messages: ChatMessage[]): string | null {
  const forms = [term, ...(/\(([^)]+)\)/.exec(term)?.slice(1) ?? []), term.replace(/\s*\([^)]*\)/, "")]
    .map((f) => f.trim().toLowerCase())
    .filter((f) => f.length > 2);
  const res = [...new Set(forms)].map((f) => new RegExp(`(^|[^\\p{L}])${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu"));
  return messages.find((m) => res.some((re) => re.test(m.content)))?.id ?? null;
}

/** A group of terms, each marked where it came up in `messages` (none,
 *  before a conversation: the picker's Lexicon, components/RoleReader.tsx). */
export function LexiconGroup({ title, terms, messages }: { title: string; terms: LexiconTerm[]; messages: ChatMessage[] }) {
  const focus = useApp((s) => s.focusMessage);
  return (
    <section className="lex-group">
      <h4>{title}</h4>
      <dl>
        {terms.map((t) => {
          const at = firstMention(t.term, messages);
          return (
            <div key={t.term} className={`lex-term${at ? " came-up" : ""}`}>
              <dt>
                {t.term}
                {at && (
                  <button className="lex-mention" title="Show where it came up" onClick={() => focus(at)}>
                    came up
                  </button>
                )}
              </dt>
              <dd>{t.definition}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function LexiconPane() {
  const roleId = useApp((s) => s.current?.roleId ?? "");
  const role = useApp((s) => s.current?.role ?? "");
  const field = useApp((s) => s.current?.field ?? "");
  const messages = useApp((s) => s.current?.messages);
  const [terms, setTerms] = useState<LexiconTerm[] | null>(null);

  useEffect(() => {
    let live = true;
    setTerms(null);
    void roleDetail(roleId).then((d) => live && setTerms(d?.lexicon ?? []));
    return () => {
      live = false;
    };
  }, [roleId]);

  const [own, shared] = useMemo(() => [terms?.filter((t) => t.kind === "specialist") ?? [], terms?.filter((t) => t.kind === "field") ?? []], [terms]);
  const came = useMemo(() => (terms && messages ? terms.filter((t) => firstMention(t.term, messages)).length : 0), [terms, messages]);
  return (
    <div className="lexicon">
      <div className="lexicon-bar">
        <span className="lexicon-title">Lexicon</span>
        <span className="lexicon-count">{terms ? `${terms.length} terms${came ? ` · ${came} came up` : ""}` : ""}</span>
      </div>
      <div className="lexicon-scroll">
        {terms === null ? null : terms.length === 0 ? (
          <p className="lexicon-none">No lexicon for this profession.</p>
        ) : (
          <>
            <LexiconGroup title={`A ${role.toLowerCase()}'s terms`} terms={own} messages={messages ?? []} />
            <LexiconGroup title={`Across ${field}`} terms={shared} messages={messages ?? []} />
          </>
        )}
      </div>
      <TopicsCovered />
    </div>
  );
}
