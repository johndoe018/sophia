import { strict as a } from "node:assert";
import { randomUUID } from "node:crypto";
import { pool, keys, rpc, prepare, users, code } from "./db-helper.mjs";
const [u, v, w, x] = users;
const ask = (action, p) => rpc(u, action, p);
const start = (mode, extra = {}) =>
  ask("start", { mode, session: randomUUID(), ...extra });
const choice = (s, ok) =>
  s.options.find((o) => (o.id === keys.get(s.question)) === ok).id;
const args = (s, ok) => ({
  session: s.id,
  question: s.question,
  option: choice(s, ok),
});
const answer = (s, ok) => ask("answer", args(s, ok));
const next = (s) => ask("next", { session: s.id, question: s.question });
try {
  await prepare();
  await a.rejects(rpc(null, "home", {}, "anon"), /permission denied/);
  await a.rejects(rpc(randomUUID(), "home"), /Sign in/);
  a.equal(await ask("home"), null);
  await a.rejects(ask("mistakes"), /Join/);
  await a.rejects(ask("join", { code, name: "<img>" }), /letters/);
  for (let i = 0; i < 6; i++)
    a.match(
      (await rpc(x, "join", { name: "Rate", code: "fake" })).error,
      /invalid/,
    );
  a.match((await rpc(x, "join", { name: "Rate", code })).error, /wait/);
  await Promise.all(
    [u, v].map((id, i) =>
      rpc(id, "join", { name: "User " + i, code, listed: true }),
    ),
  );
  await pool.query(`with g as (insert into private.study_groups(name) values('Separate') returning id)
 insert into private.group_invites(digest,group_id,expires_at,remaining) select sha256(convert_to('other','UTF8')),id,now()+interval '1 day',1 from g`);
  await rpc(w, "join", { name: "Other", listed: true, code: "other" });
  let h = await ask("home");
  a.equal(h.attempts, 0);
  a.equal(h.rankings.length, 2);
  a.equal((await rpc(w, "home")).rankings.length, 1);
  a(!JSON.stringify(h).includes(v));
  a.equal(
    h.topics.reduce((n, t) => n + t.total, 0),
    keys.size,
  );
  const db = await pool.connect();
  await db.query("set role authenticated");
  for (const t of [
    "question_attempts",
    "user_question_progress",
    "quiz_sessions",
    "group_invites",
    "private_answer_keys",
    "xp_events",
    "questions",
  ])
    await a.rejects(
      db.query("select * from private." + t),
      /permission denied/,
    );
  await a.rejects(
    db.query("update private.xp_events set kind='first'"),
    /permission denied/,
  );
  await db.query("reset role");
  db.release();
  console.log(
    "PASS access control, invitations, profiles, group isolation, zero progress, repeated import",
  );
  let s = await start("mixed", { length: 10 }),
    first = s;
  a.equal(s.total, 10);
  a.equal(s.feedback, null);
  a(!JSON.stringify(s).includes("explanation"));
  await a.rejects(rpc(v, "read", { session: s.id }), /unavailable/);
  await a.rejects(rpc(v, "answer", args(s, true)), /unavailable/);
  await a.rejects(next(s), /first/);
  await a.rejects(
    ask("answer", { ...args(s, true), option: randomUUID() }),
    /available option/,
  );
  a.deepEqual(s, await ask("read", { session: s.id }));
  const results = await Promise.all(
    Array.from({ length: 5 }, () => answer(s, false)),
  );
  for (const r of results) {
    a.equal(r.feedback.right, keys.get(s.question));
    a.equal(r.feedback.xp, 0);
  }
  a.equal((await answer(s, true)).feedback.correct, false);
  a.equal((await ask("home")).attempts, 1);
  const seen = new Set([s.question]);
  s = await next(s);
  a.deepEqual(s, await next(first));
  while (!s.finished) {
    a(!seen.has(s.question));
    seen.add(s.question);
    a.equal((await answer(s, true)).feedback.xp, 10);
    s = await next(s);
  }
  a.deepEqual(
    [s.total, s.correct, s.mastered, s.added, s.xp],
    [10, 9, 9, 1, 90],
  );
  h = await ask("home");
  a.equal(h.attempts, 10);
  a.equal(h.correct, 9);
  a.equal(h.achievements, 9);
  a.equal(h.rankings[0].xp, 90);
  a.equal(h.rankings[0].mine, true);
  a.equal((await rpc(v, "home")).rankings[0].xp, 90);
  a.equal((await rpc(v, "mistakes")).length, 0);
  console.log(
    "PASS mixed quiz, shuffled mapping, concurrency, resume, idempotent next, dashboard, leaderboard",
  );
  const review = async (ok, state, xp, mode = "review", extra = {}) => {
    const r = await start(mode, extra);
    a.equal(r.question, first.question);
    const f = (await answer(r, ok)).feedback;
    a.equal(f.state, state);
    a.equal(f.xp, xp);
    await next(r);
  };
  await review(true, "learning", 10, "retry", { previous: s.id });
  await review(false, "needs_review", 0);
  a.equal((await ask("mistakes"))[0].wrong, 2);
  await review(true, "learning", 0);
  await review(true, "mastered", 15);
  a.equal((await ask("mistakes")).length, 0);
  a.equal((await ask("home")).achievements, 10);
  s = await start("topic", {
    topic: first.question.split("-")[0].startsWith("L")
      ? first.question.split("-")[0]
      : "L0" + ((Number(first.question.slice(1)) % 2) + 1),
  });
  const n = s.total;
  while (!s.finished) {
    await answer(s, first.question !== s.question);
    s = await next(s);
  }
  a.equal(s.correct, n - 1);
  a.equal(s.added, 1);
  const before = await ask("home");
  await review(true, "learning", 0);
  await review(true, "mastered", 0);
  h = await ask("home");
  a.equal(h.achievements, before.achievements);
  a.equal(h.rankings[0].xp, before.rankings[0].xp);
  a.equal((await start("mixed", { length: 0 })).total, keys.size);
  a.equal(
    (await start("mixed", { length: 50 })).total,
    Math.min(50, keys.size),
  );
  console.log(
    "PASS review reset, recovery, once-only rewards, topic completion, re-entry, historical goal, mixed caps",
  );
  await ask("edit", { name: "Renamed", listed: false });
  a.equal((await rpc(v, "home")).rankings.length, 1);
  await ask("delete", { confirm: true });
  await a.rejects(ask("home"), /Sign in/);
  a.equal(
    (
      await pool.query(
        "select count(*)::int n from private.question_attempts where uid=$1",
        [u],
      )
    ).rows[0].n,
    0,
  );
  console.log("PASS opt-out, deletion and revocation");
} finally {
  await pool.end();
}
