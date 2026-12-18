-- Run once in the Supabase SQL Editor (or `supabase db push`). No public table
-- or Storage policies are created. Only the Vercel server's service_role calls
-- these functions; visitors use independently scoped link capabilities.
create table if not exists public.remote_rooms (
  id uuid primary key,
  frame_id text not null check (frame_id in ('frame-1','frame-2','frame-3')),
  filter_id text not null check (filter_id in ('classic','vintage-bw-film','koreanSoftBeauty')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours'),
  client_hash text not null,
  left_batch uuid,
  right_batch uuid,
  check (right_batch is null or left_batch is not null)
);
create table if not exists public.remote_batches (
  id uuid primary key,
  room_id uuid not null references public.remote_rooms(id) on delete cascade,
  side text not null check (side in ('owner','guest')),
  captured_at jsonb not null check (jsonb_typeof(captured_at) = 'array' and jsonb_array_length(captured_at) = 4),
  paths text[] not null check (cardinality(paths) = 4),
  created_at timestamptz not null default now(),
  last_cleanup_at timestamptz
);
create table if not exists public.remote_rate_windows (
  key text not null,
  scope text not null,
  window_start timestamptz not null,
  hits integer not null,
  expires_at timestamptz not null,
  primary key (key, scope, window_start)
);
create index if not exists remote_rooms_expiry on public.remote_rooms(expires_at);
create index if not exists remote_rooms_creation on public.remote_rooms(created_at);
create index if not exists remote_batches_room on public.remote_batches(room_id);
alter table public.remote_rooms enable row level security;
alter table public.remote_batches enable row level security;
alter table public.remote_rate_windows enable row level security;
revoke all on public.remote_rooms, public.remote_batches, public.remote_rate_windows from public, anon, authenticated;
grant all on public.remote_rooms, public.remote_batches, public.remote_rate_windows to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('remote-photos','remote-photos',false,6291456,array['image/png'])
on conflict(id) do update set public = false, file_size_limit = 6291456, allowed_mime_types = array['image/png'];

-- Hard, shared limits protect an accountless deployment across server instances.
-- Owner can deliberately adjust the three constants after checking their plan.
create or replace function public.remote_create_room(p_id uuid, p_frame text, p_filter text, p_client text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.remote_rooms;
begin
  perform pg_advisory_xact_lock(718398261); -- serialize quota checks + insertion
  if length(p_client) <> 64 then raise exception 'REMOTE_INVALID_CLIENT'; end if;
  if (select count(*) from public.remote_rooms where client_hash=p_client and created_at > now()-interval '24 hours') >= 5 then
    raise exception 'REMOTE_RATE_LIMIT';
  end if;
  if (select count(*) from public.remote_rooms where created_at > now()-interval '24 hours') >= 20
    or (select count(*) from public.remote_rooms where expires_at > now()) >= 20 then
    raise exception 'REMOTE_CAPACITY';
  end if;
  insert into public.remote_rooms(id, frame_id, filter_id, client_hash) values (p_id,p_frame,p_filter,p_client) returning * into r;
  return to_jsonb(r) - 'client_hash';
end $$;

create or replace function public.remote_create_batch(p_room uuid, p_id uuid, p_side text, p_captured jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.remote_rooms; b public.remote_batches; paths text[];
begin
  perform pg_advisory_xact_lock(718398261); -- serialize global storage reservation
  select * into r from public.remote_rooms where id = p_room for update;
  if not found then raise exception 'REMOTE_NOT_FOUND'; end if;
  if r.expires_at <= now() then raise exception 'REMOTE_EXPIRED'; end if;
  if p_side not in ('owner','guest') then raise exception 'REMOTE_INVALID_ROLE'; end if;
  if p_side='guest' and r.left_batch is null then raise exception 'REMOTE_HOST_NOT_READY'; end if;
  if (p_side='owner' and r.left_batch is not null) or (p_side='guest' and r.right_batch is not null) then raise exception 'REMOTE_SIDE_COMPLETE'; end if;
  if jsonb_typeof(p_captured) <> 'array' or jsonb_array_length(p_captured) <> 4 then raise exception 'REMOTE_INVALID_PHOTOS'; end if;
  if exists(select 1 from jsonb_array_elements(p_captured) t where jsonb_typeof(t) <> 'number') then raise exception 'REMOTE_INVALID_PHOTOS'; end if;
  if (select count(*) from public.remote_batches where room_id=p_room and side=p_side) >= 3 then raise exception 'REMOTE_BATCH_LIMIT'; end if;
  -- Each batch reserves 4*6MiB, including uploads not yet received. A hard cap
  -- of 32 batches limits this bucket's possible image data to 768MiB. It also
  -- counts expired tombstones until every upload capability has expired.
  if (select count(*) from public.remote_batches) >= 32 then raise exception 'REMOTE_STORAGE_CAPACITY'; end if;
  paths := array[p_room||'/'||p_id||'/0.png',p_room||'/'||p_id||'/1.png',p_room||'/'||p_id||'/2.png',p_room||'/'||p_id||'/3.png'];
  insert into public.remote_batches(id,room_id,side,captured_at,paths) values (p_id,p_room,p_side,p_captured,paths) returning * into b;
  return to_jsonb(b);
end $$;

create or replace function public.remote_complete_side(p_room uuid, p_batch uuid, p_side text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.remote_rooms; b public.remote_batches;
begin
  select * into r from public.remote_rooms where id=p_room for update;
  if not found then raise exception 'REMOTE_NOT_FOUND'; end if;
  if r.expires_at <= now() then raise exception 'REMOTE_EXPIRED'; end if;
  select * into b from public.remote_batches where id=p_batch and room_id=p_room and side=p_side;
  if not found or p_side not in ('owner','guest') then raise exception 'REMOTE_INVALID_BATCH'; end if;
  if (p_side='owner' and r.left_batch=p_batch) or (p_side='guest' and r.right_batch=p_batch) then return to_jsonb(r)-'client_hash'; end if;
  if b.created_at <= now()-interval '2 hours' then raise exception 'REMOTE_BATCH_EXPIRED'; end if;
  if p_side='guest' and r.left_batch is null then raise exception 'REMOTE_HOST_NOT_READY'; end if;
  if (p_side='owner' and r.left_batch is not null) or (p_side='guest' and r.right_batch is not null) then raise exception 'REMOTE_SIDE_COMPLETE'; end if;
  if p_side='owner' then update public.remote_rooms set left_batch=p_batch where id=p_room returning * into r;
  else update public.remote_rooms set right_batch=p_batch where id=p_room returning * into r; end if;
  return to_jsonb(r)-'client_hash';
end $$;

create or replace function public.remote_rate_limit(p_key text, p_scope text, p_limit integer, p_seconds integer)
returns void language plpgsql security definer set search_path = '' as $$
declare t timestamptz; n integer;
begin
  if p_limit < 1 or p_limit > 1000 or p_seconds < 1 or p_seconds > 86400 or length(p_key)>128 or length(p_scope)>32 then raise exception 'REMOTE_INVALID_RATE'; end if;
  t := to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds);
  insert into public.remote_rate_windows as w(key,scope,window_start,hits,expires_at)
    values(p_key,p_scope,t,1,t+make_interval(secs=>p_seconds))
    on conflict(key,scope,window_start) do update set hits=w.hits+1 returning hits into n;
  if n > p_limit then raise exception 'REMOTE_RATE_LIMIT'; end if;
end $$;

create or replace function public.remote_cleanup_candidates(p_limit integer default 100)
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('batch',to_jsonb(s)-'expired_room','expiredRoom',s.expired_room)), '[]'::jsonb)
  from (
    select b.*, (r.expires_at<=now()) as expired_room
    from public.remote_batches b join public.remote_rooms r on r.id=b.room_id
    where r.expires_at<=now()
      or (b.created_at < now()-interval '2 hours 15 minutes' and b.id is distinct from r.left_batch and b.id is distinct from r.right_batch)
    order by b.last_cleanup_at asc nulls first, b.created_at asc limit least(greatest(p_limit,1),100)
  ) s;
$$;

create or replace function public.remote_purge_metadata()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Wait out every capability's possible two-hour lifetime, and require a
  -- successful Storage delete after that window before dropping the manifest.
  delete from public.remote_rooms r where r.expires_at < now()-interval '2 hours 15 minutes'
    and not exists(select 1 from public.remote_batches b where b.room_id=r.id and (b.last_cleanup_at is null or b.last_cleanup_at < r.expires_at+interval '2 hours'));
  delete from public.remote_rate_windows where expires_at<now()-interval '1 hour';
end $$;

revoke execute on function public.remote_create_room(uuid,text,text,text) from public, anon, authenticated;
revoke execute on function public.remote_create_batch(uuid,uuid,text,jsonb) from public, anon, authenticated;
revoke execute on function public.remote_complete_side(uuid,uuid,text) from public, anon, authenticated;
revoke execute on function public.remote_rate_limit(text,text,integer,integer) from public, anon, authenticated;
revoke execute on function public.remote_cleanup_candidates(integer) from public, anon, authenticated;
revoke execute on function public.remote_purge_metadata() from public, anon, authenticated;
grant execute on function public.remote_create_room(uuid,text,text,text), public.remote_create_batch(uuid,uuid,text,jsonb),
  public.remote_complete_side(uuid,uuid,text), public.remote_rate_limit(text,text,integer,integer),
  public.remote_cleanup_candidates(integer), public.remote_purge_metadata() to service_role;

notify pgrst, 'reload schema';
