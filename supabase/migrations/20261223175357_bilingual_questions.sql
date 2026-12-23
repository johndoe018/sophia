-- Questions in saved sessions keep their original citations across editions.
alter table private.questions
 add column prompt_kk text check (btrim(prompt_kk) <> ''),
 add column source_file text,
 add column source_topic text;
update private.questions q set source_file=t.source,source_topic=t.name
 from private.topics t where q.topic=t.id;
alter table private.questions alter column source_file set not null,
 alter column source_topic set not null;
alter table private.private_answer_keys add column explanation_kk text check (btrim(explanation_kk) <> '');
alter table private.question_options add column label_kk text check (btrim(label_kk) <> '');
create unique index unique_translation_per_choice
 on private.question_options(question,lower(btrim(label_kk))) where label_kk is not null;

alter table private.session_questions
 drop constraint session_questions_ordering_check,
 add constraint session_questions_ordering_check check (cardinality(ordering) in (4,5));

create or replace function private.import_bank(bank jsonb) returns int language plpgsql
set search_path=pg_catalog,private as $$
declare q jsonb; o jsonb; count_rows integer:=0; k text; n int; bilingual boolean;
begin
 for q in select * from jsonb_array_elements(bank->'topics') loop
  insert into topics values(q->>'id',(q->>'lecture')::int,q->>'name',q->>'file',(q->>'pages')::int)
  on conflict(id) do update set name=excluded.name,source=excluded.source,pages=excluded.pages
  where topics.lecture=excluded.lecture;
  if not found then raise exception 'Lecture number mismatch'; end if;
 end loop;
 for q in select * from jsonb_array_elements(bank->'questions') loop
  k:=q->>'id';
  n:=jsonb_array_length(q->'options');
  bilingual:=q->>'promptKk' is not null;
  if n is null or n not in (4,5)
   or (n=5 and not bilingual)
   or (q->>'explanationKk' is not null)<>bilingual
   or (bilingual and jsonb_typeof(q->'explanationKk')<>'string')
   or (bilingual and jsonb_typeof(q->'promptKk')<>'string')
   or exists(select from jsonb_array_elements(q->'options') opt
     where (opt->>'labelKk' is not null)<>bilingual
        or (bilingual and jsonb_typeof(opt->'labelKk')<>'string'))
   or (select count(distinct (opt->>'id')::uuid) from jsonb_array_elements(q->'options') opt)<>n
   or not exists(select from topics where id=q->>'topic' and pages>=(q->>'page')::int)
  then raise exception 'Bad question %',k;end if;
  -- A new edition uses new question IDs, even for the same lecture number.
  if exists(select from questions where id=k) and
    (select count(*) from question_options where question=k)<>n
   then raise exception 'Changed choice count %',k;end if;
  insert into questions(id,topic,prompt,prompt_kk,difficulty,page,source_file,source_topic)
   select k,t.id,q->>'prompt',q->>'promptKk',q->>'difficulty',(q->>'page')::int,t.source,t.name
    from topics t where t.id=q->>'topic'
   on conflict(id) do update set prompt=excluded.prompt,prompt_kk=excluded.prompt_kk,
    difficulty=excluded.difficulty,page=excluded.page,source_topic=excluded.source_topic
   where questions.topic=excluded.topic and questions.source_file=excluded.source_file;
  if not found then raise exception 'Cannot move existing question %',k;end if;
  for o in select * from jsonb_array_elements(q->'options') loop
   insert into question_options(id,question,label,label_kk)
    values((o->>'id')::uuid,k,o->>'label',o->>'labelKk')
   on conflict(id) do update set label=excluded.label,label_kk=excluded.label_kk
    where question_options.question=excluded.question;
   if not found then raise exception 'Choice ID already in use';end if;
  end loop;
  if (select count(*) from question_options where question=k)<>n then raise exception 'Changed option IDs %',k;end if;
  insert into private_answer_keys(question,answer,explanation,explanation_kk)
   values(k,(q->>'answer')::uuid,q->>'explanation',q->>'explanationKk')
  on conflict(question) do update set explanation=excluded.explanation,explanation_kk=excluded.explanation_kk
  where private_answer_keys.answer=excluded.answer;
  if not found then raise exception 'Retire and replace rekeyed question %',k;end if;
  count_rows:=count_rows+1;
 end loop;
 return count_rows;
end $$;

create or replace function private.quiz_view(u uuid,sid uuid) returns jsonb language plpgsql stable set search_path=pg_catalog,private as $$
declare s quiz_sessions; result jsonb;
begin
 select * into s from quiz_sessions where id=sid and uid=u;
 if not found then raise exception 'Session unavailable.';end if;
 if s.finished is not null then
  select jsonb_build_object('id',sid,'finished',true,'total',s.total,'correct',count(*) filter(where correct),
   'mastered',count(*) filter(where gained),'added',count(*) filter(where added),
   'xp',(select coalesce(sum(points),0) from xp_events where session_id=sid and uid=u))
   into result from question_attempts where session_id=sid and uid=u;
 else
  select jsonb_build_object('id',sid,'finished',false,'pos',s.pos,'total',s.total,'mode',s.mode,'title',s.title,
   'question',q.id,'topic',q.source_topic,'prompt',q.prompt,'promptKk',q.prompt_kk,
   'options',(select jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'labelKk',o.label_kk) order by array_position(sq.ordering,o.id))
    from question_options o where o.question=q.id),
   'feedback',case when a.selected is not null then jsonb_build_object(
    'selected',a.selected,'right',k.answer,'correct',a.correct,'state',a.state,
    'source',q.source_file,'page',q.page,'explanation',k.explanation,'explanationKk',k.explanation_kk,
    'xp',(select coalesce(sum(points),0) from xp_events x where x.session_id=sid and x.question=q.id and x.uid=u)) end)
  into result from session_questions sq join questions q on sq.question=q.id
  left join question_attempts a on a.session_id=sid and a.question=q.id and a.uid=u
  left join private_answer_keys k on k.question=a.question
  where sq.session_id=sid and sq.pos=s.pos;
 end if;
 return result;
end $$;

create or replace function private.start_quiz(u uuid,p jsonb) returns uuid language plpgsql set search_path=pg_catalog,private as $$
declare sid uuid:=(p->>'session')::uuid; m text:=p->>'mode'; t text:=p->>'topic';
 n integer:=coalesce((p->>'length')::int,0); title_ text; sz integer;
begin
 if exists(select from quiz_sessions where id=sid and uid=u) then return sid;end if;
 if sid is null or m is null or m not in ('mixed','topic','review','retry') or n not in (0,10,20,50) then raise exception 'Invalid practice mode.'; end if;
 if m='topic' then
  select name into title_ from topics where id=t;
  if not found then raise exception 'Choose a topic.'; end if;
 elsif m='mixed' then title_:='Mixed practice';
 elsif m='review' then title_:='Mistake review';
 else
  if not exists(select from quiz_sessions where id=(p->>'previous')::uuid and uid=u and finished is not null) then raise exception 'Session unavailable.';end if;
  title_:='Retry incorrect answers';
 end if;
 insert into quiz_sessions(id,uid,mode,title) values(sid,u,m,title_);
 -- Sample without replacement, then independently randomise the session and each answer array.
 with pool as materialized (
  select q.id from questions q left join user_question_progress pr on pr.uid=u and pr.question=q.id
  -- Retired content is accessible only by resuming a prior session or
  -- explicitly retrying that member's wrong answers from one.
  where (q.active or m='retry') and (
   m='mixed' or (m='topic' and q.topic=t) or
   (m='review' and pr.state in ('needs_review','learning') and (t is null or q.topic=t)
    and (p->>'question' is null or q.id=p->>'question')) or
   (m='retry' and exists(select from question_attempts a where a.uid=u and a.session_id=(p->>'previous')::uuid and a.question=q.id and not a.correct)))
  order by coalesce(pr.state='mastered',false),random()
  limit case when m='mixed' then nullif(n,0) end
 )
 insert into session_questions(session_id,pos,question,ordering)
 select sid,row_number() over(order by random()),pool.id,
  array(select o.id from question_options o where o.question=pool.id order by random()) from pool;
 get diagnostics sz=row_count;
 if sz=0 then raise exception 'No matching questions remain. Refresh your progress.';end if;
 update quiz_sessions set total=sz where id=sid;
 return sid;
end $$;

-- Lecture mastery covers only current questions. The group leaderboard
-- and the owner's matching directory retain all-time mastery for XP ties.
create or replace function private.overview(u uuid,g uuid) returns jsonb language sql stable set search_path=pg_catalog,private as $$
 with people as materialized (
  select p.uid,p.nickname,p.listed,p.created_at,
   (select coalesce(sum(points),0) from xp_events e where e.uid=p.uid) xp,
   count(*) filter(where pr.state='mastered') mastered,
   count(pr.first_mastered) achieved
  from profiles p join group_memberships gm on gm.uid=p.uid and gm.group_id=g
  left join user_question_progress pr on pr.uid=p.uid
  group by p.uid
 ), ranked as (
  select *,row_number() over(order by xp desc,mastered desc,created_at,uid) place from people where listed
 ), units as (
  select t.id,t.lecture,t.name,count(*) total,count(pr.question) seen,
   count(*) filter(where state='mastered') mastered,count(*) filter(where state in ('learning','needs_review')) review
  from topics t join questions q on q.topic=t.id and q.active
  left join user_question_progress pr on pr.question=q.id and pr.uid=u group by t.id
 ), activity as (
  select count(*) attempts,count(*) filter(where correct) correct,
    count(*) filter(where created_at>=now()-interval '7 days') recent,
    count(*) filter(where created_at>=now()-interval '7 days' and correct) recent_correct
  from question_attempts where uid=u
 )
 select jsonb_build_object('name',me.nickname,'listed',me.listed,'group',sg.name,'goal',sg.target,
 'attempts',a.attempts,'correct',a.correct,'recent',a.recent,'recentCorrect',a.recent_correct,
 'topics',coalesce((select jsonb_agg(to_jsonb(units) order by lecture) from units),'[]'::jsonb),
 'rankings',coalesce((select jsonb_agg(jsonb_build_object('place',place,'mine',uid=u,'name',nickname,'xp',xp,'mastered',mastered) order by place) from ranked),'[]'::jsonb),
 'achievements',(select coalesce(sum(achieved),0) from people),
 'open',coalesce((select jsonb_agg(jsonb_build_object('id',id,'mode',mode,'title',title,'pos',pos,'total',total) order by updated desc,id)
  from quiz_sessions where uid=u and finished is null),'[]'::jsonb))
 from people me cross join activity a cross join study_groups sg where me.uid=u and sg.id=g
$$;

create or replace function private.admin_members() returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,private as $$
declare owner_group uuid;
begin
 select m.group_id into owner_group
 from app_owner o join group_memberships m using(uid)
 where o.uid=auth.uid();
 if not found then raise exception 'Access denied.'; end if;

 return (
  with members as materialized (
   select p.uid,p.nickname,p.listed,p.created_at
   from profiles p join group_memberships m using(uid)
   where m.group_id=owner_group
  ), scores as (
   -- Follow private.overview's tiebreakers, including for duplicate nicknames.
   select m.uid,m.created_at,
    (select coalesce(sum(points),0) from xp_events e where e.uid=m.uid) xp,
    (select count(*) from user_question_progress pr
     where pr.uid=m.uid and pr.state='mastered') mastered
   from members m where m.listed
  ), ranked as (
   select uid,row_number() over(order by xp desc,mastered desc,created_at,uid) place
   from scores
  ), directory as (
   select m.nickname,r.place,m.uid,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),
             nullif(btrim(u.raw_user_meta_data->>'name'),'')) account_name
   from members m left join ranked r using(uid)
   join auth.users u on u.id=m.uid
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'nickname',nickname,'place',place,
   'accountName',case when position('@' in account_name)=0 then left(account_name,160) end
  ) order by place nulls last,lower(nickname),uid),'[]'::jsonb)
  from directory
 );
end $$;
