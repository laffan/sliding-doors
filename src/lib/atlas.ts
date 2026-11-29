// The atlas: 30 fields, 150 professional roles, and for each role five
// expertise topics with one open question apiece (src/data/atlas.json,
// built from data/ by scripts/build-atlas.mjs). A conversation opens on one
// of a role's questions; the others are offered as it goes on.
import data from "../data/atlas.json";

export interface Topic {
  id: string;
  title: string;
  question: string;
}

export interface Role {
  id: string;
  name: string;
  topics: Topic[];
}

export interface Field {
  id: string;
  name: string;
  roles: Role[];
}

export interface RoleRef {
  role: Role;
  field: Field;
}

export const FIELDS: Field[] = (data as { fields: Field[] }).fields;

const BY_ID = new Map<string, RoleRef>();
for (const field of FIELDS) for (const role of field.roles) BY_ID.set(role.id, { role, field });

export const ROLE_COUNT = BY_ID.size;

export function roleById(id: string): RoleRef | undefined {
  return BY_ID.get(id);
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Roles matching `q`, best first: the role's name, then its field, then
 *  its topics and questions ("anesthesia" finds the anesthesiologist,
 *  "glaze" the ceramicist). */
export function searchRoles(q: string): RoleRef[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { ref: RoleRef; score: number }[] = [];
  for (const ref of BY_ID.values()) {
    const name = fold(ref.role.name);
    const field = fold(ref.field.name);
    const topics = fold(ref.role.topics.map((t) => `${t.title} ${t.question}`).join(" "));
    let score = 0;
    for (const w of words) {
      if (name.startsWith(w) || name.includes(` ${w}`)) score += 10;
      else if (name.includes(w)) score += 6;
      else if (field.includes(w)) score += 3;
      else if (topics.includes(w)) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score > 0) scored.push({ ref, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.ref.role.name.localeCompare(b.ref.role.name)).map((s) => s.ref);
}

export function randomRole(): RoleRef {
  const all = [...BY_ID.values()];
  return all[Math.floor(Math.random() * all.length)];
}

/** A topic of `role` at random, avoiding `exclude` while any are left. */
export function randomTopic(role: Role, exclude: string[] = []): Topic {
  const left = role.topics.filter((t) => !exclude.includes(t.id));
  const pool = left.length ? left : role.topics;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** The role's topics not yet asked about in a conversation, in order
 *  after the one it opened on. */
export function topicsLeft(role: Role, asked: string[]): Topic[] {
  return role.topics.filter((t) => !asked.includes(t.id));
}

/** A role's companion material (data/, split per role by
 *  scripts/build-atlas.mjs): a profile of the profession, an invented
 *  story from its work, and its lexicon. Loaded when a conversation needs
 *  it, so the app doesn't carry all 150 at start. */
export interface LexiconTerm {
  term: string;
  definition: string;
  /** "field": common to the five roles of its field; "specialist": this
   *  role's own. */
  kind: "field" | "specialist";
}

export interface RoleDetail {
  /** Markdown, ### sections: what the profession is, the working day,
   *  how expertise is acquired, examples, areas of judgment… */
  profile: string;
  /** First person, invented ("I remember a time…"). */
  story: { title: string; text: string };
  lexicon: LexiconTerm[];
}

const DETAILS = import.meta.glob<RoleDetail>("../data/roles/*.json", { import: "default" });
const loaded = new Map<string, RoleDetail>();

export async function roleDetail(roleId: string): Promise<RoleDetail | null> {
  const hit = loaded.get(roleId);
  if (hit) return hit;
  const load = DETAILS[`../data/roles/${roleId}.json`];
  if (!load) return null;
  const d = await load();
  loaded.set(roleId, d);
  return d;
}
