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
  await a.rejects(rpc(null, "admin", {}, "anon"), /permission denied/);
  await a.rejects(rpc(null, "admin_members", {}, "anon"), /permission denied/);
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
  a.equal(h.theme, "light");
  const preferences = { name: h.name, listed: h.listed };
  a.equal(h.highlightAnswers, true);
  a(!JSON.stringify(h.rankings).includes("highlightAnswers"));
  await ask("edit", { ...preferences, highlightAnswers: false, uid: v });
  a.equal((await rpc(v, "home")).highlightAnswers, true);
  for (const bad of ["false", 1, null]) {
    await a.rejects(
      ask("edit", { ...preferences, highlightAnswers: bad }),
      /highlight correct answers/,
    );
  }
  await ask("edit", { ...preferences, theme: "dark", uid: v });
  a.equal((await ask("home")).theme, "dark");
  a.equal((await rpc(v, "home")).theme, "light");
  a(!JSON.stringify((await rpc(v, "home")).rankings).includes("theme"));
  await ask("edit", preferences);
  await a.rejects(
    ask("edit", { ...preferences, theme: "other" }),
    /Light or Dark/,
  );
  a.equal((await ask("home")).theme, "dark");
  await ask("edit", { ...preferences, theme: "light" });
  a.equal((await ask("home")).theme, "light");
  a.equal((await ask("home")).highlightAnswers, false);
  console.log(
    "PASS account-specific themes, default, validation and older clients",
  );
  a.equal(h.isOwner, false);
  await a.rejects(ask("admin"), /Access denied/);
  await a.rejects(ask("admin_members"), /Access denied/);
  await pool.query("insert into private.app_owner(uid) values ($1)", [u]);
  await a.rejects(
    pool.query("insert into private.app_owner(uid) values ($1)", [v]),
    /duplicate key/,
  );
  a.equal((await ask("home")).isOwner, true);
  await rpc(v, "edit", { name: "User 0", listed: true, isOwner: true });
  a.equal((await rpc(v, "home")).isOwner, false);
  await a.rejects(rpc(v, "admin", { uid: u, isOwner: true }), /Access denied/);
  await a.rejects(rpc(w, "admin"), /Access denied/);
  await a.rejects(rpc(x, "admin"), /Join/);
  await a.rejects(
    rpc(v, "admin_members", { uid: u, isOwner: true }),
    /Access denied/,
  );
  await a.rejects(rpc(w, "admin_members"), /Access denied/);
  await a.rejects(rpc(x, "admin_members"), /Join/);
  const directory = await ask("admin_members", { group_id: randomUUID() });
  const myRank = (await ask("home")).rankings.find((row) => row.mine).place;
  a.deepEqual(
    directory,
    [
      { nickname: "User 0", accountName: "Sam Example", place: myRank },
      { nickname: "User 0", accountName: "Оқырман Екі", place: 3 - myRank },
    ].sort((one, two) => one.place - two.place),
  );
  for (const result of [
    await ask("home"),
    await rpc(v, "home"),
    await ask("admin"),
  ])
    a.doesNotMatch(JSON.stringify(result), /Sam Example|Оқырман|accountName/);
  const { asOf, ...initial } = await ask("admin");
  a.ok(Date.parse(asOf));
  a.deepEqual(initial, {
    registered: users.length,
    members: 2,
    listed: 2,
    remaining: 8,
    activeToday: 0,
    attempts: 0,
    correct: 0,
    minStudents: 5,
    topics: [],
  });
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
    "app_owner",
  ])
    await a.rejects(
      db.query("select * from private." + t),
      /permission denied/,
    );
  await a.rejects(
    db.query("update private.xp_events set kind='first'"),
    /permission denied/,
  );
  await a.rejects(
    db.query("update private.app_owner set uid=$1", [v]),
    /permission denied/,
  );
  await a.rejects(
    db.query("select private.admin_metrics()"),
    /permission denied/,
  );
  await a.rejects(
    db.query("select private.admin_members()"),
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
  a.equal(s.hintPosition, null);
  a.deepEqual(await ask("read", { session: s.id, highlightAnswers: true }), s);
  await ask("edit", { ...preferences, highlightAnswers: true });
  const hinted = await ask("read", { session: s.id });
  a.equal(hinted.options[hinted.hintPosition - 1].id, keys.get(s.question));
  a.deepEqual({ ...hinted, hintPosition: null }, s);
  a.equal((await ask("home")).attempts, 0);
  await ask("edit", { ...preferences, highlightAnswers: false });
  console.log(
    "PASS optional shuffled hints, saved per account, no implicit answer",
  );
  a.doesNotMatch(JSON.stringify(s), /"(explanation|explanationKk|right)":/);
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
    a.equal(r.hintPosition, null);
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
  a.equal((await ask("admin_members"))[0].accountName, "Sam Example");
  const partial = await ask("admin");
  a.equal(partial.activeToday, 1);
  a.equal(partial.attempts, 10);
  a.equal(partial.correct, 9);
  a.deepEqual(partial.topics, []);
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
  const topic = h.topics.find((t) => t.name === first.topic).id;
  // A lecture may contain 57 questions. Simulate a new practice minute
  // in this local fixture so earlier checks do not use its request quota.
  await pool.query(
    "update private.limits set started=now()-interval '2 minutes' where uid=$1 and kind='api'",
    [u],
  );
  s = await start("topic", { topic });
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
  const hidden = await ask("admin");
  a.equal(hidden.members - hidden.listed, 1);
  await pool.query(
    "update private.limits set started=now()-interval '1 hour' where uid=$1 and kind='invite'",
    [x],
  );
  for (const id of [w, v, x, users[4], users[5]]) {
    if (id !== v && id !== w)
      await rpc(id, "join", { name: "Private", code, listed: false });
    const quiz = await rpc(id, "start", {
      mode: "topic",
      topic,
      session: randomUUID(),
    });
    await rpc(id, "answer", args(quiz, false));
    if (id !== users[5]) a.deepEqual((await ask("admin")).topics, []);
  }
  await pool.query(
    "update private.question_attempts set created_at=date_trunc('day',now(),'Asia/Almaty')-interval '1 second' where uid=$1",
    [v],
  );
  const metrics = await ask("admin");
  const members = await ask("admin_members");
  a.equal(members.length, 5);
  a.equal(members[0].accountName, "Оқырман Екі");
  a.equal(members.filter((m) => m.place === null).length, 4);
  a.equal(members.filter((m) => m.accountName === null).length, 2);
  a.deepEqual(
    members.find((m) => m.accountName === "Sam Example"),
    { nickname: "Renamed", accountName: "Sam Example", place: null },
  );
  a.ok(members.some((m) => m.accountName === "Example Four"));
  a.doesNotMatch(
    JSON.stringify(members),
    /example.test|Person Three|uid|email|xp|mastered/,
  );
  console.log(
    "PASS owner directory, matching duplicate nicknames, missing names and hidden ranks",
  );
  a.equal(metrics.members, 5);
  a.equal(metrics.activeToday, 4);
  a.equal(metrics.listed, 1);
  a.equal(metrics.attempts, hidden.attempts + 4);
  a.equal(metrics.correct, hidden.correct);
  a.equal(metrics.topics.length, 1);
  a.equal(metrics.topics[0].name, first.topic);
  a.ok(!JSON.stringify(metrics).includes("Private"));
  await pool.query(
    "update private.group_invites set expires_at=now()-interval '1 day'",
  );
  a.equal((await ask("admin")).remaining, 0);
  console.log(
    "PASS owner access, group totals, activity cutoff and topic privacy",
  );

  // An independent fixture student in a separate group opens a session.
  const nav = (action, payload) => rpc(w, action, payload);
  const active = await nav("start", {
    session: randomUUID(),
    mode: "mixed",
    length: 10,
  });
  const goto = (q, position) =>
    nav("jump", { session: q.id, question: q.question, position });
  const respond = (q, ok) => nav("answer", args(q, ok));
  const advance = (q) => nav("next", { session: q.id, question: q.question });
  a.deepEqual(active.marks, Array(10).fill(null));
  for (const invalid of [
    null,
    0,
    11,
    -1,
    1.5,
    "not a position",
    999999999999999,
  ])
    await a.rejects(goto(active, invalid), /Choose a question/);
  await a.rejects(
    ask("jump", { session: active.id, question: active.question, position: 1 }),
    /unavailable/,
  );
  const last = await goto(active, 10);
  a.equal(last.pos, 10);
  a.deepEqual(last, await nav("read", { session: active.id }));
  a.equal(last.feedback, null);
  a.equal(last.options[last.hintPosition - 1].id, keys.get(last.question));
  a.doesNotMatch(JSON.stringify(last), /"(explanation|explanationKk|right)":/);
  await a.rejects(goto(active, 3), /moved/);
  const saved = await respond(last, false);
  a.equal(saved.hintPosition, null);
  a.deepEqual(saved.marks, [...Array(9).fill(null), false]);
  const firstCard = await advance(saved);
  a.equal(firstCard.pos, 1);
  a(!firstCard.finished);
  a.deepEqual(firstCard.options, active.options);
  a.equal(firstCard.feedback, null);
  a.doesNotMatch(
    JSON.stringify(firstCard),
    /"(explanation|explanationKk|right)":/,
  );
  const one = await respond(firstCard, true);
  const beforeReview = await nav("home");
  const earlier = await goto(one, 10);
  a.deepEqual(earlier.feedback, saved.feedback);
  a.deepEqual(earlier.options, saved.options);
  a.deepEqual((await respond(earlier, true)).feedback, saved.feedback);
  const back = await goto(earlier, 1);
  a.deepEqual(back.feedback, one.feedback);
  a.deepEqual(await nav("home"), beforeReview);
  let cursor = await advance(back);
  for (let i = 2; i <= 9; i++) {
    a.equal(cursor.pos, i);
    cursor = await advance(await respond(cursor, true));
  }
  a.equal(cursor.finished, true);
  a.equal(cursor.correct, 9);
  const finishedHome = await nav("home");
  const reviewCard = await goto(cursor, 10);
  a.equal(reviewCard.reviewing, true);
  a.equal(reviewCard.hintPosition, null);
  a.deepEqual(reviewCard.feedback, saved.feedback);
  a.deepEqual(reviewCard.options, saved.options);
  a.deepEqual(await nav("read", { session: active.id }), cursor);
  a.deepEqual(await nav("home"), finishedHome);
  await a.rejects(
    ask("jump", { session: active.id, position: 10 }),
    /unavailable/,
  );
  a.equal(
    (
      await pool.query(
        "select has_function_privilege('authenticated','private.quiz_card(uuid,uuid,integer)','execute') as exposed",
      )
    ).rows[0].exposed,
    false,
  );
  console.log(
    "PASS jumps, ownership, stale tabs, wraparound, exactly one answer, read-only results",
  );
  await ask("delete", { confirm: true });
  await a.rejects(ask("home"), /Sign in/);
  a.equal((await pool.query("select * from private.app_owner")).rowCount, 0);
  await a.rejects(rpc(v, "admin"), /Access denied/);
  await a.rejects(rpc(v, "admin_members"), /Access denied/);
  await a.rejects(ask("admin_members"), /Sign in/);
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
