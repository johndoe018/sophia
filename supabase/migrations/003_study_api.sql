create function private.overview(u uuid,g uuid) returns jsonb language sql stable set search_path=pg_catalog,private as $$
 with people as materialized (
  select p.uid,p.nickname,p.listed,p.created_at,
   (select coalesce(sum(points),0) from xp_events e where e.uid=p.uid) xp,
   count(*) filter(where pr.state='mastered' and q.active) mastered,
   count(pr.first_mastered) achieved
  from profiles p join group_memberships gm on gm.uid=p.uid and gm.group_id=g
  left join user_question_progress pr on pr.uid=p.uid left join questions q on q.id=pr.question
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

create function private.dispatch(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,private as $$
declare u uuid:=auth.uid(); g uuid; nick text; ranking boolean; sid uuid; r jsonb;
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
   update profiles set nickname=nick,listed=ranking where uid=u;
  end if;
  return '{"ok":true}'::jsonb;
 end if;
 if g is null then
  if action='home' then return 'null'::jsonb;end if;
  raise exception 'Join your group first.';
 end if;
 case action
 when 'home' then return overview(u,g);
 when 'mistakes' then
  select coalesce(jsonb_agg(to_jsonb(m)),'[]'::jsonb) into r from
   (select q.id,q.topic,q.prompt,pr.wrong,pr.state from user_question_progress pr
    join questions q on q.id=pr.question and q.active
    where pr.uid=u and pr.state<>'mastered' order by pr.updated desc,q.id
    limit 40 offset greatest(0,(payload->>'offset')::int)) m;
  return r;
 when 'start' then
  if not allowed(u,'start',60,interval '1 hour') then return jsonb_build_object('error','Session limit reached. Resume a saved session or try again later.');end if;
  sid:=start_quiz(u,payload);
 when 'read' then sid:=(payload->>'session')::uuid;
 when 'answer','next' then
  perform advance_quiz(u,payload,action='next');sid:=(payload->>'session')::uuid;
 else raise exception 'Unknown request.';
 end case;
 return quiz_view(u,sid);
end $$;
revoke all on all functions in schema private from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.dispatch(text,jsonb) to authenticated;

-- Only this invoker is exposed by PostgREST. Keep private out of exposed schemas.
create function public.study(action text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path=pg_catalog as $$
 select private.dispatch(action,payload)
$$;
revoke all on function public.study(text,jsonb) from public,anon,authenticated;
grant execute on function public.study(text,jsonb) to authenticated;
