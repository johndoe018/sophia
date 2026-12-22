create schema private;
revoke all on schema private from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

create table private.study_groups(
 id uuid primary key default gen_random_uuid(), name text not null,
 target integer not null default 500 check(target>0), created_at timestamptz not null default now()
);
create table private.group_invites(
 digest bytea primary key, group_id uuid not null references private.study_groups,
 expires_at timestamptz not null, remaining integer not null check(remaining>=0), created_at timestamptz default now()
);
create index on private.group_invites(group_id);
create table private.profiles(
 uid uuid primary key references auth.users(id) on delete cascade,
 nickname text not null check(char_length(nickname) between 2 and 28),
 listed boolean not null default false, created_at timestamptz not null default now()
);
create table private.group_memberships(
 uid uuid primary key references private.profiles on delete cascade,
 group_id uuid not null references private.study_groups, joined_at timestamptz not null default now()
);
create index members_by_group on private.group_memberships(group_id);
create table private.limits(
 uid uuid references auth.users(id) on delete cascade,
 kind text not null, started timestamptz not null default now(), hits int not null default 1, primary key(uid,kind)
);
create table private.topics(
 id text primary key, lecture integer not null unique, name text not null, source text not null, pages integer not null check(pages>0)
);
create table private.questions(
 id text primary key, topic text not null references private.topics, prompt text not null unique,
 difficulty text not null check(difficulty in ('easy','medium','difficult')),
 page integer not null check(page>0), active boolean not null default true, created_at timestamptz default now()
);
create index questions_by_topic on private.questions(topic);
create table private.question_options(
 id uuid primary key, question text not null references private.questions,
 label text not null, unique(question,label),unique(question,id)
);
create table private.private_answer_keys(
 question text primary key references private.questions, answer uuid not null,
 explanation text not null, foreign key(question,answer) references private.question_options(question,id)
);
create table private.quiz_sessions(
 id uuid primary key, uid uuid not null references private.profiles on delete cascade,
 mode text not null check(mode in ('mixed','topic','review','retry')),title text not null,
 pos int not null default 1 check(pos>0),total int not null default 0,
 created_at timestamptz not null default now(),updated timestamptz not null default now(),finished timestamptz,
 unique(uid,id)
);
create index user_sessions_open on private.quiz_sessions(uid,updated desc) where finished is null;
create table private.session_questions(
 session_id uuid references private.quiz_sessions on delete cascade, pos integer not null,
 question text not null references private.questions, ordering uuid[] not null check(cardinality(ordering)=4),
 primary key(session_id,pos), unique(session_id,question)
);
create index session_by_question on private.session_questions(question);
create table private.question_attempts(
 uid uuid not null,session_id uuid not null,question text not null,selected uuid not null,correct boolean not null,
 state text not null, gained boolean not null, added boolean not null, created_at timestamptz not null default now(),
 primary key(session_id,question),
 foreign key(uid,session_id) references private.quiz_sessions(uid,id) on delete cascade,
 foreign key(session_id,question) references private.session_questions(session_id,question) on delete cascade,
 foreign key(question,selected) references private.question_options(question,id)
);
create index attempts_user_date on private.question_attempts(uid,created_at desc);
create index attempts_choice on private.question_attempts(question,selected);
create table private.user_question_progress(
 uid uuid references private.profiles on delete cascade,question text references private.questions,
 state text not null check(state in ('needs_review','learning','mastered')),
 wrong integer not null default 0, last_session uuid not null,first_mastered timestamptz,updated timestamptz not null default now(),
 primary key(uid,question)
);
create index progress_question on private.user_question_progress(question);
create index progress_review on private.user_question_progress(uid,updated desc) where state<>'mastered';
create table private.xp_events(
 uid uuid not null,question text not null,kind text not null check(kind in ('first','recovery')),
 points integer generated always as (case when kind='first' then 10 else 15 end) stored,
 session_id uuid not null,created_at timestamptz not null default now(), primary key(uid,question,kind),
 foreign key(session_id,question) references private.question_attempts(session_id,question) on delete cascade,
 foreign key(uid,question) references private.user_question_progress(uid,question) on delete cascade
);
create index xp_session on private.xp_events(session_id,question);

do $$
declare x text;
begin
 for x in select tablename from pg_tables where schemaname='private' loop
  execute format('alter table private.%I enable row level security',x);
 end loop;
 for x in select unnest(array['profiles','group_memberships','quiz_sessions','question_attempts','user_question_progress','xp_events']) loop
  execute format('create policy own_rows on private.%I for select to authenticated using(uid=(select auth.uid()))',x);
 end loop;
end $$;
-- Other tables deliberately have no policies. The only API is the checked dispatcher.
revoke all on all tables in schema private from public,anon,authenticated;

create function private.import_bank(bank jsonb) returns int language plpgsql
set search_path=pg_catalog,private as $$
declare q jsonb; o jsonb; count_rows integer:=0; k text;
begin
 for q in select * from jsonb_array_elements(bank->'topics') loop
  insert into topics values(q->>'id',(q->>'lecture')::int,q->>'name',q->>'file',(q->>'pages')::int)
  on conflict(id) do update set name=excluded.name,source=excluded.source,pages=excluded.pages
  where topics.lecture=excluded.lecture;
  if not found then raise exception 'Lecture number mismatch'; end if;
 end loop;
 for q in select * from jsonb_array_elements(bank->'questions') loop
  k:=q->>'id';
  if jsonb_array_length(q->'options')<>4 or not exists(select from topics where id=q->>'topic' and pages>=(q->>'page')::int)
  then raise exception 'Bad question %',k;end if;
  insert into questions(id,topic,prompt,difficulty,page)
   values(k,q->>'topic',q->>'prompt',q->>'difficulty',(q->>'page')::int)
   on conflict(id) do update set prompt=excluded.prompt,difficulty=excluded.difficulty,page=excluded.page
   where questions.topic=excluded.topic;
  if not found then raise exception 'Cannot move existing question %',k;end if;
  for o in select * from jsonb_array_elements(q->'options') loop
   insert into question_options values((o->>'id')::uuid,k,o->>'label')
   on conflict(id) do update set label=excluded.label where question_options.question=excluded.question;
   if not found then raise exception 'Choice ID already in use';end if;
  end loop;
  if (select count(*) from question_options where question=k)<>4 then raise exception 'Changed option IDs %',k;end if;
  insert into private_answer_keys values(k,(q->>'answer')::uuid,q->>'explanation')
  on conflict(question) do update set explanation=excluded.explanation
  where private_answer_keys.answer=excluded.answer;
  if not found then raise exception 'Retire and replace rekeyed question %',k;end if;
  count_rows:=count_rows+1;
 end loop;
 return count_rows;
end $$;
revoke all on all functions in schema private from public,anon,authenticated;
