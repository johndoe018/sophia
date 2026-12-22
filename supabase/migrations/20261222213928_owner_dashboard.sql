-- Enrol exactly one verified member through a separate privileged database operation.
-- The owner assignment is never part of a client request or a published migration.
create table private.app_owner (
 singleton boolean primary key default true check (singleton),
 uid uuid unique not null references private.group_memberships(uid) on delete cascade
);
alter table private.app_owner enable row level security;
revoke all on private.app_owner from public, anon, authenticated;

create function private.admin_metrics() returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,private as $$
declare
 owner_group uuid;
 midnight timestamptz := date_trunc('day', now(), 'Asia/Almaty');
 min_students constant integer := 5;
begin
 select m.group_id into owner_group
 from app_owner o join group_memberships m using(uid)
 where o.uid=auth.uid();
 if not found then raise exception 'Access denied.'; end if;

 return (
  with members as materialized (
   select m.uid,p.listed from group_memberships m join profiles p using(uid)
   where m.group_id=owner_group
  ), answers as materialized (
   select a.uid,a.question,a.correct,a.created_at
   from question_attempts a join members m using(uid)
  ), difficulty as (
   select t.lecture,t.name,count(*) attempts,count(*) filter(where not a.correct) mistakes
   from answers a join questions q on a.question=q.id join topics t on q.topic=t.id
   group by t.id having count(distinct a.uid)>=min_students
  )
  select jsonb_build_object(
   'asOf',now(),
   'registered',(select count(*) from auth.users where deleted_at is null
                  and email_confirmed_at is not null and not coalesce(is_anonymous,false)),
   'members',(select count(*) from members),
   'listed',(select count(*) from members where listed),
   'remaining',(select coalesce(sum(remaining),0) from group_invites
                where group_id=owner_group and expires_at>now()),
   'activeToday',count(distinct uid) filter(where created_at>=midnight),
   'attempts',count(*),
   'correct',count(*) filter(where correct),
   'minStudents',min_students,
   'topics',coalesce((select jsonb_agg(to_jsonb(d) order by
               d.mistakes::numeric/d.attempts desc,d.attempts desc,d.lecture)
               from difficulty d),'[]'::jsonb)
  ) from answers
 );
end $$;
revoke all on function private.admin_metrics() from public, anon, authenticated;

-- Preserve the existing authentication, membership, and rate-limit checks.
create or replace function private.dispatch(action text,payload jsonb) returns jsonb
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
 when 'home' then
  return overview(u,g) || jsonb_build_object('isOwner',exists(select from app_owner where uid=u));
 when 'admin' then return admin_metrics();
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
 when 'answer','next' then
  perform advance_quiz(u,payload,action='next');sid:=(payload->>'session')::uuid;
 else raise exception 'Unknown request.';
 end case;
 return quiz_view(u,sid);
end $$;
