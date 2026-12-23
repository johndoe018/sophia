-- Only a deliberate owner request reads account names. No tenant or user ID
-- comes from the client. Keep names out of the aggregate and study responses.
create function private.admin_members() returns jsonb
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
    (select count(*) from user_question_progress pr join questions q on q.id=pr.question
     where pr.uid=m.uid and pr.state='mastered' and q.active) mastered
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
revoke all on function private.admin_members() from public, anon, authenticated;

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
 when 'answer','next' then
  perform advance_quiz(u,payload,action='next');sid:=(payload->>'session')::uuid;
 else raise exception 'Unknown request.';
 end case;
 return quiz_view(u,sid);
end $$;
