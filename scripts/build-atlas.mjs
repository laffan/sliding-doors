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
