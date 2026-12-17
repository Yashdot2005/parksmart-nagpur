/**
 * Render smoke tests for role pages that need a live backend (admin,
 * contributor, partner, driver). Services are mocked; the goal is to catch
 * runtime errors and verify each page renders its data and headings.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../../src/i18n';
import { MockAuthProvider } from '../../src/context/AuthContext';
import { ToastProvider } from '../../src/context/ToastContext';

const NOW = new Date().toISOString();
const ZONE = {
  id: 'a0000000-0000-4000-8000-000000000001',
  name: 'Test Lane',
  area: 'Sitabuldi',
  latitude: 21.1458,
  longitude: 79.0882,
  capacity_2w: 10,
  capacity_4w: 2,
  allowed_from: '10:00:00',
  allowed_to: '21:00:00',
  restrictions: null,
  road_notes: null,
  verification_status: 'approved',
  is_active: true,
  is_demo: true,
  partner_id: 'p1',
  partner_name: 'Shop Owner',
  closed_until: null,
  qr_active: true,
};
const SUBMISSION = {
  id: 'b0000000-0000-4000-8000-000000000001',
  contributor_id: 'c1',
  lane_name: 'Pending Lane',
  area: 'Sadar',
  latitude: 21.15,
  longitude: 79.08,
  capacity_2w: 5,
  capacity_4w: 1,
  photo_paths: [],
  status: 'pending',
  is_demo: true,
  created_at: NOW,
  updated_at: NOW,
  profiles: { full_name: 'Demo Contributor' },
};

vi.mock('../../src/services/adminService', () => ({
  fetchDashboardStats: vi.fn(async () => ({
    verified_lanes: 9,
    capacity_2w: 120,
    capacity_4w: 30,
    live_reports: 4,
    pending_submissions: 2,
    open_complaints: 1,
    active_contributors: 3,
    active_partners: 2,
    includes_demo_data: true,
    demand_trend: [{ day: '2026-01-01', searches: 3, checkins: 1, reports: 2 }],
    availability_distribution: [{ status: 'available', count: 2 }],
    submission_decisions: [{ status: 'approved', count: 5 }],
    partner_activity: [{ day: '2026-01-01', confirmations: 1 }],
    capacity_by_area: [{ area: 'Sadar', capacity_2w: 10, capacity_4w: 2 }],
    report_accuracy: { agreed: 3, disagreed: 1 },
  })),
  fetchHeatmapPoints: vi.fn(async () => []),
  fetchAllZones: vi.fn(async () => [ZONE]),
  updateZone: vi.fn(),
  fetchSubmissionQueue: vi.fn(async () => [SUBMISSION]),
  startReview: vi.fn(),
  requestInfo: vi.fn(),
  rejectSubmission: vi.fn(),
  approveSubmission: vi.fn(),
  fetchComplaints: vi.fn(async () => [
    { id: 'c1', category: 'wrong_info', description: 'Wrong hours shown here.', status: 'open', created_at: NOW, is_demo: true, parking_zones: { name: 'Test Lane' }, profiles: { full_name: 'Driver' } },
  ]),
  updateComplaint: vi.fn(),
  fetchUsers: vi.fn(async () => [
    { id: 'u2', full_name: 'Another User', email: 'user@example.test', role: 'driver', is_disabled: false, email_verified: true, created_at: NOW },
  ]),
  setUserRole: vi.fn(),
  setUserDisabled: vi.fn(),
  fetchClaims: vi.fn(async () => [
    { id: 'cl1', zone_id: ZONE.id, shop_name: 'Kirana', contact_phone: '9876543210', relationship: 'owner', status: 'pending', created_at: NOW, is_demo: true, parking_zones: { name: 'Test Lane' }, profiles: { full_name: 'Shop Owner' } },
  ]),
  decideClaim: vi.fn(),
  revokePartner: vi.fn(),
  fetchQrOverview: vi.fn(async () => [{ zone_id: ZONE.id, name: 'Test Lane', area: 'Sitabuldi', is_active: true, qr_active: true, qr_created_at: NOW }]),
  generateQrCodes: vi.fn(async () => []),
  revokeQr: vi.fn(),
  fetchAuditLogs: vi.fn(async () => [
    { id: 1, actor_id: 'a1b2c3d4-0000', actor_role: 'admin', action: 'zone.updated', entity_type: 'zone', entity_id: ZONE.id, metadata: { name: 'Test Lane' }, created_at: NOW },
  ]),
}));

vi.mock('../../src/services/contributorService', () => ({
  fetchSubmission: vi.fn(async () => SUBMISSION),
  signedPhotoUrls: vi.fn(async () => ({})),
  fetchMySubmissions: vi.fn(async () => [SUBMISSION]),
  withdrawSubmission: vi.fn(),
  fetchMyPartnerZones: vi.fn(async () => [ZONE]),
  fetchMyClaims: vi.fn(async () => []),
  fetchPartnerReports: vi.fn(async () => [{ id: 'r1', zone_id: ZONE.id, status: 'limited', source: 'driver', created_at: NOW }]),
  fetchPartnerComplaints: vi.fn(async () => []),
  submitPartnerClaim: vi.fn(),
  setZoneClosure: vi.fn(),
  createSubmission: vi.fn(),
  updateSubmission: vi.fn(),
  uploadPhotos: vi.fn(),
  removePhotos: vi.fn(),
}));

vi.mock('../../src/services/parkingService', async (orig) => ({
  ...(await orig()),
  fetchPublicZones: vi.fn(async () => [ZONE]),
  fetchZoneStatus: vi.fn(async () => ({})),
  fetchFavourites: vi.fn(async () => []),
  fetchOpenSession: vi.fn(async () => null),
  fetchSessionHistory: vi.fn(async () => []),
  fetchMyComplaints: vi.fn(async () => []),
}));

vi.mock('../../src/services/authService', async (orig) => ({
  ...(await orig()),
  fetchNotifications: vi.fn(async () => [{ id: 'n1', kind: 'submission_status', params: { status: 'approved', lane: 'Test Lane' }, read_at: null, created_at: NOW }]),
  markNotificationsRead: vi.fn(async () => {}),
}));

const { default: AdminDashboardPage } = await import('../../src/pages/admin/AdminDashboardPage');
const { VerificationQueuePage, ReviewSubmissionPage } = await import('../../src/pages/admin/VerificationPages');
const { LaneManagementPage, ZoneEditPage, AdminComplaintsPage, UsersPage, PartnersPage, AuditLogsPage } = await import('../../src/pages/admin/AdminPages');
const { default: QrPage } = await import('../../src/pages/admin/QrPage');
const { ContributorDashboardPage, SuggestLanePage } = await import('../../src/pages/contributor/ContributorPages');
const { PartnerDashboardPage, ClaimLanePage } = await import('../../src/pages/lane-partner/PartnerPages');
const { DriverDashboardPage, HistoryPage, ComplaintsPage } = await import('../../src/pages/driver/DriverPages');
const { default: NotificationsPage } = await import('../../src/pages/driver/NotificationsPage');
const { default: ProfilePage } = await import('../../src/pages/driver/ProfilePage');

function renderAs(role, element, { path = '/', route = '/' } = {}) {
  const profile = { id: 'me', role, full_name: 'Test Person', preferred_vehicle: '2w', preferred_language: 'en', created_at: NOW };
  return render(
    <MockAuthProvider value={{ isAuthenticated: true, user: { id: 'me', email: 'me@example.test' }, role, profile, rawProfile: profile }}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={element} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </MockAuthProvider>,
  );
}

beforeAll(async () => {
  await i18n.changeLanguage('en');
  // Recharts' ResponsiveContainer needs a ResizeObserver in jsdom.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

describe('admin pages render', () => {
  it('dashboard with stats and demo notice', async () => {
    renderAs('admin', <AdminDashboardPage />);
    expect(await screen.findByText('Verified lanes')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText(/include DEMO DATA/)).toBeInTheDocument();
  });
  it('verification queue and review page', async () => {
    renderAs('admin', <VerificationQueuePage />);
    expect((await screen.findAllByText('Pending Lane')).length).toBeGreaterThan(0);
    renderAs('admin', <ReviewSubmissionPage />, { path: `/admin/verification/${SUBMISSION.id}`, route: '/admin/verification/:id' });
    expect(await screen.findByRole('heading', { name: 'Verify and approve' })).toBeInTheDocument();
    expect(screen.getByText(/I have verified that parking is legal/)).toBeInTheDocument();
  });
  it('lane management and zone edit', async () => {
    renderAs('admin', <LaneManagementPage />);
    expect((await screen.findAllByText('Test Lane')).length).toBeGreaterThan(0);
    renderAs('admin', <ZoneEditPage />, { path: `/admin/lanes/${ZONE.id}`, route: '/admin/lanes/:id' });
    expect(await screen.findByLabelText(/Lane name/)).toHaveValue('Test Lane');
  });
  it('complaints, users, partners, audit logs, QR', async () => {
    renderAs('admin', <AdminComplaintsPage />);
    expect(await screen.findByText('Wrong hours shown here.')).toBeInTheDocument();
    renderAs('admin', <UsersPage />);
    expect((await screen.findAllByText('user@example.test')).length).toBeGreaterThan(0);
    renderAs('admin', <PartnersPage />);
    expect((await screen.findAllByText(/Kirana/)).length).toBeGreaterThan(0);
    renderAs('admin', <AuditLogsPage />);
    expect((await screen.findAllByText('zone.updated')).length).toBeGreaterThan(0);
    renderAs('admin', <QrPage />);
    expect(await screen.findByRole('heading', { name: 'Sticker settings' })).toBeInTheDocument();
  });
});

describe('contributor, partner and driver pages render', () => {
  it('contributor dashboard and suggest form', async () => {
    renderAs('contributor', <ContributorDashboardPage />);
    expect((await screen.findAllByText('Pending Lane')).length).toBeGreaterThan(0);
    renderAs('contributor', <SuggestLanePage />);
    expect(await screen.findByLabelText(/Lane name/)).toBeInTheDocument();
  });
  it('partner dashboard and claim page', async () => {
    renderAs('partner', <PartnerDashboardPage />);
    expect((await screen.findAllByText('Test Lane')).length).toBeGreaterThan(0);
    renderAs('driver', <ClaimLanePage />);
    expect(await screen.findByLabelText(/Shop name/)).toBeInTheDocument();
  });
  it('driver dashboard, history, complaints, notifications and profile', async () => {
    renderAs('driver', <DriverDashboardPage />);
    expect(await screen.findByText('Hello, Test Person')).toBeInTheDocument();
    renderAs('driver', <HistoryPage />);
    expect(await screen.findByText('No parking history yet')).toBeInTheDocument();
    renderAs('driver', <ComplaintsPage />);
    expect((await screen.findAllByText('Complaints')).length).toBeGreaterThan(0);
    renderAs('driver', <NotificationsPage />);
    expect(await screen.findByText('“Test Lane” was approved.')).toBeInTheDocument();
    renderAs('driver', <ProfilePage />);
    expect(await screen.findByLabelText(/Full name/)).toHaveValue('Test Person');
  });
});
