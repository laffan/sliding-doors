// What a voice session is told: the expert's instructions (as in text
// mode), how to speak, and the conversation so far as a transcript, so a
// voice conversation picks up where the text left off (and the reverse:
// voice turns join the conversation as messages, which text mode reads).
//
// A question still waiting for its answer (the opening question, when a
// conversation begins by voice) isn't put in the transcript: the session
// asks it as its first item, so the expert answers it aloud.
import { roleById } from "../atlas";
import { SPEAKING, expertSystem } from "../ai/prompts";
import type { Conversation } from "../types";

/** The transcript's share of the instructions, in characters (oldest
 *  turns are left out beyond it). */
const TRANSCRIPT_CHARS = 24_000;

export function voiceInstructions(c: Conversation): { instructions: string; pending: string | null } {
  const ref = roleById(c.roleId);
  const others = ref ? ref.role.topics.filter((t) => t.id !== c.topicId) : [];
  const messages = [...c.messages];
  const last = messages[messages.length - 1];
  const pending = last?.role === "user" ? last.content : null;
  if (pending) messages.pop();

  const lines: string[] = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const line = `${m.role === "user" ? "Them" : "You"}${m.via === "voice" ? " (spoken)" : ""}: ${m.content}`;
    if (used + line.length > TRANSCRIPT_CHARS) {
      lines.unshift("[Earlier turns left out.]");
      break;
    }
    lines.unshift(line);
    used += line.length;
  }
  const transcript = lines.length
    ? `# The conversation so far\n\nWhat has been said already, typed or spoken; carry on from it rather than starting over.\n\n${lines.join("\n\n")}`
    : "";
  return { instructions: [expertSystem(c, others), SPEAKING, transcript].filter(Boolean).join("\n\n"), pending };
}

/** Words the transcriber should expect: the profession, its field and its
 *  topics, so terms of art come back spelled as the field spells them. */
export function hintsFor(c: Conversation): string {
  const ref = roleById(c.roleId);
  const topics = ref ? ref.role.topics.map((t) => t.title).join("; ") : c.topic;
  return `A conversation with a ${c.role.toLowerCase()} (${c.field}). Topics: ${topics}.`;
}
