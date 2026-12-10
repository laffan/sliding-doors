// Starting a conversation, in two steps. First, who: search the 150 roles
// (by name, field, or anything in their topics), browse them by field, or
// let chance pick. Then the opening: one of the role's five questions,
// chosen at random, with the others a tap away, and the question can be
// reworded before it's asked. Begin asks it in text; Begin by voice opens a
// voice conversation (OpenAI Realtime), where the expert answers it aloud.
// Before beginning, the profession's Introduction, an Anecdote and its
// Lexicon can be read from the app's own data (RoleReader.tsx), with no
// conversation, key or network.
import { useEffect, useMemo, useState } from "react";
import { FIELDS, randomRole, randomTopic, searchRoles, type RoleRef, type Topic } from "../lib/atlas";
import { askForReply } from "../lib/ai/chat";
import { startConversation } from "../lib/conversations";
import { readyFor, voiceReady } from "../lib/settings";
import { useApp } from "../lib/store";
import { startVoice } from "../lib/voice/session";
import { ReadingButtons, RoleReader, readingLabel, type Reading } from "./RoleReader";
import { BackIcon, ChevronIcon, CloseIcon, MicIcon, PencilIcon, SearchIcon, ShuffleIcon } from "./Icons";

/** Where the next opening of the picker starts (Surprise me goes straight
 *  to an opening). */
export const pickerStart: { current: { ref: RoleRef; topic: Topic } | null } = { current: null };

function RoleButton({ r, onPick, showField }: { r: RoleRef; onPick: (r: RoleRef) => void; showField?: boolean }) {
  return (
    <button className="role-btn" onClick={() => onPick(r)}>
      <span className="role-name">{r.role.name}</span>
      {showField && <span className="role-field">{r.field.name}</span>}
      <span className="role-topics">{r.role.topics.map((t) => t.title).join(" · ")}</span>
    </button>
  );
}

function Who({ onPick }: { onPick: (r: RoleRef, t?: Topic) => void }) {
  const [q, setQ] = useState("");
  const [openField, setOpenField] = useState<string | null>(null);
  const results = useMemo(() => searchRoles(q), [q]);
  return (
    <>
      <div className="picker-search">
        <SearchIcon size={17} />
        <input
          type="search"
          value={q}
          placeholder="A profession, a field, or a subject"
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search professions"
        />
      </div>
      <div className="picker-scroll">
        {q.trim() ? (
          results.length ? (
            <div className="role-list">
              {results.slice(0, 40).map((r) => (
                <RoleButton key={r.role.id} r={r} onPick={onPick} showField />
              ))}
            </div>
          ) : (
            <p className="picker-none">No profession matches “{q.trim()}”.</p>
          )
        ) : (
          <>
            <button
              className="surprise"
              onClick={() => {
                const r = randomRole();
                onPick(r, randomTopic(r.role));
              }}
            >
              <ShuffleIcon size={18} />
              <span>
                <strong>Surprise me</strong>
                <span>Any of the 150, at random</span>
              </span>
            </button>
            <ul className="field-list">
              {FIELDS.map((f) => {
                const open = openField === f.id;
                return (
                  <li key={f.id} className={open ? "open" : ""}>
                    <button className="field-btn" aria-expanded={open} onClick={() => setOpenField(open ? null : f.id)}>
                      <span className="field-name">{f.name}</span>
                      <span className="field-count">{f.roles.length}</span>
                      <span className={`chev${open ? " open" : ""}`}>
                        <ChevronIcon size={15} />
                      </span>
                    </button>
                    {open && (
                      <div className="role-list">
                        {f.roles.map((role) => (
                          <RoleButton key={role.id} r={{ role, field: f }} onPick={onPick} />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

/** The opening. While one of the readings is open it shows that instead,
 *  and keeps the question chosen (and any rewording) for the return. */
function Opening({ ref_, first, reading, onRead }: { ref_: RoleRef; first: Topic; reading: Reading | null; onRead: (kind: Reading) => void }) {
  const [topic, setTopic] = useState(first);
  const [seen, setSeen] = useState<string[]>([first.id]);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(first.question);
  const [busy, setBusy] = useState(false);
  const settings = useApp((s) => s.settings);
  const keys = useApp((s) => s.keys);
  const ready = readyFor(settings, keys);
  const voiceOk = voiceReady(keys).ok;
  const choose = (t: Topic) => {
    setTopic(t);
    setText(t.question);
    setEditing(false);
    setSeen((s) => (s.includes(t.id) ? s : [...s, t.id]));
  };
  const another = () => choose(randomTopic(ref_.role, seen.length >= ref_.role.topics.length ? [topic.id] : seen));
  const begin = async (voice: boolean) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    await startConversation(ref_, topic, text);
    const app = useApp.getState();
    app.setPicking(false);
    if (voice) {
      app.setDesk("voice");
      void startVoice();
    } else {
      app.setDesk("type");
      void askForReply();
    }
  };
  if (reading) return <RoleReader ref_={ref_} kind={reading} />;
  return (
    <>
      <div className="picker-scroll opening">
        <div className="opening-who">
          <h2>{ref_.role.name}</h2>
          <p>{ref_.field.name}</p>
          <ReadingButtons onRead={onRead} />
        </div>
        <div className="opener-card">
          <div className="opener-label">Opening question</div>
          <div className="opener-topic">{topic.title}</div>
          {editing ? (
            <textarea className="opener-edit" autoFocus rows={4} value={text} onChange={(e) => setText(e.target.value)} />
          ) : (
            <p className="opener-question">{text}</p>
          )}
          <div className="opener-tools">
            <button className="link" onClick={another}>
              <ShuffleIcon size={14} /> Another question
            </button>
            {!editing && (
              <button className="link" onClick={() => setEditing(true)}>
                <PencilIcon size={14} /> Reword
              </button>
            )}
          </div>
        </div>
        <div className="topic-dots" role="tablist" aria-label="The five topics">
          {ref_.role.topics.map((t, i) => (
            <button key={t.id} role="tab" aria-selected={t.id === topic.id} className={`topic-dot${t.id === topic.id ? " on" : ""}`} onClick={() => choose(t)} title={t.title}>
              <span className="dot-n">{i + 1}</span>
              <span className="dot-title">{t.title}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="opening-actions sheet-foot">
        {!ready.ok && !voiceOk && (
          <p className="warn">
            {ready.why}.{" "}
            <button className="link" onClick={() => useApp.getState().openSettings("ai")}>
              Open Settings
            </button>
          </p>
        )}
        <div className="begin-row">
          <button className="btn primary big" disabled={!ready.ok || !text.trim() || busy} onClick={() => void begin(false)}>
            Begin in text
          </button>
          <button className="btn big" disabled={!voiceOk || !text.trim() || busy} onClick={() => void begin(true)} title={voiceOk ? undefined : "Voice needs an OpenAI key"}>
            <MicIcon size={17} /> Begin by voice
          </button>
        </div>
      </div>
    </>
  );
}

export function Picker() {
  const setPicking = useApp((s) => s.setPicking);
  // Read without taking it, as React may run this twice in development;
  // cleared once the sheet is up.
  const [pick, setPick] = useState<{ ref: RoleRef; topic: Topic } | null>(() => pickerStart.current);
  const [reading, setReading] = useState<Reading | null>(null);
  useEffect(() => {
    pickerStart.current = null;
  }, []);
  useEffect(() => {
    // Escape leaves a reading for the opening, and otherwise closes the sheet.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (reading ? setReading(null) : setPicking(false));
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPicking, reading]);
  return (
    <div className="sheet-scrim" onMouseDown={(e) => e.target === e.currentTarget && setPicking(false)}>
      <div className="sheet picker" role="dialog" aria-label="New conversation">
        <header className="sheet-head">
          {pick ? (
            <button
              className="icon-btn"
              aria-label={reading ? "Back to the opening" : "Back to professions"}
              onClick={() => (reading ? setReading(null) : setPick(null))}
            >
              <BackIcon size={20} />
            </button>
          ) : (
            <span className="sheet-head-gap" />
          )}
          <h2>{reading ? readingLabel(reading) : pick ? "The opening" : "Who would you like to talk to?"}</h2>
          <button className="icon-btn" aria-label="Close" onClick={() => setPicking(false)}>
            <CloseIcon size={18} />
          </button>
        </header>
        {pick ? (
          <Opening key={pick.ref.role.id} ref_={pick.ref} first={pick.topic} reading={reading} onRead={setReading} />
        ) : (
          <Who
            onPick={(ref, topic) => {
              setReading(null);
              setPick({ ref, topic: topic ?? randomTopic(ref.role) });
            }}
          />
        )}
      </div>
    </div>
  );
}
