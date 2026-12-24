-- Covers both existing accounts and new members. Older clients omit this preference.
alter table private.profiles add column highlight_answers boolean not null default true;

-- The optional study hint is the one-based position in this card's shuffled
-- choices. Other positions get only a status. Explanations require an attempt.
create function private.quiz_card(u uuid, sid uuid, target integer)
returns jsonb language sql stable security invoker set search_path=pg_catalog,private as $$
 select jsonb_build_object(
   'id',s.id,'finished',false,'reviewing',s.finished is not null,
   'pos',sq.pos,'total',s.total,'mode',s.mode,'title',s.title,
   'marks',(select jsonb_agg(attempt.correct order by item.pos)
     from session_questions item
     left join question_attempts attempt
       on attempt.session_id=item.session_id and attempt.question=item.question and attempt.uid=u
     where item.session_id=s.id),
   'question',q.id,'topic',q.source_topic,'prompt',q.prompt,'promptKk',q.prompt_kk,
   'hintPosition',case when a.selected is null and pr.highlight_answers
                       then array_position(sq.ordering,k.answer) end,
   'options',(select jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'labelKk',o.label_kk)
                  order by array_position(sq.ordering,o.id))
              from question_options o where o.question=q.id),
   'feedback',case when a.selected is not null then jsonb_build_object(
     'selected',a.selected,'right',k.answer,'correct',a.correct,'state',a.state,
     'source',q.source_file,'page',q.page,'explanation',k.explanation,'explanationKk',k.explanation_kk,
     'xp',(select coalesce(sum(points),0) from xp_events x
            where x.session_id=s.id and x.question=q.id and x.uid=u)) end)
 from quiz_sessions s
 join profiles pr on pr.uid=s.uid
 join session_questions sq on sq.session_id=s.id and sq.pos=target
 join questions q on sq.question=q.id
 left join question_attempts a on a.session_id=s.id and a.question=q.id and a.uid=u
 join private_answer_keys k on k.question=q.id
 where s.id=sid and s.uid=u and
       ((s.finished is null and target=s.pos) or (s.finished is not null and a.selected is not null))
$$;
revoke all on function private.quiz_card(uuid,uuid,integer) from public, anon, authenticated;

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
  result:=quiz_card(u,sid,s.pos);
 end if;
 return result;
end $$;

create or replace function private.advance_quiz(u uuid,p jsonb,advancing boolean) returns void language plpgsql set search_path=pg_catalog,private as $$
declare sid uuid:=(p->>'session')::uuid; q text:=p->>'question'; choice uuid:=(p->>'option')::uuid;
 next_pos integer; s quiz_sessions; prior user_question_progress; ok boolean; next_state text; gained_ boolean; added_ boolean;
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
   -- Move to the next unanswered item, wrapping to any skipped earlier ones.
   -- Reaching the highest numbered item does not imply completion.
   select coalesce(min(item.pos) filter (where item.pos>s.pos),min(item.pos)) into next_pos
    from session_questions item
    where item.session_id=sid and not exists (
     select from question_attempts a where a.session_id=sid and a.question=item.question);
   update quiz_sessions set updated=now(),pos=coalesce(next_pos,s.pos),
    finished=case when next_pos is null then now() end where id=sid and uid=u;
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

create or replace function private.dispatch(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,private as $$
declare u uuid:=auth.uid(); g uuid; nick text; ranking boolean; sid uuid; r jsonb; target integer; current_session quiz_sessions;
begin
 if u is null or not exists(select from auth.users where id=u and not coalesce(is_anonymous,false) and email_confirmed_at is not null)
  then raise exception 'Sign in again.';end if;
 if octet_length(payload::text)>2048 then raise exception 'Request too large.';end if;
 if not allowed(u,'api',180,interval '1 minute') then return jsonb_build_object('error','Too many requests. Please wait a minute.');end if;
 if action='delete' and payload->>'confirm'='true' then
  delete from auth.users where id=u;
  return jsonb_build_object('deleted',true);
 end if;
 select group_id into g from group_memberships where uid=u for update;
 if action='join' or action='edit' then
  nick:=btrim(payload->>'name');ranking:=coalesce((payload->>'listed')::boolean,false);
  if nick is null or char_length(nick) not between 2 and 28 or nick !~ '^[[:alnum:]][[:alnum:] ._''-]+$' or nick ~ '[[:cntrl:]]'
   then raise exception 'Use 2–28 letters, numbers, spaces or simple punctuation, starting with a letter or number.';end if;
  if action='join' then
   if g is not null then raise exception 'You have already joined a group.';end if;
   if not allowed(u,'invite',6,interval '15 minutes') then return jsonb_build_object('error','Please wait 15 minutes before trying another code.');end if;
   update group_invites set remaining=remaining-1
    where digest=sha256(convert_to(btrim(payload->>'code'),'UTF8')) and remaining>0 and expires_at>now()
    returning group_id into g;
   if not found then return jsonb_build_object('error','This invitation is invalid, expired or fully used.');end if;
   insert into profiles(uid,nickname,listed) values(u,nick,ranking);
   insert into group_memberships(uid,group_id) values(u,g);
  else
   if g is null then raise exception 'Join your group first.';end if;
   if payload ? 'theme' and coalesce(payload->>'theme','') not in ('light','dark') then
    raise exception 'Choose Light or Dark.';
   end if;
   if payload ? 'highlightAnswers' and jsonb_typeof(payload->'highlightAnswers') <> 'boolean' then
    raise exception 'Choose whether to highlight correct answers.';
   end if;
   update profiles set nickname=nick,listed=ranking,
    theme=coalesce(payload->>'theme',theme),
    highlight_answers=coalesce((payload->>'highlightAnswers')::boolean,highlight_answers)
   where uid=u;
  end if;
  return '{"ok":true}'::jsonb;
 end if;
 if g is null then
  if action='home' then return 'null'::jsonb;end if;
  raise exception 'Join your group first.';
 end if;
 case action
 when 'home' then
  return overview(u,g) || jsonb_build_object(
   'isOwner',exists(select from app_owner where uid=u),
   'theme',(select theme from profiles where uid=u),
   'highlightAnswers',(select highlight_answers from profiles where uid=u));
 when 'admin' then return admin_metrics();
 when 'admin_members' then return admin_members();
 when 'mistakes' then
  select coalesce(jsonb_agg(to_jsonb(m)),'[]'::jsonb) into r from
   (select q.id,q.topic,q.prompt,pr.wrong,pr.state from user_question_progress pr
    join questions q on q.id=pr.question and q.active
    where pr.uid=u and pr.state<>'mastered' and (nullif(payload->>'topic','') is null or q.topic=payload->>'topic') order by pr.updated desc,q.id
    limit 40 offset greatest(0,(payload->>'offset')::int)) m;
  return r;
 when 'start' then
  if not allowed(u,'start',60,interval '1 hour') then return jsonb_build_object('error','Session limit reached. Resume a saved session or try again later.');end if;
  sid:=start_quiz(u,payload);
 when 'read' then sid:=(payload->>'session')::uuid;
 when 'jump' then
  sid:=(payload->>'session')::uuid;
  select * into current_session from quiz_sessions where id=sid and uid=u for update;
  if not found then raise exception 'Session unavailable.';end if;
  if coalesce(payload->>'position','') !~ '^[1-9][0-9]{0,7}$' then
    raise exception 'Choose a question in this session.';
  end if;
  target:=(payload->>'position')::integer;
  if target>current_session.total then raise exception 'Choose a question in this session.';end if;
  if current_session.finished is null and target<>current_session.pos then
    -- A stale tab must not overwrite a position saved on another device.
    if not exists (select from session_questions item
      where item.session_id=sid and item.pos=current_session.pos and item.question=payload->>'question')
     then raise exception 'This session has moved. Refresh your saved state.';end if;
    update quiz_sessions set pos=target,updated=now() where id=sid and uid=u;
  end if;
  -- A completed session is always read-only. A regular read returns its summary.
  r:=quiz_card(u,sid,target);
  if r is null then raise exception 'Question unavailable.';end if;
  return r;
 when 'answer','next' then
  perform advance_quiz(u,payload,action='next');sid:=(payload->>'session')::uuid;
 else raise exception 'Unknown request.';
 end case;
 return quiz_view(u,sid);
end $$;
