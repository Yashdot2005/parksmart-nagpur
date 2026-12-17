-- =====================================================================
-- ParkSmart Nagpur - schema.sql
-- Run order: schema.sql -> functions.sql -> rls.sql -> storage.sql -> seed.sql
-- Target: Supabase (PostgreSQL 15+). Idempotent where practical.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Private schema: helper functions and internal objects that must NOT be exposed
-- through the PostgREST API (only the "public" schema is exposed).
create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum ('driver', 'contributor', 'partner', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.verification_status as enum ('pending', 'under_review', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.submission_status as enum ('pending', 'under_review', 'needs_info', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.availability_status as enum ('available', 'limited', 'full', 'unknown');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_source as enum ('driver', 'partner', 'contributor', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.complaint_status as enum ('open', 'in_review', 'resolved', 'dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.complaint_category as enum
    ('wrong_info', 'illegal_parking', 'blocked_lane', 'safety', 'partner_conduct', 'app_issue', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.claim_status as enum ('pending', 'approved', 'rejected', 'revoked');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.vehicle_type as enum ('2w', '4w');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Shared trigger: updated_at
-- ---------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  full_name          text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone              text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  role               public.app_role not null default 'driver',
  preferred_vehicle  public.vehicle_type not null default '2w',
  preferred_language text not null default 'en' check (preferred_language in ('en', 'hi', 'mr')),
  is_disabled        boolean not null default false,
  disabled_reason    text check (disabled_reason is null or char_length(disabled_reason) <= 300),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists profiles_role_idx on public.profiles (role);

-- ---------------------------------------------------------------------
-- 2. zone_submissions (contributor suggestions; hidden until approved)
-- ---------------------------------------------------------------------
create table if not exists public.zone_submissions (
  id                   uuid primary key default gen_random_uuid(),
  contributor_id       uuid references public.profiles (id) on delete cascade,
  lane_name            text not null check (char_length(btrim(lane_name)) between 3 and 120),
  area                 text not null check (area in ('Sitabuldi', 'Dharampeth', 'Sadar')),
  latitude             numeric(9, 6) not null check (latitude between 20.9 and 21.3),
  longitude            numeric(9, 6) not null check (longitude between 78.9 and 79.3),
  capacity_2w          integer not null default 0 check (capacity_2w between 0 and 200),
  capacity_4w          integer not null default 0 check (capacity_4w between 0 and 200),
  restrictions         text check (restrictions is null or char_length(restrictions) <= 500),
  road_notes           text check (road_notes is null or char_length(road_notes) <= 500),
  observations         text check (observations is null or char_length(observations) <= 1000),
  photo_paths          text[] not null default '{}'
                       check (cardinality(photo_paths) between 1 and 3),
  status               public.submission_status not null default 'pending',
  rejection_reason     text check (rejection_reason is null or char_length(rejection_reason) between 10 and 500),
  info_request         text check (info_request is null or char_length(info_request) between 10 and 500),
  contributor_response text check (contributor_response is null or char_length(contributor_response) <= 1000),
  reviewed_by          uuid references public.profiles (id) on delete set null,
  reviewed_at          timestamptz,
  approved_zone_id     uuid,
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint submission_capacity_positive check (capacity_2w + capacity_4w > 0),
  constraint submission_rejected_needs_reason check (status <> 'rejected' or rejection_reason is not null),
  constraint submission_needs_info_has_request check (status <> 'needs_info' or info_request is not null)
);
create index if not exists zone_submissions_contributor_idx on public.zone_submissions (contributor_id, created_at desc);
create index if not exists zone_submissions_status_idx on public.zone_submissions (status, created_at);

-- ---------------------------------------------------------------------
-- 3. parking_zones (only approved + active rows are public)
-- ---------------------------------------------------------------------
create table if not exists public.parking_zones (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(btrim(name)) between 3 and 120),
  area                 text not null check (area in ('Sitabuldi', 'Dharampeth', 'Sadar')),
  latitude             numeric(9, 6) not null check (latitude between 20.9 and 21.3),
  longitude            numeric(9, 6) not null check (longitude between 78.9 and 79.3),
  capacity_2w          integer not null default 0 check (capacity_2w between 0 and 200),
  capacity_4w          integer not null default 0 check (capacity_4w between 0 and 200),
  allowed_from         time,
  allowed_to           time,
  restrictions         text check (restrictions is null or char_length(restrictions) <= 500),
  road_notes           text check (road_notes is null or char_length(road_notes) <= 500),
  photo_url            text check (photo_url is null or char_length(photo_url) <= 300),
  verification_status  public.verification_status not null default 'pending',
  verified_by          uuid references public.profiles (id) on delete set null,
  verified_at          timestamptz,
  partner_id           uuid references public.profiles (id) on delete set null,
  -- public, non-identifying flag for the "Verified Lane Partner" badge
  has_partner          boolean generated always as (partner_id is not null) stored,
  is_active            boolean not null default false,
  closed_until        timestamptz,
  closure_reason       text check (closure_reason is null or char_length(closure_reason) <= 200),
  last_report_at       timestamptz,
  submission_id        uuid references public.zone_submissions (id) on delete set null,
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint zone_capacity_positive check (capacity_2w + capacity_4w > 0),
  -- Either both times are null (legal all day) or both are set and differ.
  constraint zone_hours_pair check (
    (allowed_from is null and allowed_to is null)
    or (allowed_from is not null and allowed_to is not null and allowed_from <> allowed_to)
  ),
  -- A zone can only be active (publicly visible) once an admin approved it.
  constraint zone_active_requires_approval check (not is_active or verification_status = 'approved'),
  constraint zone_approved_has_timestamp check (verification_status <> 'approved' or verified_at is not null)
);
create unique index if not exists parking_zones_name_area_uidx on public.parking_zones (lower(btrim(name)), area);
create index if not exists parking_zones_public_idx on public.parking_zones (area) where verification_status = 'approved' and is_active;
create index if not exists parking_zones_partner_idx on public.parking_zones (partner_id);

do $$ begin
  alter table public.zone_submissions
    add constraint zone_submissions_approved_zone_fk
    foreign key (approved_zone_id) references public.parking_zones (id) on delete set null;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 4. parking_reports (availability; expire after 30 minutes)
-- ---------------------------------------------------------------------
create table if not exists public.parking_reports (
  id          uuid primary key default gen_random_uuid(),
  zone_id     uuid not null references public.parking_zones (id) on delete cascade,
  reporter_id uuid references public.profiles (id) on delete set null,
  status      public.availability_status not null,
  source      public.report_source not null default 'driver',
  note        text check (note is null or char_length(note) <= 200),
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '30 minutes'),
  constraint report_expiry_window check (expires_at > created_at and expires_at <= created_at + interval '30 minutes')
);
create index if not exists parking_reports_zone_time_idx on public.parking_reports (zone_id, created_at desc);
create index if not exists parking_reports_reporter_time_idx on public.parking_reports (reporter_id, created_at desc);

-- ---------------------------------------------------------------------
-- 5. parking_sessions (check-in / check-out)
-- ---------------------------------------------------------------------
create table if not exists public.parking_sessions (
  id             uuid primary key default gen_random_uuid(),
  driver_id      uuid not null references public.profiles (id) on delete cascade,
  zone_id        uuid not null references public.parking_zones (id) on delete restrict,
  vehicle_type   public.vehicle_type not null,
  via_qr         boolean not null default false,
  checked_in_at  timestamptz not null default now(),
  checked_out_at timestamptz,
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint session_checkout_after_checkin check (checked_out_at is null or checked_out_at >= checked_in_at)
);
-- Exactly one open session per driver - enforced by the database, safe under concurrency.
create unique index if not exists parking_sessions_one_open_uidx on public.parking_sessions (driver_id) where checked_out_at is null;
create index if not exists parking_sessions_driver_idx on public.parking_sessions (driver_id, checked_in_at desc);
create index if not exists parking_sessions_zone_idx on public.parking_sessions (zone_id, checked_in_at desc);

-- ---------------------------------------------------------------------
-- 6. zone_qr_codes (only SHA-256 hashes of random tokens are stored)
-- ---------------------------------------------------------------------
create table if not exists public.zone_qr_codes (
  id          uuid primary key default gen_random_uuid(),
  zone_id     uuid not null references public.parking_zones (id) on delete cascade,
  token_hash  bytea not null unique check (octet_length(token_hash) = 32),
  is_active   boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz,
  revoked_by  uuid references public.profiles (id) on delete set null,
  constraint qr_revocation_consistent check (is_active = (revoked_at is null))
);
create unique index if not exists zone_qr_one_active_uidx on public.zone_qr_codes (zone_id) where is_active;

-- ---------------------------------------------------------------------
-- 7. favourites
-- ---------------------------------------------------------------------
create table if not exists public.favourites (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  zone_id    uuid not null references public.parking_zones (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint favourites_unique unique (user_id, zone_id)
);

-- ---------------------------------------------------------------------
-- 8. complaints
-- ---------------------------------------------------------------------
create table if not exists public.complaints (
  id              uuid primary key default gen_random_uuid(),
  reporter_id     uuid references public.profiles (id) on delete set null,
  zone_id         uuid references public.parking_zones (id) on delete set null,
  category        public.complaint_category not null,
  description     text not null check (char_length(btrim(description)) between 10 and 1000),
  status          public.complaint_status not null default 'open',
  resolution_note text check (resolution_note is null or char_length(resolution_note) between 5 and 500),
  resolved_by     uuid references public.profiles (id) on delete set null,
  resolved_at     timestamptz,
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint complaint_resolution_consistent check (
    status not in ('resolved', 'dismissed') or (resolution_note is not null and resolved_at is not null)
  )
);
create index if not exists complaints_status_idx on public.complaints (status, created_at desc);
create index if not exists complaints_zone_idx on public.complaints (zone_id);
create index if not exists complaints_reporter_idx on public.complaints (reporter_id, created_at desc);

-- ---------------------------------------------------------------------
-- 9. partner_claims
-- ---------------------------------------------------------------------
create table if not exists public.partner_claims (
  id              uuid primary key default gen_random_uuid(),
  partner_id      uuid not null references public.profiles (id) on delete cascade,
  zone_id         uuid not null references public.parking_zones (id) on delete cascade,
  shop_name       text not null check (char_length(btrim(shop_name)) between 2 and 120),
  contact_phone   text not null check (contact_phone ~ '^[6-9][0-9]{9}$'),
  relationship    text not null check (relationship in ('owner', 'manager', 'employee', 'association')),
  message         text check (message is null or char_length(message) <= 500),
  status          public.claim_status not null default 'pending',
  decision_reason text check (decision_reason is null or char_length(decision_reason) between 5 and 500),
  decided_by      uuid references public.profiles (id) on delete set null,
  decided_at      timestamptz,
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint claim_rejection_reason check (status not in ('rejected', 'revoked') or decision_reason is not null)
);
create unique index if not exists partner_claims_one_pending_uidx on public.partner_claims (partner_id, zone_id) where status = 'pending';
create index if not exists partner_claims_status_idx on public.partner_claims (status, created_at);

-- ---------------------------------------------------------------------
-- 10. search_events (anonymous demand signals, coarse location only)
-- ---------------------------------------------------------------------
create table if not exists public.search_events (
  id           uuid primary key default gen_random_uuid(),
  area         text check (area is null or area in ('Sitabuldi', 'Dharampeth', 'Sadar')),
  query        text check (query is null or char_length(query) <= 80),
  vehicle_type public.vehicle_type,
  -- rounded to 3 decimals (~110 m grid); never the precise device location
  grid_lat     numeric(6, 3) check (grid_lat is null or grid_lat between 20.9 and 21.3),
  grid_lng     numeric(6, 3) check (grid_lng is null or grid_lng between 78.9 and 79.3),
  zone_id      uuid references public.parking_zones (id) on delete set null,
  is_demo      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists search_events_time_idx on public.search_events (created_at desc);

-- ---------------------------------------------------------------------
-- 11. audit_logs (append-only; written only by trusted functions)
-- ---------------------------------------------------------------------
create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  actor_role  text,
  action      text not null check (char_length(action) between 3 and 80),
  entity_type text not null check (char_length(entity_type) between 2 and 40),
  entity_id   text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_logs_time_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_action_idx on public.audit_logs (action, created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- ---------------------------------------------------------------------
-- 12. notifications (supporting table for driver / contributor / partner alerts)
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in (
               'submission_status', 'claim_decision', 'complaint_update', 'role_changed',
               'zone_complaint', 'zone_closed', 'welcome')),
  params     jsonb not null default '{}'::jsonb,
  link       text check (link is null or link ~ '^/[A-Za-z0-9/_\-?=&.]*$'),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles', 'zone_submissions', 'parking_zones', 'parking_sessions', 'complaints', 'partner_claims']
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', t);
  end loop;
end $$;
