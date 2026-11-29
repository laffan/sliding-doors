// Builds src/data/atlas.json, the app's catalogue of fields, roles and
// opening questions, from data/technical_conversation_atlas_750_questions.md
// (the Markdown export of the Technical Conversation Atlas workbook beside
// it; the topic ids match the workbook's). Run with `npm run atlas` after
// editing the Markdown. The app reads only the JSON.
//
// The Markdown's shape:
//   ## 01. Business, Management & Finance          a field
//   ### Chief financial officer                      a role
//   - **01.01.01 · Capital allocation and hurdle rates**
//     When should a company reject a positive-NPV project …?
import fs from "node:fs";

const SRC = "data/technical_conversation_atlas_750_questions.md";
const OUT = "src/data/atlas.json";

const lines = fs.readFileSync(SRC, "utf8").split("\n");
const fields = [];
let field = null;
let role = null;
let pending = null;

for (const raw of lines) {
  const line = raw.trimEnd();
  let m;
  if ((m = /^## (\d+)\. (.+)$/.exec(line))) {
    field = { id: m[1], name: m[2].trim(), roles: [] };
    fields.push(field);
    role = null;
  } else if ((m = /^### (.+)$/.exec(line))) {
    if (!field) throw new Error(`Role before any field: ${line}`);
    role = { id: "", name: m[1].trim(), topics: [] };
    field.roles.push(role);
  } else if ((m = /^- \*\*(\d+\.\d+\.\d+) · (.+?)\*\*\s*$/.exec(line))) {
    if (!role) throw new Error(`Topic before any role: ${line}`);
    pending = { id: m[1], title: m[2].trim(), question: "" };
    role.topics.push(pending);
    role.id ||= m[1].split(".").slice(0, 2).join(".");
  } else if (pending && line.trim()) {
    pending.question = line.trim();
    pending = null;
  }
}

const roles = fields.flatMap((f) => f.roles);
const topics = roles.flatMap((r) => r.topics);
const missing = topics.filter((t) => !t.question);
if (missing.length) throw new Error(`Topics without a question: ${missing.map((t) => t.id).join(", ")}`);
if (roles.some((r) => r.topics.length !== 5)) throw new Error("Every role should have five topics");

fs.mkdirSync("src/data", { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ fields }));
console.log(`${fields.length} fields · ${roles.length} roles · ${topics.length} topics → ${OUT}`);

// ---------------------------------------------------------------- per role
// The companion files, split into one file per role
// (src/data/roles/<role id>.json), which the app loads when a
// conversation needs them (lib/atlas.ts `roleDetail`):
//   data/technical_professions_150_profiles.md   "## 001. Chief financial officer",
//                                                 numbered in atlas order
//   data/invented_professional_anecdotes_150.md  "## 01.01 — Chief financial officer: A title"
//   data/professional_lexicon_150.json           fields → professions → terms

const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

function sections(text, heading, stop) {
  const out = [];
  const lines = text.split("\n");
  let cur = null;
  for (const line of lines) {
    const m = heading.exec(line);
    if (m) {
      cur = { m, body: [] };
      out.push(cur);
    } else if (cur && stop.test(line)) {
      cur = null;
    } else if (cur) {
      cur.body.push(line);
    }
  }
  return out.map(({ m, body }) => ({ m, body: body.join("\n").trim() }));
}

const profiles = sections(
  fs.readFileSync("data/technical_professions_150_profiles.md", "utf8"),
  /^## (\d{3})\. (.+)$/,
  /^(# |---\s*$)/,
);
const stories = sections(
  fs.readFileSync("data/invented_professional_anecdotes_150.md", "utf8"),
  /^## (\d{2}\.\d{2}) — (.+?): (.+)$/,
  /^(# |---\s*$|<a id=)/,
);
const lexicon = JSON.parse(fs.readFileSync("data/professional_lexicon_150.json", "utf8"));
const lexById = new Map(lexicon.fields.flatMap((f) => f.professions.map((p) => [p.profession_id, p])));

if (profiles.length !== roles.length || stories.length !== roles.length) {
  throw new Error(`Expected ${roles.length} profiles and stories, found ${profiles.length} and ${stories.length}`);
}
fs.rmSync("src/data/roles", { recursive: true, force: true });
fs.mkdirSync("src/data/roles", { recursive: true });
roles.forEach((role, i) => {
  const p = profiles[i];
  const s = stories.find((x) => x.m[1] === role.id);
  const lex = lexById.get(role.id);
  if (norm(p.m[2]) !== norm(role.name)) throw new Error(`Profile ${p.m[1]} is “${p.m[2]}”, expected “${role.name}”`);
  if (!s || norm(s.m[2]) !== norm(role.name)) throw new Error(`No story for ${role.id} ${role.name}`);
  if (!lex || norm(lex.profession) !== norm(role.name)) throw new Error(`No lexicon for ${role.id} ${role.name}`);
  const detail = {
    profile: p.body,
    story: { title: s.m[3].trim(), text: s.body },
    lexicon: lex.terms.map((t) => ({ term: t.term, definition: t.definition, kind: t.type === "foundation" ? "field" : "specialist" })),
  };
  fs.writeFileSync(`src/data/roles/${role.id}.json`, JSON.stringify(detail));
});
console.log(`${roles.length} roles' profiles, stories and lexicons → src/data/roles/`);
