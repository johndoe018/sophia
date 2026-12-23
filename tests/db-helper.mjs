import pg from "pg";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { batches, validate } from "../scripts/bank.mjs";
export const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !["127.0.0.1", "localhost"].includes(new URL(url).hostname) ||
  !/^\/sophia_test[a-z0-9_]*$/.test(new URL(url).pathname)
)
  throw Error("Supply an empty loopback TEST_DATABASE_URL named sophia_test…");
export const pool = new pg.Pool({ connectionString: url });
export const users = Array.from({ length: 6 }, () => randomUUID());
export const code = randomUUID();
export const keys = new Map();
export async function prepare() {
  const sql = async (q) => pool.query(q);
  await sql(`do $$begin
 if not exists(select from pg_roles where rolname='authenticated') then create role authenticated;end if;
 if not exists(select from pg_roles where rolname='anon') then create role anon;end if;
 end $$;
 create schema auth;
 create table auth.users(id uuid primary key,raw_user_meta_data jsonb,deleted_at timestamptz,email_confirmed_at timestamptz default now(),is_anonymous boolean default false);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
  for (const f of fs.readdirSync("supabase/migrations").sort())
    await sql(fs.readFileSync("supabase/migrations/" + f, "utf8"));
  const fixture = {
    topics: [1, 2].map((i) => ({
      id: "L0" + i,
      name: "Unit " + i,
      lecture: i,
      pages: 10,
      file: "Fixture " + i,
    })),
    questions: [],
  };
  for (let i = 0; i < 14; i++) {
    const options = ["First", "Second", "Third", "Fourth"].map((label) => ({
      id: randomUUID(),
      label,
    }));
    fixture.questions.push({
      id: "Q" + i,
      prompt: "Select option " + ((i % 4) + 1) + " in exercise " + i + ".",
      options,
      answer: options[i % 4].id,
      source: "Fixture " + ((i % 2) + 1),
      explanation: "This is the requested position.",
      difficulty: "easy",
      topic: "L0" + ((i % 2) + 1),
      lecture: (i % 2) + 1,
      page: 2,
      anchor: "test",
    });
  }
  const bank =
    process.env.PRIVATE_TEST === "1"
      ? JSON.parse(fs.readFileSync("private/bank.json", "utf8"))
      : fixture;
  validate(bank);
  for (const q of bank.questions) keys.set(q.id, q.answer);
  for (let pass = 0; pass < 2; pass++)
    for (const stmt of batches(bank)) await sql(stmt);
  await pool.query("insert into auth.users(id) select unnest($1::uuid[])", [
    users,
  ]);
  const names = [
    { full_name: "Sam Example", name: "Sam", email: "sam@example.test" },
    { name: "Оқырман Екі" },
    { full_name: "Person Three" },
    { full_name: "   ", name: "Example Four" },
    { full_name: "private@example.test" },
    {},
  ];
  for (const [i, name] of names.entries()) {
    await pool.query(
      "update auth.users set raw_user_meta_data=$1 where id=$2",
      [name, users[i]],
    );
  }
  await pool.query(
    `with g as (insert into private.study_groups(name) values('Study group') returning id) insert into private.group_invites(digest,group_id,expires_at,remaining) select sha256(convert_to($1,'UTF8')),id,now()+interval '1 day',10 from g`,
    [code],
  );
}
export async function rpc(uid, action, payload = {}, role = "authenticated") {
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query(
      role === "anon" ? "set local role anon" : "set local role authenticated",
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [uid]);
    const res = await db.query("select public.study($1,$2) result", [
      action,
      payload,
    ]);
    await db.query("commit");
    return res.rows[0].result;
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    db.release();
  }
}
