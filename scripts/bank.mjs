import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
export function validate(bank, sources) {
  const ids = new Set(),
    prompts = new Set(),
    choices = new Set(),
    topics = new Map();
  const string = (s) =>
    typeof s === "string" && s.trim().length > 0 && !s.includes("\0");
  const unique = (set, v) => {
    assert(string(v) && !set.has(v), "Invalid or duplicate " + v);
    set.add(v);
  };
  for (const t of bank.topics) {
    assert(
      !topics.has(t.id) &&
        string(t.name) &&
        string(t.file) &&
        Number.isInteger(t.lecture) &&
        t.lecture > 0 &&
        Number.isInteger(t.pages) &&
        t.pages > 0 &&
        /^L\d+$/.test(t.id),
    );
    topics.set(t.id, t);
  }
  assert(topics.size && bank.questions.length);
  for (const q of bank.questions) {
    unique(ids, q.id);
    unique(prompts, q.prompt.trim().toLowerCase());
    assert(
      /^[a-z0-9-]+$/i.test(q.id) &&
        ["easy", "medium", "difficult"].includes(q.difficulty) &&
        string(q.explanation) &&
        string(q.anchor),
      q.id,
    );
    const t = topics.get(q.topic);
    assert(
      t &&
        q.lecture === t.lecture &&
        t.file === q.source &&
        Number.isInteger(q.page) &&
        q.page >= 1 &&
        q.page <= t.pages,
      q.id,
    );
    assert(
      [4, 5].includes(q.options.length) &&
        q.options.filter((o) => o.id === q.answer).length === 1,
      q.id,
    );
    const labels = new Set(),
      translations = new Set();
    const translated = q.promptKk != null;
    assert(q.options.length !== 5 || translated, q.id);
    assert(translated === (q.explanationKk != null), q.id);
    if (translated) assert(string(q.promptKk) && string(q.explanationKk), q.id);
    for (const o of q.options) {
      unique(choices, o.id);
      assert(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(o.id), q.id);
      unique(labels, o.label.trim().toLowerCase());
      assert((o.labelKk != null) === translated, q.id);
      if (translated) {
        assert(string(o.labelKk), q.id);
        unique(translations, o.labelKk.trim().normalize("NFC").toLowerCase());
      }
    }
    if (sources) {
      const s = sources[t.lecture];
      assert(
        s.file === t.file &&
          s.slides.length === t.pages &&
          s.slides[q.page - 1].toLowerCase().includes(q.anchor.toLowerCase()),
        "Check source for " + q.id,
      );
    }
  }
}
export function batches(bank, size = 20) {
  const sql = (o) =>
    "select private.import_bank('" +
    JSON.stringify(o).replaceAll("'", "''") +
    "'::jsonb);";
  const rows = [sql({ topics: bank.topics, questions: [] })];
  for (let i = 0; i < bank.questions.length; i += size)
    rows.push(
      sql({
        topics: [],
        questions: bank.questions
          .slice(i, i + size)
          .map(
            ({
              id,
              topic,
              prompt,
              promptKk,
              options,
              answer,
              difficulty,
              explanation,
              explanationKk,
              page,
            }) => ({
              id,
              topic,
              prompt,
              promptKk,
              options,
              answer,
              difficulty,
              explanation,
              explanationKk,
              page,
            }),
          ),
      }),
    );
  return rows;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
  const b = read("private/bank.json");
  validate(b, process.argv[2] ? read(process.argv[2]) : undefined);
  const rows = batches(b);
  fs.writeFileSync(
    "private/import.sql",
    [
      "begin;",
      "set local standard_conforming_strings = on;",
      ...rows,
      "commit;",
    ].join("\n") + "\n",
    { mode: 0o600 },
  );
  console.log(
    b.questions.length,
    "validated questions.",
    process.argv[2]
      ? "Source locations checked."
      : "Structure only. Supply source index to check references.",
  );
}
