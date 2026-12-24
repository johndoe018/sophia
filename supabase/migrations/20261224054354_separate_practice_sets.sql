-- Collections use the existing account, progress and session rules. A null
-- collection keeps a topic in the regular lecture pool.
alter table private.topics add column collection text check(btrim(collection)<>'');
alter table private.questions add column source_choices uuid[]
 check (cardinality(source_choices) in (4,5));

-- Keep the private import atomic. Each set supplies its own numbered items
-- and ordered options. Refuse to relabel an existing lecture as a set.
create function private.import_practice_set(bank jsonb, group_label text) returns integer
language plpgsql security invoker set search_path=pg_catalog,private as $$
declare tid text:=bank#>>'{topics,0,id}'; n integer:=jsonb_array_length(bank->'questions');
begin
 if tid is null or group_label is null or btrim(group_label)='' or jsonb_array_length(bank->'topics')<>1
   or n is null or n=0 or (bank#>>'{topics,0,pages}')::int is distinct from n
   or exists(select from topics where id=tid and collection is distinct from group_label)
   or exists(select from jsonb_array_elements(bank->'questions') with ordinality as j(item,idx)
      where item->>'topic' is distinct from tid or (item->>'page')::int is distinct from idx)
 then raise exception 'Invalid numbered practice set.';end if;
 perform import_bank(bank);
 update topics set collection=group_label where id=tid;
 update questions q set source_choices=array(
   select (opt->>'id')::uuid from jsonb_array_elements(item->'options')
    with ordinality as source(opt,idx) order by idx)
 from jsonb_array_elements(bank->'questions') as j(item)
 where q.id=item->>'id' and q.topic=tid;
 if (select count(*) from questions where topic=tid and active)<>n
   or (select count(distinct page) from questions where topic=tid and active and source_choices is not null)<>n
 then raise exception 'Incomplete practice set.';end if;
 return n;
end $$;
revoke all on function private.import_practice_set(jsonb,text) from public,anon,authenticated;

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
 -- Original numbering and choice order are preserved for standalone sets.
 with pool as materialized (
  select q.id, q.page, q.source_choices from questions q join topics unit on unit.id=q.topic
  left join user_question_progress pr on pr.uid=u and pr.question=q.id
  -- Retired content is accessible only by resuming a prior session or
  -- explicitly retrying that member's wrong answers from one.
  where (q.active or m='retry') and (
   (m='mixed' and unit.collection is null) or (m='topic' and q.topic=t) or
   (m='review' and pr.state in ('needs_review','learning') and (t is null or q.topic=t)
    and (p->>'question' is null or q.id=p->>'question')) or
   (m='retry' and exists(select from question_attempts a where a.uid=u and a.session_id=(p->>'previous')::uuid and a.question=q.id and not a.correct)))
  order by coalesce(pr.state='mastered',false),random()
  limit case when m='mixed' then nullif(n,0) end
 )
 insert into session_questions(session_id,pos,question,ordering)
 select sid,row_number() over(order by
    case when m='topic' and pool.source_choices is not null then pool.page end,random()),pool.id,
  coalesce(pool.source_choices,
    array(select o.id from question_options o where o.question=pool.id order by random())) from pool;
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
  select t.id,t.lecture,t.name,t.collection,count(*) total,count(pr.question) seen,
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
