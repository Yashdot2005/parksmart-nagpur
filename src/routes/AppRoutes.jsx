import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import AdminLayout from '../components/layout/AdminLayout';
import ProtectedRoute, { GuestOnlyRoute } from './ProtectedRoute';
import { Spinner } from '../components/common/ui';
import { NotFoundPage } from '../pages/public/StatusPages';

// Route-level code splitting keeps the first load small on mobile networks.
const ExplorePage = lazy(() => import('../pages/guest/ExplorePage'));
const PrivacyPage = lazy(() => import('../pages/public/PrivacyPage'));
const ScanPage = lazy(() => import('../pages/driver/ScanPage'));
const ProfilePage = lazy(() => import('../pages/driver/ProfilePage'));
const NotificationsPage = lazy(() => import('../pages/driver/NotificationsPage'));
const AdminDashboardPage = lazy(() => import('../pages/admin/AdminDashboardPage'));
const QrPage = lazy(() => import('../pages/admin/QrPage'));

const lazyNamed = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));
const auth = () => import('../pages/public/AuthPages');
const lanes = () => import('../pages/public/LanePages');
const driver = () => import('../pages/driver/DriverPages');
const contributor = () => import('../pages/contributor/ContributorPages');
const partner = () => import('../pages/lane-partner/PartnerPages');
const verification = () => import('../pages/admin/VerificationPages');
const admin = () => import('../pages/admin/AdminPages');

const LoginPage = lazyNamed(auth, 'LoginPage');
const RegisterPage = lazyNamed(auth, 'RegisterPage');
const ForgotPasswordPage = lazyNamed(auth, 'ForgotPasswordPage');
const ResetPasswordPage = lazyNamed(auth, 'ResetPasswordPage');
const AuthCallbackPage = lazyNamed(auth, 'AuthCallbackPage');
const LanePage = lazyNamed(lanes, 'LanePage');
const QrResolvePage = lazyNamed(lanes, 'QrResolvePage');
const DriverDashboardPage = lazyNamed(driver, 'DriverDashboardPage');
const HistoryPage = lazyNamed(driver, 'HistoryPage');
const ComplaintsPage = lazyNamed(driver, 'ComplaintsPage');
const ContributorDashboardPage = lazyNamed(contributor, 'ContributorDashboardPage');
const SuggestLanePage = lazyNamed(contributor, 'SuggestLanePage');
const SubmissionDetailPage = lazyNamed(contributor, 'SubmissionDetailPage');
const PartnerDashboardPage = lazyNamed(partner, 'PartnerDashboardPage');
const ClaimLanePage = lazyNamed(partner, 'ClaimLanePage');
const VerificationQueuePage = lazyNamed(verification, 'VerificationQueuePage');
const ReviewSubmissionPage = lazyNamed(verification, 'ReviewSubmissionPage');
const LaneManagementPage = lazyNamed(admin, 'LaneManagementPage');
const ZoneEditPage = lazyNamed(admin, 'ZoneEditPage');
const AdminComplaintsPage = lazyNamed(admin, 'AdminComplaintsPage');
const UsersPage = lazyNamed(admin, 'UsersPage');
const PartnersPage = lazyNamed(admin, 'PartnersPage');
const HeatmapPage = lazyNamed(admin, 'HeatmapPage');
const AuditLogsPage = lazyNamed(admin, 'AuditLogsPage');

const SIGNED_IN = ['driver', 'contributor', 'partner', 'admin'];
const SUBMITTERS = ['contributor', 'partner', 'admin'];

export default function AppRoutes() {
  return (
    <Suspense fallback={<Spinner className="min-h-[50vh]" />}>
      <Routes>
        <Route element={<AppShell />}>
          {/* Guest + everyone */}
          <Route index element={<ExplorePage />} />
          <Route path="lane/:id" element={<LanePage />} />
          <Route path="q/:token" element={<QrResolvePage />} />
          <Route path="scan" element={<ScanPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="auth/callback" element={<AuthCallbackPage />} />

          <Route element={<GuestOnlyRoute />}>
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="forgot-password" element={<ForgotPasswordPage />} />
          </Route>

          {/* Any signed-in role */}
          <Route element={<ProtectedRoute roles={SIGNED_IN} />}>
            <Route path="dashboard" element={<DriverDashboardPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="complaints" element={<ComplaintsPage />} />
            <Route path="partner/claim" element={<ClaimLanePage />} />
          </Route>

          {/* Contributor workflow */}
          <Route element={<ProtectedRoute roles={SUBMITTERS} />}>
            <Route path="contributor" element={<ContributorDashboardPage />} />
            <Route path="contributor/new" element={<SuggestLanePage />} />
            <Route path="contributor/submissions/:id" element={<SubmissionDetailPage />} />
          </Route>

          {/* Lane partner */}
          <Route element={<ProtectedRoute roles={['partner', 'admin']} />}>
            <Route path="partner" element={<PartnerDashboardPage />} />
          </Route>

          {/* Admin */}
          <Route path="admin" element={<ProtectedRoute roles={['admin']} />}>
            <Route element={<AdminLayout />}>
              <Route index element={<AdminDashboardPage />} />
              <Route path="verification" element={<VerificationQueuePage />} />
              <Route path="verification/:id" element={<ReviewSubmissionPage />} />
              <Route path="lanes" element={<LaneManagementPage />} />
              <Route path="lanes/:id" element={<ZoneEditPage />} />
              <Route path="complaints" element={<AdminComplaintsPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="partners" element={<PartnersPage />} />
              <Route path="qr" element={<QrPage />} />
              <Route path="heatmap" element={<HeatmapPage />} />
              <Route path="audit" element={<AuditLogsPage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
