create function private.allowed(u uuid,bucket text,max_hits int,period interval)
returns boolean language sql set search_path=pg_catalog,private as $$
 insert into limits(uid,kind) values(u,bucket)
 on conflict(uid,kind) do update set
 hits=case when limits.started+period<=now() then 1 else limits.hits+1 end,
 started=case when limits.started+period<=now() then now() else limits.started end
 returning hits<=max_hits
$$;

create function private.start_quiz(u uuid,p jsonb) returns uuid language plpgsql set search_path=pg_catalog,private as $$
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
  where q.active and (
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

create function private.quiz_view(u uuid,sid uuid) returns jsonb language plpgsql stable set search_path=pg_catalog,private as $$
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
   'question',q.id,'topic',t.name,'prompt',q.prompt,
   'options',(select jsonb_agg(jsonb_build_object('id',o.id,'label',o.label) order by array_position(sq.ordering,o.id))
    from question_options o where o.question=q.id),
   'feedback',case when a.selected is not null then jsonb_build_object(
    'selected',a.selected,'right',k.answer,'correct',a.correct,'state',a.state,
    'source',t.source,'page',q.page,'explanation',k.explanation,
    'xp',(select coalesce(sum(points),0) from xp_events x where x.session_id=sid and x.question=q.id and x.uid=u)) end)
  into result from session_questions sq join questions q on sq.question=q.id join topics t on t.id=q.topic
  left join question_attempts a on a.session_id=sid and a.question=q.id and a.uid=u
  left join private_answer_keys k on k.question=a.question
  where sq.session_id=sid and sq.pos=s.pos;
 end if;
 return result;
end $$;

-- The dispatcher locks this student's membership across every mutation, even in two different sessions.
create function private.advance_quiz(u uuid,p jsonb,advancing boolean) returns void language plpgsql set search_path=pg_catalog,private as $$
declare sid uuid:=(p->>'session')::uuid; q text:=p->>'question'; choice uuid:=(p->>'option')::uuid;
 s quiz_sessions; prior user_question_progress; ok boolean; next_state text; gained_ boolean; added_ boolean;
begin
 select * into s from quiz_sessions where uid=u and id=sid for update;
 if not found then raise exception 'Session unavailable.';end if;
 if s.finished is not null then return;end if;
 if not exists(select from session_questions where session_id=sid and pos=s.pos and question=q) then
  if exists(select from question_attempts where session_id=sid and question=q) then return;end if;
  raise exception 'This question is not current. Refresh your session.';
 end if;
 if exists(select from question_attempts where session_id=sid and question=q) then
  if advancing then
   update quiz_sessions set updated=now(),pos=least(pos+1,total),finished=case when pos=total then now() end where id=sid;
  end if;
  return;
 end if;
 if advancing then raise exception 'Answer the question first.'; end if;
 if not exists(select from question_options where question=q and id=choice) then raise exception 'Select an available option.';end if;
 select answer=choice into strict ok from private_answer_keys where question=q;
 select * into prior from user_question_progress where uid=u and question=q;
 next_state:=case
  when not ok then 'needs_review'
  when prior.state is null or prior.state='mastered' then 'mastered'
  when prior.state='learning' and prior.last_session<>sid and s.mode in ('review','retry') then 'mastered'
  else 'learning' end;
 gained_:=next_state='mastered' and prior.state is distinct from 'mastered';
 added_:=not ok and (prior.state is null or prior.state='mastered');
 insert into question_attempts(uid,session_id,question,selected,correct,state,gained,added)
 values(u,sid,q,choice,ok,next_state,gained_,added_);
 insert into user_question_progress(uid,question,state,wrong,last_session,first_mastered)
 values(u,q,next_state,coalesce(prior.wrong,0)+(not ok)::int,sid,case when gained_ then now() end)
 on conflict(uid,question) do update set state=excluded.state,wrong=excluded.wrong,last_session=sid,
  first_mastered=coalesce(user_question_progress.first_mastered,excluded.first_mastered),updated=now();
 if ok then
  insert into xp_events(uid,question,kind,session_id) values(u,q,'first',sid) on conflict do nothing;
  if gained_ and prior.state='learning' then
   insert into xp_events(uid,question,kind,session_id) values(u,q,'recovery',sid) on conflict do nothing;
  end if;
 end if;
 update quiz_sessions set updated=now() where id=sid;
end $$;
revoke all on all functions in schema private from public,anon,authenticated;
