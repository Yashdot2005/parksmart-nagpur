-- =====================================================================
-- ParkSmart Nagpur - functions.sql
-- Trusted business logic. Run AFTER schema.sql and BEFORE rls.sql.
--
-- Rules followed by every SECURITY DEFINER function in this file:
--   * set search_path = ''  (every object is schema-qualified)
--   * checks the caller identity with auth.uid()
--   * checks the caller role inside the database (never trusts the browser)
--   * validates every argument (types, lengths, ranges, state transitions)
--   * writes an audit event for critical changes
--   * EXECUTE is revoked from PUBLIC and granted only to the roles that need it
--
-- Error convention: business errors raise SQLSTATE P0001 with a short machine
-- code in MESSAGE (e.g. 'rate_limited') and the offending field in DETAIL.
-- The frontend maps these codes to translated, user-friendly messages.
-- Permission denials are audited and returned as {"error":"forbidden"} so the
-- audit row is committed (a raised exception would roll it back).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Generic helpers (private schema - not exposed through the API)
-- ---------------------------------------------------------------------
create or replace function private.fail(p_code text, p_field text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = coalesce(p_field, '');
end;
$$;

create or replace function private.clean_text(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(coalesce(p, ''), E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g')), '');
$$;

create or replace function private.require_text(p text, p_field text, p_min integer, p_max integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := private.clean_text(p);
begin
  if v is null or char_length(v) < p_min or char_length(v) > p_max then
    perform private.fail('invalid_input', p_field);
  end if;
  return v;
end;
$$;

create or replace function private.optional_text(p text, p_field text, p_max integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := private.clean_text(p);
begin
  if v is not null and char_length(v) > p_max then
    perform private.fail('invalid_input', p_field);
  end if;
  return v;
end;
$$;

create or replace function private.check_location(p_area text, p_lat numeric, p_lng numeric)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_area is null or p_area not in ('Sitabuldi', 'Dharampeth', 'Sadar') then
    perform private.fail('invalid_input', 'area');
  end if;
  if p_lat is null or p_lat < 20.9 or p_lat > 21.3 then
    perform private.fail('invalid_input', 'latitude');
  end if;
  if p_lng is null or p_lng < 78.9 or p_lng > 79.3 then
    perform private.fail('invalid_input', 'longitude');
  end if;
end;
$$;

create or replace function private.check_capacity(p_2w integer, p_4w integer)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_2w is null or p_2w < 0 or p_2w > 200 then
    perform private.fail('invalid_input', 'capacity_2w');
  end if;
  if p_4w is null or p_4w < 0 or p_4w > 200 then
    perform private.fail('invalid_input', 'capacity_4w');
  end if;
  if p_2w + p_4w = 0 then
    perform private.fail('invalid_input', 'capacity_2w');
  end if;
end;
$$;

-- Great-circle distance in metres (haversine).
create or replace function private.distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8
language sql
immutable
set search_path = ''
as $$
  select 2 * 6371008.8 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

-- Legal-now check in Asia/Kolkata, independent of the server/browser time zone.
-- Overnight ranges (e.g. 22:00-06:00) wrap past midnight. NULL/NULL = legal all day.
create or replace function private.is_legal_at(p_from time, p_to time, p_at timestamptz default now())
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when p_from is null or p_to is null then true
    when p_from < p_to then
      (p_at at time zone 'Asia/Kolkata')::time >= p_from and (p_at at time zone 'Asia/Kolkata')::time < p_to
    else
      (p_at at time zone 'Asia/Kolkata')::time >= p_from or (p_at at time zone 'Asia/Kolkata')::time < p_to
  end;
$$;

-- ---------------------------------------------------------------------
-- Identity / role helpers (used by RLS policies and RPCs)
-- A disabled account has no effective role -> fails closed everywhere.
-- ---------------------------------------------------------------------
create or replace function private.caller_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid() and not p.is_disabled;
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.role = 'admin' from public.profiles p where p.id = auth.uid() and not p.is_disabled), false);
$$;

create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_disabled);
$$;

create or replace function private.is_zone_partner(p_zone_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.parking_zones z
    join public.profiles p on p.id = z.partner_id
    where z.id = p_zone_id and z.partner_id = auth.uid() and not p.is_disabled
      and p.role in ('partner', 'admin')
  );
$$;

-- Storage helper: is this object the published photo of an approved, active zone?
create or replace function private.is_public_zone_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.parking_zones z
    where z.photo_url = p_name and z.verification_status = 'approved' and z.is_active
  );
$$;

-- ---------------------------------------------------------------------
-- Audit + notifications (only callable from other trusted functions)
-- Never put passwords, tokens or unnecessary personal data in metadata.
-- ---------------------------------------------------------------------
create or replace function private.audit(p_action text, p_entity_type text, p_entity_id text, p_metadata jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    (select p.role::text from public.profiles p where p.id = auth.uid()),
    p_action,
    p_entity_type,
    p_entity_id,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

create or replace function private.deny(p_rpc text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- throttle: at most one permission.denied row per actor per RPC per minute
  if not exists (
    select 1 from public.audit_logs a
    where a.action = 'permission.denied' and a.entity_id = p_rpc
      and a.actor_id is not distinct from auth.uid()
      and a.created_at > now() - interval '1 minute'
  ) then
    perform private.audit('permission.denied', 'rpc', p_rpc, '{}'::jsonb);
  end if;
  return jsonb_build_object('error', 'forbidden');
end;
$$;

create or replace function private.notify(p_user uuid, p_kind text, p_params jsonb, p_link text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null then
    return;
  end if;
  insert into public.notifications (user_id, kind, params, link)
  values (p_user, p_kind, coalesce(p_params, '{}'::jsonb), p_link);
end;
$$;

create or replace function private.require_user()
returns public.app_role
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  if auth.uid() is null then
    perform private.fail('not_authenticated');
  end if;
  v_role := private.caller_role();
  if v_role is null then
    perform private.fail('account_disabled');
  end if;
  return v_role;
end;
$$;

-- Duplicate detection: same normalised name in the same area, or within 25 m.
create or replace function private.is_duplicate_location(
  p_name text, p_area text, p_lat numeric, p_lng numeric,
  p_exclude_submission uuid default null, p_exclude_zone uuid default null, p_zones_only boolean default false)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.parking_zones z
    where z.verification_status <> 'rejected'
      and (p_exclude_zone is null or z.id <> p_exclude_zone)
      and (
        (lower(btrim(z.name)) = lower(btrim(p_name)) and z.area = p_area)
        or private.distance_m(z.latitude::float8, z.longitude::float8, p_lat::float8, p_lng::float8) < 25
      )
  )
  or (not p_zones_only and exists (
    select 1 from public.zone_submissions s
    where s.status in ('pending', 'under_review', 'needs_info')
      and (p_exclude_submission is null or s.id <> p_exclude_submission)
      and (
        (lower(btrim(s.lane_name)) = lower(btrim(p_name)) and s.area = p_area)
        or private.distance_m(s.latitude::float8, s.longitude::float8, p_lat::float8, p_lng::float8) < 25
      )
  ));
$$;

-- Photo paths must be 1-3 distinct objects the caller uploaded into their own folder.
create or replace function private.valid_photo_paths(p_paths text[], p_owner uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  if p_paths is null or cardinality(p_paths) < 1 or cardinality(p_paths) > 3 then
    return false;
  end if;
  if (select count(distinct x) from unnest(p_paths) as x) <> cardinality(p_paths) then
    return false;
  end if;
  foreach v_path in array p_paths loop
    if v_path is null or v_path !~ ('^' || p_owner::text
         || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
      return false;
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'submission-photos' and o.name = v_path) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- Cryptographically random, URL-safe QR token (32 random bytes -> 43 chars).
create or replace function private.new_qr_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
$$;

create or replace function private.hash_qr_token(p_token text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select extensions.digest(convert_to(p_token, 'UTF8'), 'sha256');
$$;

-- ---------------------------------------------------------------------
-- Triggers: profile creation and role-change protection
-- ---------------------------------------------------------------------

-- New auth user -> profile. Public signup may ONLY create driver or contributor;
-- any other role value sent by the browser is ignored.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role  public.app_role := 'driver';
  v_name  text;
  v_phone text;
  v_lang  text;
begin
  if (new.raw_user_meta_data ->> 'role') = 'contributor' then
    v_role := 'contributor';
  end if;
  v_name := left(coalesce(private.clean_text(new.raw_user_meta_data ->> 'full_name'), ''), 80);
  if char_length(v_name) < 2 then
    v_name := 'ParkSmart user';
  end if;
  v_phone := new.raw_user_meta_data ->> 'phone';
  if v_phone is null or v_phone !~ '^[6-9][0-9]{9}$' then
    v_phone := null;
  end if;
  v_lang := coalesce(new.raw_user_meta_data ->> 'language', 'en');
  if v_lang not in ('en', 'hi', 'mr') then
    v_lang := 'en';
  end if;

  insert into public.profiles (id, full_name, phone, role, preferred_language)
  values (new.id, v_name, v_phone, v_role, v_lang)
  on conflict (id) do nothing;

  perform private.notify(new.id, 'welcome', jsonb_build_object('role', v_role), '/');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Block any change of role / disabled state unless it comes from a trusted admin RPC
-- (which sets a transaction-local flag) or from a database operator session
-- (SQL editor / migrations, where auth.uid() is null).
create or replace function private.protect_profile_privileges()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception using errcode = 'P0001', message = 'forbidden', detail = 'id';
  end if;
  if (new.role is distinct from old.role
      or new.is_disabled is distinct from old.is_disabled
      or new.disabled_reason is distinct from old.disabled_reason)
     and coalesce(current_setting('app.privileged_profile_change', true), '') <> 'on'
     and auth.uid() is not null then
    raise exception using errcode = 'P0001', message = 'forbidden', detail = 'role';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_privileges on public.profiles;
create trigger protect_profile_privileges
  before update on public.profiles
  for each row execute function private.protect_profile_privileges();

-- Audit log is append-only, even for privileged API roles.
create or replace function private.audit_logs_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = 'forbidden', detail = 'audit_logs are append-only';
end;
$$;

drop trigger if exists audit_logs_no_update on public.audit_logs;
create trigger audit_logs_no_update
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_immutable();

-- Verification fields of a zone can only change through admin RPCs.
create or replace function private.protect_zone_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.verification_status is distinct from old.verification_status
      or new.verified_by is distinct from old.verified_by
      or new.verified_at is distinct from old.verified_at
      or new.partner_id is distinct from old.partner_id)
     and coalesce(current_setting('app.privileged_zone_change', true), '') <> 'on'
     and auth.uid() is not null then
    raise exception using errcode = 'P0001', message = 'forbidden', detail = 'verification_status';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_zone_verification on public.parking_zones;
create trigger protect_zone_verification
  before update on public.parking_zones
  for each row execute function private.protect_zone_verification();

-- =====================================================================
-- PUBLIC RPCs (exposed through PostgREST)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Live status inputs for the Trust Score (public, approved zones only).
-- Reporter identities are never returned.
-- ---------------------------------------------------------------------
create or replace function public.get_zone_status(p_zone_ids uuid[] default null)
returns table (
  zone_id uuid,
  latest_status public.availability_status,
  latest_report_at timestamptz,
  latest_source public.report_source,
  reports_30m integer,
  agreeing_30m integer,
  last_partner_confirmed_at timestamptz,
  open_wrong_info integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with z as (
    select pz.id
    from public.parking_zones pz
    where pz.verification_status = 'approved' and pz.is_active
      and (p_zone_ids is null or pz.id = any (p_zone_ids))
  ),
  latest as (
    select distinct on (r.zone_id) r.zone_id, r.status, r.created_at, r.source
    from public.parking_reports r
    join z on z.id = r.zone_id
    where r.created_at > now() - interval '24 hours'
    order by r.zone_id, r.created_at desc
  ),
  recent as (
    select r.zone_id,
           count(*)::int as total,
           count(*) filter (where r.status = l.status)::int as agreeing
    from public.parking_reports r
    join latest l on l.zone_id = r.zone_id
    where r.created_at > now() - interval '30 minutes'
    group by r.zone_id
  ),
  partner as (
    select r.zone_id, max(r.created_at) as confirmed_at
    from public.parking_reports r
    join z on z.id = r.zone_id
    where r.source = 'partner' and r.created_at > now() - interval '24 hours'
    group by r.zone_id
  ),
  complaints as (
    select c.zone_id, count(*)::int as open_count
    from public.complaints c
    join z on z.id = c.zone_id
    where c.category = 'wrong_info' and c.status in ('open', 'in_review')
    group by c.zone_id
  )
  select z.id,
         coalesce(l.status, 'unknown'),
         l.created_at,
         l.source,
         coalesce(rc.total, 0),
         coalesce(rc.agreeing, 0),
         p.confirmed_at,
         coalesce(c.open_count, 0)
  from z
  left join latest l on l.zone_id = z.id
  left join recent rc on rc.zone_id = z.id
  left join partner p on p.zone_id = z.id
  left join complaints c on c.zone_id = z.id;
$$;

-- ---------------------------------------------------------------------
-- Availability report (driver, contributor, partner, admin)
-- Anti-spam: 1 per user per lane per 2 minutes, max 30 per user per hour.
-- ---------------------------------------------------------------------
create or replace function public.report_availability(p_zone_id uuid, p_status text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   public.app_role;
  v_zone   public.parking_zones%rowtype;
  v_status public.availability_status;
  v_source public.report_source;
  v_note   text;
  v_id     uuid;
begin
  v_role := private.require_user();

  if p_status is null or p_status not in ('available', 'limited', 'full', 'unknown') then
    perform private.fail('invalid_input', 'status');
  end if;
  v_status := p_status::public.availability_status;
  v_note := private.optional_text(p_note, 'note', 200);

  select * into v_zone from public.parking_zones
  where id = p_zone_id and verification_status = 'approved' and is_active;
  if not found then
    perform private.fail('not_found', 'zone_id');
  end if;

  -- serialise per user so concurrent requests cannot bypass the limits
  perform pg_advisory_xact_lock(hashtextextended('report:' || v_uid::text, 0));

  if exists (
    select 1 from public.parking_reports r
    where r.reporter_id = v_uid and r.zone_id = p_zone_id and r.created_at > now() - interval '2 minutes'
  ) then
    perform private.fail('rate_limited', 'zone_cooldown');
  end if;

  if (select count(*) from public.parking_reports r
      where r.reporter_id = v_uid and r.created_at > now() - interval '1 hour') >= 30 then
    perform private.fail('rate_limited', 'hourly_limit');
  end if;

  v_source := case
    when v_zone.partner_id = v_uid and v_role in ('partner', 'admin') then 'partner'
    when v_role = 'admin' then 'admin'
    when v_role = 'contributor' then 'contributor'
    else 'driver'
  end;

  insert into public.parking_reports (zone_id, reporter_id, status, source, note)
  values (p_zone_id, v_uid, v_status, v_source, v_note)
  returning id into v_id;

  -- touch the public zone row so Realtime subscribers refresh their status
  update public.parking_zones set last_report_at = now() where id = p_zone_id;

  return jsonb_build_object('id', v_id, 'source', v_source);
end;
$$;

-- ---------------------------------------------------------------------
-- Partner: temporary closure / reopen of an assigned lane (max 7 days)
-- ---------------------------------------------------------------------
create or replace function public.partner_set_closure(p_zone_id uuid, p_closed_until timestamptz, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role   public.app_role;
  v_reason text;
begin
  v_role := private.require_user();
  if not (private.is_zone_partner(p_zone_id) or v_role = 'admin') then
    return private.deny('partner_set_closure');
  end if;

  if p_closed_until is not null then
    if p_closed_until <= now() or p_closed_until > now() + interval '7 days' then
      perform private.fail('invalid_input', 'closed_until');
    end if;
    v_reason := private.require_text(p_reason, 'reason', 5, 200);
  end if;

  update public.parking_zones
  set closed_until = p_closed_until,
      closure_reason = case when p_closed_until is null then null else v_reason end
  where id = p_zone_id and verification_status = 'approved';
  if not found then
    perform private.fail('not_found', 'zone_id');
  end if;

  perform private.audit(
    case when p_closed_until is null then 'zone.reopened' else 'zone.closed_temporarily' end,
    'parking_zone', p_zone_id::text,
    jsonb_build_object('closed_until', p_closed_until));
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Parking sessions
-- ---------------------------------------------------------------------
create or replace function public.check_in(p_zone_id uuid, p_vehicle text, p_qr_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_zone_id uuid := p_zone_id;
  v_zone    public.parking_zones%rowtype;
  v_vehicle public.vehicle_type;
  v_id      uuid;
  v_at      timestamptz;
begin
  perform private.require_user();

  if p_vehicle is null or p_vehicle not in ('2w', '4w') then
    perform private.fail('invalid_input', 'vehicle_type');
  end if;
  v_vehicle := p_vehicle::public.vehicle_type;

  if p_qr_token is not null then
    if p_qr_token !~ '^[A-Za-z0-9_-]{43}$' then
      perform private.fail('qr_invalid');
    end if;
    select q.zone_id into v_zone_id
    from public.zone_qr_codes q
    where q.token_hash = private.hash_qr_token(p_qr_token) and q.is_active;
    if v_zone_id is null or (p_zone_id is not null and v_zone_id <> p_zone_id) then
      perform private.fail('qr_invalid');
    end if;
  end if;

  select * into v_zone from public.parking_zones
  where id = v_zone_id and verification_status = 'approved' and is_active;
  if not found then
    perform private.fail('not_found', 'zone_id');
  end if;
  if v_zone.closed_until is not null and v_zone.closed_until > now() then
    perform private.fail('zone_closed');
  end if;
  if (v_vehicle = '2w' and v_zone.capacity_2w = 0) or (v_vehicle = '4w' and v_zone.capacity_4w = 0) then
    perform private.fail('vehicle_not_allowed', 'vehicle_type');
  end if;
  if not private.is_legal_at(v_zone.allowed_from, v_zone.allowed_to, now()) then
    perform private.fail('not_legal_now');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('session:' || v_uid::text, 0));
  if (select count(*) from public.parking_sessions s
      where s.driver_id = v_uid and s.checked_in_at > now() - interval '1 hour') >= 10 then
    perform private.fail('rate_limited', 'checkin_limit');
  end if;

  begin
    insert into public.parking_sessions (driver_id, zone_id, vehicle_type, via_qr)
    values (v_uid, v_zone.id, v_vehicle, p_qr_token is not null)
    returning id, checked_in_at into v_id, v_at;
  exception when unique_violation then
    perform private.fail('session_open');
  end;

  return jsonb_build_object('id', v_id, 'zone_id', v_zone.id, 'checked_in_at', v_at);
end;
$$;

create or replace function public.check_out()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.parking_sessions%rowtype;
begin
  perform private.require_user();
  update public.parking_sessions
  set checked_out_at = now()
  where driver_id = v_uid and checked_out_at is null
  returning * into v_row;
  if not found then
    perform private.fail('no_open_session');
  end if;
  return jsonb_build_object(
    'id', v_row.id,
    'zone_id', v_row.zone_id,
    'checked_in_at', v_row.checked_in_at,
    'checked_out_at', v_row.checked_out_at,
    'duration_minutes', greatest(0, floor(extract(epoch from (v_row.checked_out_at - v_row.checked_in_at)) / 60))::int
  );
end;
$$;

-- Public: resolve a scanned QR token to its lane. Only the zone id is returned.
create or replace function public.resolve_qr(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_zone_id uuid;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    perform private.fail('qr_invalid');
  end if;
  select q.zone_id into v_zone_id
  from public.zone_qr_codes q
  join public.parking_zones z on z.id = q.zone_id
  where q.token_hash = private.hash_qr_token(p_token) and q.is_active
    and z.verification_status = 'approved' and z.is_active;
  if v_zone_id is null then
    perform private.fail('qr_invalid');
  end if;
  return jsonb_build_object('zone_id', v_zone_id);
end;
$$;

-- ---------------------------------------------------------------------
-- Contributor submissions
-- ---------------------------------------------------------------------
create or replace function public.submit_zone(
  p_lane_name text, p_area text, p_latitude numeric, p_longitude numeric,
  p_capacity_2w integer, p_capacity_4w integer,
  p_restrictions text, p_road_notes text, p_observations text, p_photo_paths text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_role public.app_role;
  v_name text;
  v_id   uuid;
begin
  v_role := private.require_user();
  if v_role not in ('contributor', 'partner', 'admin') then
    return private.deny('submit_zone');
  end if;

  v_name := private.require_text(p_lane_name, 'lane_name', 3, 120);
  perform private.check_location(p_area, p_latitude, p_longitude);
  perform private.check_capacity(p_capacity_2w, p_capacity_4w);
  if not private.valid_photo_paths(p_photo_paths, v_uid) then
    perform private.fail('invalid_input', 'photos');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('submit:' || v_uid::text, 0));
  if (select count(*) from public.zone_submissions s
      where s.contributor_id = v_uid and s.created_at > now() - interval '24 hours') >= 5 then
    perform private.fail('rate_limited', 'daily_submissions');
  end if;

  if private.is_duplicate_location(v_name, p_area, p_latitude, p_longitude) then
    perform private.fail('duplicate', 'lane_name');
  end if;

  insert into public.zone_submissions (
    contributor_id, lane_name, area, latitude, longitude, capacity_2w, capacity_4w,
    restrictions, road_notes, observations, photo_paths)
  values (
    v_uid, v_name, p_area, round(p_latitude, 6), round(p_longitude, 6), p_capacity_2w, p_capacity_4w,
    private.optional_text(p_restrictions, 'restrictions', 500),
    private.optional_text(p_road_notes, 'road_notes', 500),
    private.optional_text(p_observations, 'observations', 1000),
    p_photo_paths)
  returning id into v_id;

  perform private.audit('submission.created', 'zone_submission', v_id::text, jsonb_build_object('area', p_area));
  return jsonb_build_object('id', v_id, 'status', 'pending');
end;
$$;

create or replace function public.update_submission(
  p_id uuid, p_lane_name text, p_area text, p_latitude numeric, p_longitude numeric,
  p_capacity_2w integer, p_capacity_4w integer,
  p_restrictions text, p_road_notes text, p_observations text, p_photo_paths text[],
  p_response text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_sub  public.zone_submissions%rowtype;
  v_name text;
begin
  perform private.require_user();

  select * into v_sub from public.zone_submissions where id = p_id for update;
  if not found or v_sub.contributor_id is distinct from v_uid then
    -- do not reveal whether someone else's submission exists (IDOR)
    perform private.fail('not_found', 'id');
  end if;
  if v_sub.status not in ('pending', 'needs_info') then
    perform private.fail('invalid_state');
  end if;

  v_name := private.require_text(p_lane_name, 'lane_name', 3, 120);
  perform private.check_location(p_area, p_latitude, p_longitude);
  perform private.check_capacity(p_capacity_2w, p_capacity_4w);
  if not private.valid_photo_paths(p_photo_paths, v_uid) then
    perform private.fail('invalid_input', 'photos');
  end if;
  if private.is_duplicate_location(v_name, p_area, p_latitude, p_longitude, p_id) then
    perform private.fail('duplicate', 'lane_name');
  end if;
  if v_sub.status = 'needs_info' then
    perform private.require_text(p_response, 'response', 5, 1000);
  end if;

  update public.zone_submissions set
    lane_name = v_name,
    area = p_area,
    latitude = round(p_latitude, 6),
    longitude = round(p_longitude, 6),
    capacity_2w = p_capacity_2w,
    capacity_4w = p_capacity_4w,
    restrictions = private.optional_text(p_restrictions, 'restrictions', 500),
    road_notes = private.optional_text(p_road_notes, 'road_notes', 500),
    observations = private.optional_text(p_observations, 'observations', 1000),
    photo_paths = p_photo_paths,
    contributor_response = coalesce(private.optional_text(p_response, 'response', 1000), contributor_response),
    status = 'pending'
  where id = p_id;

  perform private.audit('submission.updated', 'zone_submission', p_id::text,
    jsonb_build_object('previous_status', v_sub.status));
  return jsonb_build_object('id', p_id, 'status', 'pending');
end;
$$;

-- Contributor withdraws (deletes) their own pending submission.
create or replace function public.withdraw_submission(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  perform private.require_user();
  delete from public.zone_submissions
  where id = p_id and contributor_id = v_uid and status in ('pending', 'needs_info');
  if not found then
    perform private.fail('not_found', 'id');
  end if;
  perform private.audit('submission.withdrawn', 'zone_submission', p_id::text, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: verification workflow (controlled state transitions)
--   pending -> under_review | needs_info | approved | rejected
--   under_review -> needs_info | approved | rejected
--   needs_info -> pending (contributor responds) | approved | rejected
--   approved, rejected -> terminal
-- ---------------------------------------------------------------------
create or replace function public.admin_review_submission(p_id uuid, p_action text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub  public.zone_submissions%rowtype;
  v_note text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_review_submission');
  end if;
  if p_action not in ('start_review', 'request_info') then
    perform private.fail('invalid_input', 'action');
  end if;

  select * into v_sub from public.zone_submissions where id = p_id for update;
  if not found then
    perform private.fail('not_found', 'id');
  end if;

  if p_action = 'start_review' then
    if v_sub.status <> 'pending' then
      perform private.fail('invalid_state');
    end if;
    update public.zone_submissions set status = 'under_review', reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
  else
    if v_sub.status not in ('pending', 'under_review') then
      perform private.fail('invalid_state');
    end if;
    v_note := private.require_text(p_note, 'info_request', 10, 500);
    update public.zone_submissions
    set status = 'needs_info', info_request = v_note, reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_id;
  end if;

  perform private.audit('submission.' || p_action, 'zone_submission', p_id::text,
    jsonb_build_object('from', v_sub.status));
  perform private.notify(v_sub.contributor_id, 'submission_status',
    jsonb_build_object('lane', v_sub.lane_name,
                       'status', case when p_action = 'start_review' then 'under_review' else 'needs_info' end),
    '/contributor');
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_approve_submission(
  p_id uuid, p_name text, p_area text, p_latitude numeric, p_longitude numeric,
  p_capacity_2w integer, p_capacity_4w integer,
  p_allowed_from time, p_allowed_to time, p_restrictions text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub     public.zone_submissions%rowtype;
  v_name    text;
  v_zone_id uuid;
  v_token   text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_approve_submission');
  end if;

  select * into v_sub from public.zone_submissions where id = p_id for update;
  if not found then
    perform private.fail('not_found', 'id');
  end if;
  if v_sub.status not in ('pending', 'under_review', 'needs_info') then
    perform private.fail('invalid_state');
  end if;

  v_name := private.require_text(p_name, 'name', 3, 120);
  perform private.check_location(p_area, p_latitude, p_longitude);
  perform private.check_capacity(p_capacity_2w, p_capacity_4w);
  if (p_allowed_from is null) <> (p_allowed_to is null) then
    perform private.fail('invalid_input', 'allowed_to');
  end if;
  if p_allowed_from is not null and p_allowed_from = p_allowed_to then
    perform private.fail('invalid_input', 'allowed_to');
  end if;
  if private.is_duplicate_location(v_name, p_area, p_latitude, p_longitude, p_id, null, true) then
    perform private.fail('duplicate', 'name');
  end if;

  perform set_config('app.privileged_zone_change', 'on', true);
  insert into public.parking_zones (
    name, area, latitude, longitude, capacity_2w, capacity_4w, allowed_from, allowed_to,
    restrictions, road_notes, photo_url, verification_status, verified_by, verified_at,
    is_active, submission_id, is_demo)
  values (
    v_name, p_area, round(p_latitude, 6), round(p_longitude, 6), p_capacity_2w, p_capacity_4w,
    p_allowed_from, p_allowed_to,
    private.optional_text(p_restrictions, 'restrictions', 500), v_sub.road_notes,
    v_sub.photo_paths[1], 'approved', auth.uid(), now(), true, v_sub.id, v_sub.is_demo)
  returning id into v_zone_id;

  update public.zone_submissions
  set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), approved_zone_id = v_zone_id
  where id = p_id;

  v_token := private.new_qr_token();
  insert into public.zone_qr_codes (zone_id, token_hash, created_by)
  values (v_zone_id, private.hash_qr_token(v_token), auth.uid());

  perform private.audit('submission.approved', 'zone_submission', p_id::text,
    jsonb_build_object('zone_id', v_zone_id, 'allowed_from', p_allowed_from, 'allowed_to', p_allowed_to,
                       'capacity_2w', p_capacity_2w, 'capacity_4w', p_capacity_4w));
  perform private.audit('qr.generated', 'parking_zone', v_zone_id::text, '{}'::jsonb);
  perform private.notify(v_sub.contributor_id, 'submission_status',
    jsonb_build_object('lane', v_name, 'status', 'approved'), '/lane/' || v_zone_id::text);

  -- The raw QR token is returned exactly once and never stored.
  return jsonb_build_object('zone_id', v_zone_id, 'qr_token', v_token);
end;
$$;

create or replace function public.admin_reject_submission(p_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub    public.zone_submissions%rowtype;
  v_reason text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_reject_submission');
  end if;
  v_reason := private.require_text(p_reason, 'rejection_reason', 10, 500);

  select * into v_sub from public.zone_submissions where id = p_id for update;
  if not found then
    perform private.fail('not_found', 'id');
  end if;
  if v_sub.status not in ('pending', 'under_review', 'needs_info') then
    perform private.fail('invalid_state');
  end if;

  update public.zone_submissions
  set status = 'rejected', rejection_reason = v_reason, reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_id;

  perform private.audit('submission.rejected', 'zone_submission', p_id::text, jsonb_build_object('from', v_sub.status));
  perform private.notify(v_sub.contributor_id, 'submission_status',
    jsonb_build_object('lane', v_sub.lane_name, 'status', 'rejected'), '/contributor');
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: edit / deactivate a parking zone (legal hours, capacity, restrictions)
-- ---------------------------------------------------------------------
create or replace function public.admin_update_zone(
  p_zone_id uuid, p_name text, p_area text, p_latitude numeric, p_longitude numeric,
  p_capacity_2w integer, p_capacity_4w integer, p_allowed_from time, p_allowed_to time,
  p_restrictions text, p_road_notes text, p_is_active boolean, p_verification_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old    public.parking_zones%rowtype;
  v_name   text;
  v_status public.verification_status;
  v_active boolean;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_update_zone');
  end if;

  select * into v_old from public.parking_zones where id = p_zone_id for update;
  if not found then
    perform private.fail('not_found', 'id');
  end if;

  v_name := private.require_text(p_name, 'name', 3, 120);
  perform private.check_location(p_area, p_latitude, p_longitude);
  perform private.check_capacity(p_capacity_2w, p_capacity_4w);
  if (p_allowed_from is null) <> (p_allowed_to is null)
     or (p_allowed_from is not null and p_allowed_from = p_allowed_to) then
    perform private.fail('invalid_input', 'allowed_to');
  end if;
  if p_verification_status is null or p_verification_status not in ('pending', 'under_review', 'approved', 'rejected') then
    perform private.fail('invalid_input', 'verification_status');
  end if;
  v_status := p_verification_status::public.verification_status;
  v_active := coalesce(p_is_active, false) and v_status = 'approved';
  if private.is_duplicate_location(v_name, p_area, p_latitude, p_longitude, null, p_zone_id, true) then
    perform private.fail('duplicate', 'name');
  end if;

  perform set_config('app.privileged_zone_change', 'on', true);
  update public.parking_zones set
    name = v_name,
    area = p_area,
    latitude = round(p_latitude, 6),
    longitude = round(p_longitude, 6),
    capacity_2w = p_capacity_2w,
    capacity_4w = p_capacity_4w,
    allowed_from = p_allowed_from,
    allowed_to = p_allowed_to,
    restrictions = private.optional_text(p_restrictions, 'restrictions', 500),
    road_notes = private.optional_text(p_road_notes, 'road_notes', 500),
    verification_status = v_status,
    verified_by = case when v_status = 'approved' and v_old.verification_status <> 'approved' then auth.uid() else verified_by end,
    verified_at = case when v_status = 'approved' then coalesce(case when v_old.verification_status = 'approved' then verified_at end, now()) else null end,
    is_active = v_active
  where id = p_zone_id;

  perform private.audit('zone.updated', 'parking_zone', p_zone_id::text, jsonb_build_object(
    'before', jsonb_build_object('name', v_old.name, 'capacity_2w', v_old.capacity_2w, 'capacity_4w', v_old.capacity_4w,
                                 'allowed_from', v_old.allowed_from, 'allowed_to', v_old.allowed_to,
                                 'is_active', v_old.is_active, 'verification_status', v_old.verification_status),
    'after', jsonb_build_object('name', v_name, 'capacity_2w', p_capacity_2w, 'capacity_4w', p_capacity_4w,
                                'allowed_from', p_allowed_from, 'allowed_to', p_allowed_to,
                                'is_active', v_active, 'verification_status', v_status)));
  if v_old.is_active and not v_active then
    perform private.audit('zone.deactivated', 'parking_zone', p_zone_id::text, '{}'::jsonb);
  end if;
  return jsonb_build_object('ok', true, 'is_active', v_active);
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: user management
-- ---------------------------------------------------------------------
create or replace function public.admin_list_users(p_search text default null, p_role text default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := private.clean_text(p_search);
  v_result jsonb;
begin
  perform private.require_user();
  if not private.is_admin() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  if p_role is not null and p_role not in ('driver', 'contributor', 'partner', 'admin') then
    perform private.fail('invalid_input', 'role');
  end if;
  if v_search is not null and char_length(v_search) > 80 then
    perform private.fail('invalid_input', 'search');
  end if;
  -- escape LIKE wildcards so user input is matched literally
  v_search := replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_');

  select coalesce(jsonb_agg(row_to_json(u) order by u.created_at desc), '[]'::jsonb) into v_result
  from (
    select p.id, p.full_name, p.phone, p.role, p.is_disabled, p.disabled_reason, p.created_at,
           au.email::text as email, au.email_confirmed_at is not null as email_verified, au.last_sign_in_at
    from public.profiles p
    left join auth.users au on au.id = p.id
    where (p_role is null or p.role::text = p_role)
      and (v_search is null or p.full_name ilike '%' || v_search || '%' or au.email::text ilike '%' || v_search || '%')
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  ) u;
  return jsonb_build_object('users', v_result);
end;
$$;

create or replace function public.admin_set_user_role(p_user_id uuid, p_role text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old    public.app_role;
  v_new    public.app_role;
  v_reason text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_set_user_role');
  end if;
  if p_user_id = auth.uid() then
    perform private.fail('cannot_change_self', 'user_id');
  end if;
  if p_role is null or p_role not in ('driver', 'contributor', 'partner', 'admin') then
    perform private.fail('invalid_input', 'role');
  end if;
  v_new := p_role::public.app_role;
  v_reason := private.require_text(p_reason, 'reason', 5, 300);

  select role into v_old from public.profiles where id = p_user_id for update;
  if not found then
    perform private.fail('not_found', 'user_id');
  end if;
  if v_old = v_new then
    return jsonb_build_object('ok', true, 'unchanged', true);
  end if;

  perform set_config('app.privileged_profile_change', 'on', true);
  update public.profiles set role = v_new where id = p_user_id;

  -- losing partner privileges removes lane assignments
  if v_old = 'partner' and v_new <> 'admin' then
    perform set_config('app.privileged_zone_change', 'on', true);
    update public.parking_zones set partner_id = null where partner_id = p_user_id;
    update public.partner_claims
      set status = 'revoked', decision_reason = 'Partner role removed by an administrator.', decided_by = auth.uid(), decided_at = now()
      where partner_id = p_user_id and status = 'approved';
  end if;

  perform private.audit('user.role_changed', 'profile', p_user_id::text,
    jsonb_build_object('from', v_old, 'to', v_new, 'reason', v_reason));
  perform private.notify(p_user_id, 'role_changed', jsonb_build_object('role', v_new), '/profile');
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_set_user_disabled(p_user_id uuid, p_disabled boolean, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_set_user_disabled');
  end if;
  if p_user_id = auth.uid() then
    perform private.fail('cannot_change_self', 'user_id');
  end if;
  if p_disabled is null then
    perform private.fail('invalid_input', 'disabled');
  end if;
  v_reason := private.require_text(p_reason, 'reason', 5, 300);

  perform set_config('app.privileged_profile_change', 'on', true);
  update public.profiles
  set is_disabled = p_disabled, disabled_reason = case when p_disabled then v_reason else null end
  where id = p_user_id;
  if not found then
    perform private.fail('not_found', 'user_id');
  end if;

  -- close any open session of a disabled account
  if p_disabled then
    update public.parking_sessions set checked_out_at = now() where driver_id = p_user_id and checked_out_at is null;
  end if;

  perform private.audit(case when p_disabled then 'user.disabled' else 'user.enabled' end,
    'profile', p_user_id::text, jsonb_build_object('reason', v_reason));
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Lane partner claims
-- ---------------------------------------------------------------------
create or replace function public.submit_partner_claim(
  p_zone_id uuid, p_shop_name text, p_contact_phone text, p_relationship text, p_message text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_zone public.parking_zones%rowtype;
  v_id   uuid;
begin
  perform private.require_user();

  select * into v_zone from public.parking_zones where id = p_zone_id and verification_status = 'approved' and is_active;
  if not found then
    perform private.fail('not_found', 'zone_id');
  end if;
  if v_zone.partner_id is not null then
    perform private.fail('zone_already_assigned', 'zone_id');
  end if;
  if p_contact_phone is null or p_contact_phone !~ '^[6-9][0-9]{9}$' then
    perform private.fail('invalid_input', 'contact_phone');
  end if;
  if p_relationship is null or p_relationship not in ('owner', 'manager', 'employee', 'association') then
    perform private.fail('invalid_input', 'relationship');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('claim:' || v_uid::text, 0));
  if (select count(*) from public.partner_claims c where c.partner_id = v_uid and c.status = 'pending') >= 3 then
    perform private.fail('rate_limited', 'pending_claims');
  end if;

  begin
    insert into public.partner_claims (partner_id, zone_id, shop_name, contact_phone, relationship, message)
    values (v_uid, p_zone_id, private.require_text(p_shop_name, 'shop_name', 2, 120), p_contact_phone,
            p_relationship, private.optional_text(p_message, 'message', 500))
    returning id into v_id;
  exception when unique_violation then
    perform private.fail('duplicate', 'zone_id');
  end;

  perform private.audit('claim.submitted', 'partner_claim', v_id::text, jsonb_build_object('zone_id', p_zone_id));
  return jsonb_build_object('id', v_id, 'status', 'pending');
end;
$$;

create or replace function public.admin_decide_claim(p_claim_id uuid, p_approve boolean, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim  public.partner_claims%rowtype;
  v_zone   public.parking_zones%rowtype;
  v_role   public.app_role;
  v_reason text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_decide_claim');
  end if;
  if p_approve is null then
    perform private.fail('invalid_input', 'approve');
  end if;

  select * into v_claim from public.partner_claims where id = p_claim_id for update;
  if not found then
    perform private.fail('not_found', 'id');
  end if;
  if v_claim.status <> 'pending' then
    perform private.fail('invalid_state');
  end if;

  if not p_approve then
    v_reason := private.require_text(p_reason, 'decision_reason', 5, 500);
    update public.partner_claims
    set status = 'rejected', decision_reason = v_reason, decided_by = auth.uid(), decided_at = now()
    where id = p_claim_id;
    perform private.audit('claim.rejected', 'partner_claim', p_claim_id::text, jsonb_build_object('zone_id', v_claim.zone_id));
    perform private.notify(v_claim.partner_id, 'claim_decision', jsonb_build_object('status', 'rejected'), '/partner');
    return jsonb_build_object('ok', true);
  end if;

  select * into v_zone from public.parking_zones where id = v_claim.zone_id for update;
  if not found or v_zone.verification_status <> 'approved' then
    perform private.fail('not_found', 'zone_id');
  end if;
  if v_zone.partner_id is not null and v_zone.partner_id <> v_claim.partner_id then
    perform private.fail('zone_already_assigned', 'zone_id');
  end if;

  select role into v_role from public.profiles where id = v_claim.partner_id and not is_disabled;
  if v_role is null then
    perform private.fail('account_disabled', 'partner_id');
  end if;

  perform set_config('app.privileged_zone_change', 'on', true);
  update public.parking_zones set partner_id = v_claim.partner_id where id = v_claim.zone_id;

  update public.partner_claims
  set status = 'approved', decision_reason = private.optional_text(p_reason, 'decision_reason', 500),
      decided_by = auth.uid(), decided_at = now()
  where id = p_claim_id;

  update public.partner_claims
  set status = 'rejected', decision_reason = 'Another partner was approved for this lane.', decided_by = auth.uid(), decided_at = now()
  where zone_id = v_claim.zone_id and status = 'pending' and id <> p_claim_id;

  if v_role in ('driver', 'contributor') then
    perform set_config('app.privileged_profile_change', 'on', true);
    update public.profiles set role = 'partner' where id = v_claim.partner_id;
    perform private.audit('user.role_changed', 'profile', v_claim.partner_id::text,
      jsonb_build_object('from', v_role, 'to', 'partner', 'reason', 'partner claim approved'));
  end if;

  perform private.audit('claim.approved', 'partner_claim', p_claim_id::text, jsonb_build_object('zone_id', v_claim.zone_id));
  perform private.audit('partner.assigned', 'parking_zone', v_claim.zone_id::text, jsonb_build_object('partner_id', v_claim.partner_id));
  perform private.notify(v_claim.partner_id, 'claim_decision', jsonb_build_object('status', 'approved', 'lane', v_zone.name), '/partner');
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_revoke_partner(p_zone_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_partner uuid;
  v_reason  text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_revoke_partner');
  end if;
  v_reason := private.require_text(p_reason, 'reason', 5, 300);

  select partner_id into v_partner from public.parking_zones where id = p_zone_id for update;
  if v_partner is null then
    perform private.fail('not_found', 'zone_id');
  end if;

  perform set_config('app.privileged_zone_change', 'on', true);
  update public.parking_zones set partner_id = null where id = p_zone_id;
  update public.partner_claims
  set status = 'revoked', decision_reason = v_reason, decided_by = auth.uid(), decided_at = now()
  where zone_id = p_zone_id and partner_id = v_partner and status = 'approved';

  perform private.audit('partner.revoked', 'parking_zone', p_zone_id::text,
    jsonb_build_object('partner_id', v_partner, 'reason', v_reason));
  perform private.notify(v_partner, 'claim_decision', jsonb_build_object('status', 'revoked'), '/partner');
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Complaints
-- ---------------------------------------------------------------------
create or replace function public.submit_complaint(p_zone_id uuid, p_category text, p_description text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_partner uuid;
  v_id      uuid;
  v_desc    text;
begin
  perform private.require_user();
  if p_category is null or p_category not in
     ('wrong_info', 'illegal_parking', 'blocked_lane', 'safety', 'partner_conduct', 'app_issue', 'other') then
    perform private.fail('invalid_input', 'category');
  end if;
  v_desc := private.require_text(p_description, 'description', 10, 1000);

  if p_zone_id is not null then
    select partner_id into v_partner from public.parking_zones
    where id = p_zone_id and verification_status = 'approved' and is_active;
    if not found then
      perform private.fail('not_found', 'zone_id');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('complaint:' || v_uid::text, 0));
  if (select count(*) from public.complaints c
      where c.reporter_id = v_uid and c.created_at > now() - interval '24 hours') >= 10 then
    perform private.fail('rate_limited', 'daily_complaints');
  end if;

  insert into public.complaints (reporter_id, zone_id, category, description)
  values (v_uid, p_zone_id, p_category::public.complaint_category, v_desc)
  returning id into v_id;

  if v_partner is not null and p_category <> 'partner_conduct' then
    perform private.notify(v_partner, 'zone_complaint', jsonb_build_object('category', p_category), '/partner');
  end if;
  return jsonb_build_object('id', v_id, 'status', 'open');
end;
$$;

create or replace function public.admin_update_complaint(p_id uuid, p_status text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c    public.complaints%rowtype;
  v_new  public.complaint_status;
  v_note text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_update_complaint');
  end if;
  if p_status is null or p_status not in ('in_review', 'resolved', 'dismissed') then
    perform private.fail('invalid_input', 'status');
  end if;
  v_new := p_status::public.complaint_status;

  select * into v_c from public.complaints where id = p_id for update;
  if not found then
    perform private.fail('not_found', 'id');
  end if;
  if v_c.status in ('resolved', 'dismissed') or (v_c.status = 'in_review' and v_new = 'in_review') then
    perform private.fail('invalid_state');
  end if;

  if v_new in ('resolved', 'dismissed') then
    v_note := private.require_text(p_note, 'resolution_note', 5, 500);
    update public.complaints
    set status = v_new, resolution_note = v_note, resolved_by = auth.uid(), resolved_at = now()
    where id = p_id;
  else
    update public.complaints set status = v_new where id = p_id;
  end if;

  perform private.audit('complaint.' || p_status, 'complaint', p_id::text, jsonb_build_object('from', v_c.status));
  perform private.notify(v_c.reporter_id, 'complaint_update', jsonb_build_object('status', p_status), '/complaints');
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- QR codes (admin). Tokens are returned once, only hashes are stored.
-- ---------------------------------------------------------------------
create or replace function public.admin_generate_qr(p_zone_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_zone_id uuid;
  v_token   text;
  v_out     jsonb := '[]'::jsonb;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_generate_qr');
  end if;
  if p_zone_ids is null or cardinality(p_zone_ids) < 1 or cardinality(p_zone_ids) > 100 then
    perform private.fail('invalid_input', 'zone_ids');
  end if;

  foreach v_zone_id in array (select array_agg(distinct x) from unnest(p_zone_ids) as x) loop
    if not exists (select 1 from public.parking_zones z where z.id = v_zone_id and z.verification_status = 'approved') then
      perform private.fail('not_found', 'zone_ids');
    end if;
    update public.zone_qr_codes
    set is_active = false, revoked_at = now(), revoked_by = auth.uid()
    where zone_id = v_zone_id and is_active;

    v_token := private.new_qr_token();
    insert into public.zone_qr_codes (zone_id, token_hash, created_by)
    values (v_zone_id, private.hash_qr_token(v_token), auth.uid());

    perform private.audit('qr.regenerated', 'parking_zone', v_zone_id::text, '{}'::jsonb);
    v_out := v_out || jsonb_build_array(jsonb_build_object('zone_id', v_zone_id, 'token', v_token));
  end loop;
  return jsonb_build_object('codes', v_out);
end;
$$;

create or replace function public.admin_revoke_qr(p_zone_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
begin
  perform private.require_user();
  if not private.is_admin() then
    return private.deny('admin_revoke_qr');
  end if;
  v_reason := private.require_text(p_reason, 'reason', 5, 300);
  update public.zone_qr_codes
  set is_active = false, revoked_at = now(), revoked_by = auth.uid()
  where zone_id = p_zone_id and is_active;
  if not found then
    perform private.fail('not_found', 'zone_id');
  end if;
  perform private.audit('qr.revoked', 'parking_zone', p_zone_id::text, jsonb_build_object('reason', v_reason));
  return jsonb_build_object('ok', true);
end;
$$;

-- Admin: QR status per zone without exposing hashes.
create or replace function public.admin_qr_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not private.is_admin() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  return jsonb_build_object('zones', coalesce((
    select jsonb_agg(jsonb_build_object(
      'zone_id', z.id, 'name', z.name, 'area', z.area, 'is_active', z.is_active,
      'qr_active', q.id is not null, 'qr_created_at', q.created_at) order by z.area, z.name)
    from public.parking_zones z
    left join public.zone_qr_codes q on q.zone_id = z.id and q.is_active
    where z.verification_status = 'approved'), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- Anonymous demand signal (search / view). Coordinates are coarsened.
-- ---------------------------------------------------------------------
create or replace function public.log_search_event(
  p_area text default null, p_query text default null, p_vehicle text default null,
  p_lat numeric default null, p_lng numeric default null, p_zone_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lat numeric;
  v_lng numeric;
begin
  if p_area is not null and p_area not in ('Sitabuldi', 'Dharampeth', 'Sadar') then
    perform private.fail('invalid_input', 'area');
  end if;
  if p_vehicle is not null and p_vehicle not in ('2w', '4w') then
    perform private.fail('invalid_input', 'vehicle_type');
  end if;
  if p_lat is not null and p_lng is not null and p_lat between 20.9 and 21.3 and p_lng between 78.9 and 79.3 then
    v_lat := round(p_lat, 3);
    v_lng := round(p_lng, 3);
  end if;
  if p_zone_id is not null and not exists (
    select 1 from public.parking_zones z where z.id = p_zone_id and z.verification_status = 'approved' and z.is_active) then
    p_zone_id := null;
  end if;

  -- global safety valve against flooding from anonymous clients
  if (select count(*) from public.search_events s where s.created_at > now() - interval '1 minute') > 600 then
    return jsonb_build_object('ok', false);
  end if;

  insert into public.search_events (area, query, vehicle_type, grid_lat, grid_lng, zone_id)
  values (p_area, left(private.clean_text(p_query), 80), p_vehicle::public.vehicle_type, v_lat, v_lng, p_zone_id);
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Admin analytics
-- ---------------------------------------------------------------------
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform private.require_user();
  if not private.is_admin() then
    return jsonb_build_object('error', 'forbidden');
  end if;

  with days as (
    select generate_series((now() at time zone 'Asia/Kolkata')::date - 13, (now() at time zone 'Asia/Kolkata')::date, interval '1 day')::date as d
  ),
  latest as (
    select distinct on (r.zone_id) r.zone_id, r.status
    from public.parking_reports r
    where r.expires_at > now()
    order by r.zone_id, r.created_at desc
  ),
  pairs as (
    select d.status = p.status as agreed, (d.created_at at time zone 'Asia/Kolkata')::date as day
    from public.parking_reports d
    join lateral (
      select p2.status from public.parking_reports p2
      where p2.zone_id = d.zone_id and p2.source = 'partner'
        and p2.created_at between d.created_at - interval '15 minutes' and d.created_at + interval '15 minutes'
      order by abs(extract(epoch from (p2.created_at - d.created_at)))
      limit 1
    ) p on true
    where d.source <> 'partner' and d.created_at > now() - interval '14 days'
  )
  select jsonb_build_object(
    'verified_lanes', (select count(*) from public.parking_zones where verification_status = 'approved' and is_active),
    'capacity_2w', (select coalesce(sum(capacity_2w), 0) from public.parking_zones where verification_status = 'approved' and is_active),
    'capacity_4w', (select coalesce(sum(capacity_4w), 0) from public.parking_zones where verification_status = 'approved' and is_active),
    'live_reports', (select count(*) from public.parking_reports where expires_at > now()),
    'pending_submissions', (select count(*) from public.zone_submissions where status in ('pending', 'under_review', 'needs_info')),
    'open_complaints', (select count(*) from public.complaints where status in ('open', 'in_review')),
    'active_contributors', (select count(distinct contributor_id) from public.zone_submissions where created_at > now() - interval '30 days'),
    'active_partners', (select count(distinct partner_id) from public.parking_zones where partner_id is not null),
    'includes_demo_data', (select exists (select 1 from public.parking_zones where is_demo)),
    'demand_trend', (
      select jsonb_agg(jsonb_build_object(
        'day', to_char(days.d, 'YYYY-MM-DD'),
        'searches', (select count(*) from public.search_events s where (s.created_at at time zone 'Asia/Kolkata')::date = days.d),
        'checkins', (select count(*) from public.parking_sessions ps where (ps.checked_in_at at time zone 'Asia/Kolkata')::date = days.d),
        'reports', (select count(*) from public.parking_reports pr where (pr.created_at at time zone 'Asia/Kolkata')::date = days.d)
      ) order by days.d) from days),
    'availability_distribution', (
      select jsonb_agg(jsonb_build_object('status', st, 'count', cnt))
      from (
        select coalesce(l.status::text, 'unknown') as st, count(*) as cnt
        from public.parking_zones z
        left join latest l on l.zone_id = z.id
        where z.verification_status = 'approved' and z.is_active
        group by 1
      ) x),
    'submission_decisions', (
      select jsonb_agg(jsonb_build_object('status', status, 'count', cnt))
      from (select status::text, count(*) as cnt from public.zone_submissions group by status) x),
    'partner_activity', (
      select jsonb_agg(jsonb_build_object(
        'day', to_char(days.d, 'YYYY-MM-DD'),
        'confirmations', (select count(*) from public.parking_reports pr
                          where pr.source = 'partner' and (pr.created_at at time zone 'Asia/Kolkata')::date = days.d)
      ) order by days.d) from days),
    'capacity_by_area', (
      select jsonb_agg(jsonb_build_object('area', area, 'capacity_2w', c2, 'capacity_4w', c4) order by area)
      from (select area, sum(capacity_2w) as c2, sum(capacity_4w) as c4
            from public.parking_zones where verification_status = 'approved' and is_active group by area) x),
    'report_accuracy', (
      select jsonb_build_object(
        'agreed', count(*) filter (where agreed),
        'disagreed', count(*) filter (where not agreed))
      from pairs)
  ) into v;
  return v;
end;
$$;

create or replace function public.admin_heatmap_points(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  perform private.require_user();
  if not private.is_admin() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  return jsonb_build_object('points', coalesce((
    select jsonb_agg(jsonb_build_array(lat, lng, weight))
    from (
      select grid_lat::float8 as lat, grid_lng::float8 as lng, count(*)::float8 as weight
      from public.search_events
      where grid_lat is not null and created_at > now() - make_interval(days => v_days)
      group by grid_lat, grid_lng
      union all
      select z.latitude::float8, z.longitude::float8,
             (select count(*) from public.parking_sessions s where s.zone_id = z.id and s.checked_in_at > now() - make_interval(days => v_days))
             + (select count(*) from public.search_events e where e.zone_id = z.id and e.created_at > now() - make_interval(days => v_days))
      from public.parking_zones z
      where z.verification_status = 'approved'
    ) pts
    where weight > 0), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- Account / privacy
-- ---------------------------------------------------------------------
create or replace function public.record_sign_in()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not exists (
    select 1 from public.audit_logs a
    where a.actor_id = auth.uid() and a.action = 'auth.sign_in' and a.created_at > now() - interval '10 minutes'
  ) then
    perform private.audit('auth.sign_in', 'profile', auth.uid()::text, '{}'::jsonb);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Photo objects of the caller that are NOT published as an approved zone photo
-- (the client removes these from Storage before deleting the account).
create or replace function public.my_deletable_photo_paths()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.name), '{}')
  from storage.objects o
  where o.bucket_id = 'submission-photos'
    and auth.uid() is not null
    and o.name like auth.uid()::text || '/%'
    and not private.is_public_zone_photo(o.name);
$$;

create or replace function public.delete_my_account()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_role public.app_role;
begin
  if v_uid is null then
    perform private.fail('not_authenticated');
  end if;
  select role into v_role from public.profiles where id = v_uid;
  if v_role = 'admin' and (select count(*) from public.profiles where role = 'admin' and not is_disabled) <= 1 then
    perform private.fail('last_admin');
  end if;

  perform private.audit('account.deleted', 'profile', v_uid::text, jsonb_build_object('role', v_role));
  perform set_config('app.privileged_zone_change', 'on', true);
  update public.parking_zones set partner_id = null where partner_id = v_uid;
  delete from auth.users where id = v_uid;  -- cascades to profile and private rows
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Partner: lanes assigned to the caller (only their own assignments)
-- ---------------------------------------------------------------------
create or replace function public.get_my_partner_zones()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  v_role := private.require_user();
  return jsonb_build_object('zones', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', z.id, 'name', z.name, 'area', z.area, 'latitude', z.latitude, 'longitude', z.longitude,
      'capacity_2w', z.capacity_2w, 'capacity_4w', z.capacity_4w,
      'allowed_from', z.allowed_from, 'allowed_to', z.allowed_to, 'restrictions', z.restrictions,
      'is_active', z.is_active, 'closed_until', z.closed_until, 'closure_reason', z.closure_reason,
      'last_report_at', z.last_report_at, 'is_demo', z.is_demo) order by z.name)
    from public.parking_zones z
    where z.partner_id = auth.uid() and v_role in ('partner', 'admin')), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: every zone with internal fields (partner, verifier, QR state)
-- ---------------------------------------------------------------------
create or replace function public.admin_list_zones()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not private.is_admin() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  return jsonb_build_object('zones', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', z.id, 'name', z.name, 'area', z.area, 'latitude', z.latitude, 'longitude', z.longitude,
      'capacity_2w', z.capacity_2w, 'capacity_4w', z.capacity_4w,
      'allowed_from', z.allowed_from, 'allowed_to', z.allowed_to,
      'restrictions', z.restrictions, 'road_notes', z.road_notes, 'photo_url', z.photo_url,
      'verification_status', z.verification_status, 'verified_at', z.verified_at,
      'verified_by_name', vb.full_name, 'partner_id', z.partner_id, 'partner_name', pp.full_name,
      'is_active', z.is_active, 'closed_until', z.closed_until, 'is_demo', z.is_demo,
      'qr_active', exists (select 1 from public.zone_qr_codes q where q.zone_id = z.id and q.is_active),
      'updated_at', z.updated_at) order by z.area, z.name)
    from public.parking_zones z
    left join public.profiles vb on vb.id = z.verified_by
    left join public.profiles pp on pp.id = z.partner_id), '[]'::jsonb));
end;
$$;

-- =====================================================================
-- EXECUTE privileges (least privilege)
-- =====================================================================
revoke all on all functions in schema private from public;
revoke all on all functions in schema public from public;
do $$ begin
  execute 'revoke all on all functions in schema public from anon, authenticated';
  execute 'revoke all on all functions in schema private from anon, authenticated';
exception when undefined_object then null; end $$;

-- Helpers referenced by RLS / storage policies must be executable by API roles.
grant usage on schema private to anon, authenticated;
grant execute on function private.caller_role() to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_active_user() to anon, authenticated;
grant execute on function private.is_zone_partner(uuid) to anon, authenticated;
grant execute on function private.is_public_zone_photo(text) to anon, authenticated;

-- Public (guest) RPCs
grant execute on function public.get_zone_status(uuid[]) to anon, authenticated;
grant execute on function public.resolve_qr(text) to anon, authenticated;
grant execute on function public.log_search_event(text, text, text, numeric, numeric, uuid) to anon, authenticated;

-- Signed-in RPCs (each re-checks the role internally)
grant execute on function public.report_availability(uuid, text, text) to authenticated;
grant execute on function public.partner_set_closure(uuid, timestamptz, text) to authenticated;
grant execute on function public.check_in(uuid, text, text) to authenticated;
grant execute on function public.check_out() to authenticated;
grant execute on function public.submit_zone(text, text, numeric, numeric, integer, integer, text, text, text, text[]) to authenticated;
grant execute on function public.update_submission(uuid, text, text, numeric, numeric, integer, integer, text, text, text, text[], text) to authenticated;
grant execute on function public.withdraw_submission(uuid) to authenticated;
grant execute on function public.submit_partner_claim(uuid, text, text, text, text) to authenticated;
grant execute on function public.submit_complaint(uuid, text, text) to authenticated;
grant execute on function public.record_sign_in() to authenticated;
grant execute on function public.my_deletable_photo_paths() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.get_my_partner_zones() to authenticated;
grant execute on function public.admin_list_zones() to authenticated;

-- Admin RPCs (role verified inside the function; non-admins are denied and audited)
grant execute on function public.admin_review_submission(uuid, text, text) to authenticated;
grant execute on function public.admin_approve_submission(uuid, text, text, numeric, numeric, integer, integer, time, time, text) to authenticated;
grant execute on function public.admin_reject_submission(uuid, text) to authenticated;
grant execute on function public.admin_update_zone(uuid, text, text, numeric, numeric, integer, integer, time, time, text, text, boolean, text) to authenticated;
grant execute on function public.admin_list_users(text, text, integer, integer) to authenticated;
grant execute on function public.admin_set_user_role(uuid, text, text) to authenticated;
grant execute on function public.admin_set_user_disabled(uuid, boolean, text) to authenticated;
grant execute on function public.admin_decide_claim(uuid, boolean, text) to authenticated;
grant execute on function public.admin_revoke_partner(uuid, text) to authenticated;
grant execute on function public.admin_update_complaint(uuid, text, text) to authenticated;
grant execute on function public.admin_generate_qr(uuid[]) to authenticated;
grant execute on function public.admin_revoke_qr(uuid, text) to authenticated;
grant execute on function public.admin_qr_overview() to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;
grant execute on function public.admin_heatmap_points(integer) to authenticated;
