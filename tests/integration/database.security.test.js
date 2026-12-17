// @vitest-environment node
/**
 * Database security integration tests.
 *
 * Runs the REAL supabase/*.sql files inside PGlite (PostgreSQL compiled to
 * WebAssembly) on top of a small stub of Supabase's auth/storage schemas, then
 * exercises RLS policies, column privileges, SECURITY DEFINER RPCs, triggers,
 * anti-spam limits, state transitions and audit logging as anon /
 * authenticated users - i.e. "direct database requests cannot bypass
 * permissions".
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const root = resolve(__dirname, '../..');
const sql = (p) => readFileSync(resolve(root, p), 'utf8');

let db;
const ids = {};

async function asSuper() {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
}
async function asAnon() {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;`);
}
async function asUser(id) {
  await db.exec(`reset role; set role authenticated;`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
}
async function one(text, params = []) {
  const res = await db.query(text, params);
  return res.rows[0];
}
async function rpc(fn, args = {}) {
  const keys = Object.keys(args);
  const list = keys.map((k, i) => `${k} => $${i + 1}`).join(', ');
  const row = await one(`select public.${fn}(${list}) as r`, keys.map((k) => args[k]));
  return row.r;
}
async function expectError(promise, code) {
  let err;
  try {
    await promise;
  } catch (e) {
    err = e;
  }
  expect(err, `expected error ${code}`).toBeTruthy();
  expect(`${err.message} ${err.detail ?? ''}`).toContain(code);
}
async function createUser(email, meta) {
  await asSuper();
  const row = await one(
    `insert into auth.users (email, raw_user_meta_data, email_confirmed_at) values ($1, $2, now()) returning id`,
    [email, JSON.stringify(meta)],
  );
  return row.id;
}
async function uploadPhoto(userId) {
  await asSuper();
  const name = `${userId}/${crypto.randomUUID()}.jpg`;
  await db.query(`insert into storage.objects (bucket_id, name, owner_id) values ('submission-photos', $1, $2)`, [name, userId]);
  return name;
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(sql('tests/db/supabase-stub.sql'));
  for (const f of ['schema.sql', 'functions.sql', 'rls.sql', 'storage.sql', 'seed.sql']) {
    await db.exec(sql(`supabase/${f}`));
  }
  ids.driver = await createUser('driver@test.local', { full_name: 'Test Driver', role: 'admin' });
  ids.driver2 = await createUser('driver2@test.local', { full_name: 'Second Driver' });
  ids.contributor = await createUser('contrib@test.local', { full_name: 'Test Contributor', role: 'contributor' });
  ids.partner = await createUser('partner@test.local', { full_name: 'Test Partner' });
  ids.admin = await createUser('admin@test.local', { full_name: 'Test Admin' });
  await asSuper();
  // operator bootstrap (no JWT) - the only context where a direct role change is allowed
  await db.query(`update public.profiles set role = 'admin' where id = $1`, [ids.admin]);
}, 120000);

afterAll(async () => {
  await db?.close();
});

describe('schema, seed and signup', () => {
  it('loads demo data: 9 approved zones, 3 demo submissions, ~30 reports', async () => {
    await asSuper();
    expect(Number((await one(`select count(*) c from public.parking_zones where is_demo`)).c)).toBe(9);
    expect(Number((await one(`select count(*) c from public.zone_submissions where is_demo`)).c)).toBe(3);
    expect(Number((await one(`select count(*) c from public.parking_reports where is_demo`)).c)).toBeGreaterThanOrEqual(28);
  });

  it('public signup cannot self-assign admin; contributor is allowed', async () => {
    await asSuper();
    expect((await one(`select role from public.profiles where id = $1`, [ids.driver])).role).toBe('driver');
    expect((await one(`select role from public.profiles where id = $1`, [ids.contributor])).role).toBe('contributor');
  });
});

describe('A01 access control - guests', () => {
  it('guest sees approved active zones only', async () => {
    await asSuper();
    await db.exec(`insert into public.parking_zones (name, area, latitude, longitude, capacity_2w, verification_status)
                   values ('Hidden Pending Lane', 'Sadar', 21.1700, 79.0900, 5, 'pending')`);
    await asAnon();
    const rows = (await db.query(`select id, name from public.parking_zones`)).rows;
    expect(rows.length).toBe(9);
    expect(rows.find((r) => r.name === 'Hidden Pending Lane')).toBeUndefined();
  });

  it('guest cannot read internal zone columns, submissions, QR codes, audit logs or reports', async () => {
    await asAnon();
    await expectError(db.query(`select partner_id from public.parking_zones`), 'permission denied');
    await expectError(db.query(`select * from public.zone_submissions`), 'permission denied');
    await expectError(db.query(`select * from public.zone_qr_codes`), 'permission denied');
    await expectError(db.query(`select * from public.audit_logs`), 'permission denied');
    await expectError(db.query(`select * from public.parking_reports`), 'permission denied');
  });

  it('guest cannot write zones or call signed-in RPCs', async () => {
    await asAnon();
    await expectError(
      db.query(`insert into public.parking_zones (name, area, latitude, longitude, capacity_2w) values ('x lane', 'Sadar', 21.15, 79.08, 1)`),
      'permission denied',
    );
    await expectError(db.query(`select public.check_out()`), 'permission denied');
  });

  it('guest can read live status inputs without reporter identities', async () => {
    await asAnon();
    const rows = (await db.query(`select * from public.get_zone_status(null)`)).rows;
    expect(rows.length).toBe(9);
    expect(Object.keys(rows[0])).not.toContain('reporter_id');
  });
});

describe('A01/A07 role protection', () => {
  it('a user cannot change their own role (column privilege)', async () => {
    await asUser(ids.driver);
    await expectError(db.query(`update public.profiles set role = 'admin' where id = $1`, [ids.driver]), 'permission denied');
  });

  it('trigger blocks role change even for a privileged caller with a user JWT', async () => {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ids.driver]);
    await expectError(db.query(`update public.profiles set role = 'admin' where id = $1`, [ids.driver]), 'forbidden');
    await asSuper();
  });

  it('a user can edit own harmless profile fields but not other profiles', async () => {
    await asUser(ids.driver);
    await db.query(`update public.profiles set full_name = 'Renamed Driver' where id = $1`, [ids.driver]);
    const res = await db.query(`update public.profiles set full_name = 'Hacked' where id = $1`, [ids.driver2]);
    expect(res.affectedRows ?? 0).toBe(0);
    const others = (await db.query(`select id from public.profiles`)).rows;
    expect(others).toHaveLength(1);
  });

  it('non-admin calling an admin RPC is denied and the attempt is audited', async () => {
    await asUser(ids.contributor);
    const r = await rpc('admin_set_user_role', { p_user_id: ids.contributor, p_role: 'admin', p_reason: 'self promote' });
    expect(r.error).toBe('forbidden');
    await asSuper();
    const log = await one(`select count(*) c from public.audit_logs where action = 'permission.denied' and actor_id = $1`, [ids.contributor]);
    expect(Number(log.c)).toBeGreaterThan(0);
  });

  it('admin can promote another user; change is audited; admin cannot change own role', async () => {
    await asUser(ids.admin);
    const r = await rpc('admin_set_user_role', { p_user_id: ids.driver2, p_role: 'contributor', p_reason: 'Requested by user' });
    expect(r.ok).toBe(true);
    await expectError(rpc('admin_set_user_role', { p_user_id: ids.admin, p_role: 'driver', p_reason: 'oops oops' }), 'cannot_change_self');
    await asSuper();
    const log = await one(`select count(*) c from public.audit_logs where action = 'user.role_changed' and entity_id = $1`, [ids.driver2]);
    expect(Number(log.c)).toBe(1);
  });
});

describe('contributor submission workflow', () => {
  it('driver cannot submit a lane', async () => {
    await asUser(ids.driver);
    const r = await rpc('submit_zone', {
      p_lane_name: 'Driver Lane', p_area: 'Sadar', p_latitude: 21.16, p_longitude: 79.07,
      p_capacity_2w: 5, p_capacity_4w: 0, p_restrictions: null, p_road_notes: null, p_observations: null,
      p_photo_paths: ['x'],
    });
    expect(r.error).toBe('forbidden');
  });

  it('contributor submits; photo paths must be own uploads; out-of-bounds GPS rejected', async () => {
    const photo = await uploadPhoto(ids.contributor);
    const othersPhoto = await uploadPhoto(ids.driver);
    await asUser(ids.contributor);
    const base = {
      p_lane_name: 'Test Lane One', p_area: 'Sadar', p_latitude: 21.170123, p_longitude: 79.095111,
      p_capacity_2w: 12, p_capacity_4w: 2, p_restrictions: 'none', p_road_notes: null, p_observations: null,
    };
    await expectError(rpc('submit_zone', { ...base, p_photo_paths: [othersPhoto] }), 'invalid_input');
    await expectError(rpc('submit_zone', { ...base, p_latitude: 19.0, p_photo_paths: [photo] }), 'invalid_input');
    await expectError(rpc('submit_zone', { ...base, p_capacity_2w: 500, p_photo_paths: [photo] }), 'invalid_input');
    const r = await rpc('submit_zone', { ...base, p_photo_paths: [photo] });
    expect(r.status).toBe('pending');
    ids.submission = r.id;
  });

  it('duplicate location is rejected', async () => {
    const photo = await uploadPhoto(ids.contributor);
    await asUser(ids.contributor);
    await expectError(
      rpc('submit_zone', {
        p_lane_name: 'Different Name', p_area: 'Sadar', p_latitude: 21.170150, p_longitude: 79.095120,
        p_capacity_2w: 3, p_capacity_4w: 0, p_restrictions: null, p_road_notes: null, p_observations: null,
        p_photo_paths: [photo],
      }),
      'duplicate',
    );
  });

  it('pending submission stays hidden from drivers and guests', async () => {
    await asUser(ids.driver);
    expect((await db.query(`select id from public.zone_submissions`)).rows).toHaveLength(0);
    expect((await db.query(`select id from public.parking_zones where name = 'Test Lane One'`)).rows).toHaveLength(0);
  });

  it('contributor cannot approve their own lane', async () => {
    await asUser(ids.contributor);
    const r = await rpc('admin_approve_submission', {
      p_id: ids.submission, p_name: 'Test Lane One', p_area: 'Sadar', p_latitude: 21.170123, p_longitude: 79.095111,
      p_capacity_2w: 12, p_capacity_4w: 2, p_allowed_from: null, p_allowed_to: null, p_restrictions: null,
    });
    expect(r.error).toBe('forbidden');
  });

  it('admin rejection requires a reason', async () => {
    await asUser(ids.admin);
    await expectError(rpc('admin_reject_submission', { p_id: 'b0000000-0000-4000-8000-000000000002', p_reason: 'no' }), 'invalid_input');
    const r = await rpc('admin_reject_submission', {
      p_id: 'b0000000-0000-4000-8000-000000000002', p_reason: 'Not a legal parking stretch per traffic police.',
    });
    expect(r.ok).toBe(true);
    // terminal state - cannot be rejected again
    await expectError(
      rpc('admin_reject_submission', { p_id: 'b0000000-0000-4000-8000-000000000002', p_reason: 'second rejection attempt' }),
      'invalid_state',
    );
  });

  it('admin approves -> zone becomes public, QR token returned once, audit written', async () => {
    await asUser(ids.admin);
    const r = await rpc('admin_approve_submission', {
      p_id: ids.submission, p_name: 'Test Lane One', p_area: 'Sadar', p_latitude: 21.170123, p_longitude: 79.095111,
      p_capacity_2w: 12, p_capacity_4w: 2, p_allowed_from: null, p_allowed_to: null, p_restrictions: 'none',
    });
    expect(r.zone_id).toBeTruthy();
    expect(r.qr_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    ids.zone = r.zone_id;
    ids.qr = r.qr_token;

    await asAnon();
    expect((await db.query(`select id from public.parking_zones where id = $1`, [ids.zone])).rows).toHaveLength(1);
    const resolved = await rpc('resolve_qr', { p_token: ids.qr });
    expect(resolved.zone_id).toBe(ids.zone);

    await asSuper();
    const stored = await one(`select encode(token_hash, 'hex') h from public.zone_qr_codes where zone_id = $1`, [ids.zone]);
    expect(stored.h).not.toContain(ids.qr);
    const log = await one(`select count(*) c from public.audit_logs where action = 'submission.approved' and entity_id = $1`, [ids.submission]);
    expect(Number(log.c)).toBe(1);
    const leaked = await one(`select count(*) c from public.audit_logs where metadata::text like $1`, [`%${ids.qr}%`]);
    expect(Number(leaked.c)).toBe(0);
  });
});

describe('availability reports (anti-spam, expiry)', () => {
  it('driver can report; second report within 2 minutes is rate limited', async () => {
    await asUser(ids.driver);
    const r = await rpc('report_availability', { p_zone_id: ids.zone, p_status: 'available', p_note: null });
    expect(r.source).toBe('driver');
    await expectError(rpc('report_availability', { p_zone_id: ids.zone, p_status: 'full', p_note: null }), 'rate_limited');
    await expectError(rpc('report_availability', { p_zone_id: ids.zone, p_status: 'bogus', p_note: null }), 'invalid_input');
  });

  it('hourly limit of 30 reports per user is enforced', async () => {
    await asSuper();
    await db.query(
      `insert into public.parking_reports (zone_id, reporter_id, status, created_at, expires_at)
       select 'a0000000-0000-4000-8000-000000000003', $1, 'available', now() - interval '10 minutes', now() + interval '20 minutes'
       from generate_series(1, 30)`,
      [ids.driver2],
    );
    await asUser(ids.driver2);
    await expectError(rpc('report_availability', { p_zone_id: ids.zone, p_status: 'limited', p_note: null }), 'hourly_limit');
  });

  it('users cannot insert or edit reports directly', async () => {
    await asUser(ids.driver);
    await expectError(
      db.query(`insert into public.parking_reports (zone_id, reporter_id, status) values ($1, $2, 'full')`, [ids.zone, ids.driver]),
      'permission denied',
    );
    await expectError(db.query(`update public.parking_reports set status = 'full'`), 'permission denied');
  });

  it('expired reports do not count as current', async () => {
    await asSuper();
    await db.query(
      `insert into public.parking_reports (zone_id, status, created_at, expires_at)
       values ('a0000000-0000-4000-8000-000000000008', 'available', now() - interval '45 minutes', now() - interval '15 minutes')`,
    );
    const row = await one(`select * from public.get_zone_status(array['a0000000-0000-4000-8000-000000000008']::uuid[])`);
    expect(row.reports_30m).toBe(0);
  });

  it('report expiry window cannot exceed 30 minutes', async () => {
    await asSuper();
    await expectError(
      db.query(`insert into public.parking_reports (zone_id, status, expires_at) values ($1, 'full', now() + interval '2 hours')`, [ids.zone]),
      'report_expiry_window',
    );
  });
});

describe('parking sessions', () => {
  it('check-in via QR, duplicate check-in prevented, check-out works', async () => {
    await asUser(ids.driver);
    const s = await rpc('check_in', { p_zone_id: null, p_vehicle: '2w', p_qr_token: ids.qr });
    expect(s.zone_id).toBe(ids.zone);
    await expectError(rpc('check_in', { p_zone_id: ids.zone, p_vehicle: '2w', p_qr_token: null }), 'session_open');
    const out = await rpc('check_out');
    expect(out.duration_minutes).toBeGreaterThanOrEqual(0);
    await expectError(rpc('check_out'), 'no_open_session');
  });

  it('invalid or revoked QR tokens are refused', async () => {
    await asUser(ids.driver);
    await expectError(rpc('check_in', { p_zone_id: null, p_vehicle: '2w', p_qr_token: 'A'.repeat(43) }), 'qr_invalid');
    await asUser(ids.admin);
    const r = await rpc('admin_generate_qr', { p_zone_ids: [ids.zone] });
    expect(r.codes).toHaveLength(1);
    await asAnon();
    await expectError(rpc('resolve_qr', { p_token: ids.qr }), 'qr_invalid');
    const fresh = await rpc('resolve_qr', { p_token: r.codes[0].token });
    expect(fresh.zone_id).toBe(ids.zone);
  });

  it('users only see their own sessions', async () => {
    await asUser(ids.driver2);
    expect((await db.query(`select id from public.parking_sessions`)).rows).toHaveLength(0);
  });
});

describe('lane partner workflow', () => {
  it('partner cannot manage an unassigned lane', async () => {
    await asUser(ids.partner);
    const r = await rpc('partner_set_closure', {
      p_zone_id: 'a0000000-0000-4000-8000-000000000002', p_closed_until: new Date(Date.now() + 3600e3).toISOString(), p_reason: 'road work',
    });
    expect(r.error).toBe('forbidden');
  });

  it('claim -> admin approval assigns the lane and promotes to partner', async () => {
    await asUser(ids.partner);
    const c = await rpc('submit_partner_claim', {
      p_zone_id: 'a0000000-0000-4000-8000-000000000002', p_shop_name: 'Test Shop', p_contact_phone: '9876543210',
      p_relationship: 'owner', p_message: null,
    });
    expect(c.status).toBe('pending');
    await expectError(
      rpc('submit_partner_claim', {
        p_zone_id: 'a0000000-0000-4000-8000-000000000002', p_shop_name: 'Test Shop', p_contact_phone: '9876543210',
        p_relationship: 'owner', p_message: null,
      }),
      'duplicate',
    );
    await asUser(ids.admin);
    expect((await rpc('admin_decide_claim', { p_claim_id: c.id, p_approve: true, p_reason: null })).ok).toBe(true);
    await asSuper();
    expect((await one(`select role from public.profiles where id = $1`, [ids.partner])).role).toBe('partner');

    await asUser(ids.partner);
    const zones = await rpc('get_my_partner_zones');
    expect(zones.zones.map((z) => z.id)).toEqual(['a0000000-0000-4000-8000-000000000002']);
    const rep = await rpc('report_availability', { p_zone_id: 'a0000000-0000-4000-8000-000000000002', p_status: 'limited', p_note: null });
    expect(rep.source).toBe('partner');
    const closure = await rpc('partner_set_closure', {
      p_zone_id: 'a0000000-0000-4000-8000-000000000002', p_closed_until: new Date(Date.now() + 3600e3).toISOString(), p_reason: 'road work today',
    });
    expect(closure.ok).toBe(true);
  });

  it('partner cannot change verification status of their lane', async () => {
    await asUser(ids.partner);
    await expectError(
      db.query(`update public.parking_zones set verification_status = 'approved' where id = 'a0000000-0000-4000-8000-000000000002'`),
      'permission denied',
    );
  });
});

describe('favourites, complaints and audit integrity', () => {
  it('favourites are private to their owner', async () => {
    await asUser(ids.driver);
    await db.query(`insert into public.favourites (user_id, zone_id) values ($1, 'a0000000-0000-4000-8000-000000000001')`, [ids.driver]);
    await expectError(
      db.query(`insert into public.favourites (user_id, zone_id) values ($1, 'a0000000-0000-4000-8000-000000000001')`, [ids.driver2]),
      'row-level security',
    );
    await asUser(ids.driver2);
    expect((await db.query(`select * from public.favourites`)).rows).toHaveLength(0);
  });

  it('complaint resolution requires a note and is audited', async () => {
    await asUser(ids.driver);
    const c = await rpc('submit_complaint', { p_zone_id: ids.zone, p_category: 'wrong_info', p_description: 'Marked available but full.' });
    await asUser(ids.admin);
    await expectError(rpc('admin_update_complaint', { p_id: c.id, p_status: 'resolved', p_note: null }), 'invalid_input');
    expect((await rpc('admin_update_complaint', { p_id: c.id, p_status: 'resolved', p_note: 'Status corrected.' })).ok).toBe(true);
    await asSuper();
    const log = await one(`select count(*) c from public.audit_logs where action = 'complaint.resolved' and entity_id = $1`, [c.id]);
    expect(Number(log.c)).toBe(1);
  });

  it('audit logs are append-only and admin-read-only', async () => {
    await asUser(ids.driver);
    expect((await db.query(`select id from public.audit_logs`)).rows).toHaveLength(0);
    await expectError(
      db.query(`insert into public.audit_logs (action, entity_type) values ('fake.event', 'x')`),
      'permission denied',
    );
    await asSuper();
    await expectError(db.query(`delete from public.audit_logs`), 'append-only');
    await asUser(ids.admin);
    expect((await db.query(`select id from public.audit_logs`)).rows.length).toBeGreaterThan(3);
  });

  it('admin analytics return real aggregates and flag demo data', async () => {
    await asUser(ids.admin);
    const s = await rpc('admin_dashboard_stats');
    expect(s.verified_lanes).toBe(10);
    expect(s.includes_demo_data).toBe(true);
    expect(s.demand_trend).toHaveLength(14);
    await asUser(ids.driver);
    expect((await rpc('admin_dashboard_stats')).error).toBe('forbidden');
  });

  it('storage policies: users upload only into their own folder', async () => {
    await asUser(ids.driver);
    await expectError(
      db.query(`insert into storage.objects (bucket_id, name) values ('submission-photos', $1)`, [`${ids.driver2}/${crypto.randomUUID()}.jpg`]),
      'row-level security',
    );
    await db.query(`insert into storage.objects (bucket_id, name) values ('submission-photos', $1)`, [`${ids.driver}/${crypto.randomUUID()}.png`]);
    await expectError(
      db.query(`insert into storage.objects (bucket_id, name) values ('submission-photos', $1)`, [`${ids.driver}/evil.svg`]),
      'row-level security',
    );
  });

  it('delete my account removes the user and their private rows', async () => {
    await asUser(ids.driver2);
    expect((await rpc('delete_my_account')).ok).toBe(true);
    await asSuper();
    expect((await db.query(`select id from public.profiles where id = $1`, [ids.driver2])).rows).toHaveLength(0);
  });
});
