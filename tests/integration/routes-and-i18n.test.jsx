import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import i18n, { LANGUAGE_STORAGE_KEY, setLanguage } from '../../src/i18n';
import ProtectedRoute, { GuestOnlyRoute } from '../../src/routes/ProtectedRoute';
import { MockAuthProvider } from '../../src/context/AuthContext';
import LanguageSelector from '../../src/components/common/LanguageSelector';

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}

function renderAt(path, auth) {
  return render(
    <MockAuthProvider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<GuestOnlyRoute><Where /></GuestOnlyRoute>} />
          <Route path="/admin" element={<ProtectedRoute roles={['admin']}><p>ADMIN AREA</p></ProtectedRoute>} />
          <Route path="/partner" element={<ProtectedRoute roles={['partner', 'admin']}><p>PARTNER AREA</p></ProtectedRoute>} />
          <Route path="/contributor" element={<ProtectedRoute roles={['contributor', 'partner', 'admin']}><p>CONTRIB AREA</p></ProtectedRoute>} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </MockAuthProvider>,
  );
}

const signedIn = (role, extra = {}) => ({
  isAuthenticated: true,
  user: { id: 'u1' },
  role,
  profile: { id: 'u1', role, full_name: 'Test' },
  ...extra,
});

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('en');
});

describe('route guards (UI convenience; the database is the real boundary)', () => {
  it('redirects guests to /login with a safe next parameter', () => {
    renderAt('/admin', {});
    expect(screen.getByTestId('where')).toHaveTextContent('/login?next=%2Fadmin');
  });

  it('denies a contributor access to the admin area', () => {
    renderAt('/admin', signedIn('contributor'));
    expect(screen.queryByText('ADMIN AREA')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
  });

  it('denies a driver access to contributor and partner areas', () => {
    renderAt('/contributor', signedIn('driver'));
    expect(screen.queryByText('CONTRIB AREA')).not.toBeInTheDocument();
  });

  it('allows the correct roles', () => {
    renderAt('/admin', signedIn('admin'));
    expect(screen.getByText('ADMIN AREA')).toBeInTheDocument();
  });

  it('blocks disabled accounts even with a privileged role', () => {
    renderAt('/admin', signedIn(null, { isDisabled: true }));
    expect(screen.queryByText('ADMIN AREA')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Account disabled' })).toBeInTheDocument();
  });

  it('fails closed when the profile/role is missing', () => {
    renderAt('/partner', { isAuthenticated: true, user: { id: 'u1' }, role: null });
    expect(screen.queryByText('PARTNER AREA')).not.toBeInTheDocument();
  });

  it('signed-in users leaving /login go only to internal paths', () => {
    renderAt('/login?next=https%3A%2F%2Fevil.example', signedIn('driver'));
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard');
  });
});

describe('internationalisation', () => {
  it('switches language from the selector and persists the choice', async () => {
    const user = userEvent.setup();
    render(<LanguageSelector />);
    await user.selectOptions(screen.getByRole('combobox'), 'hi');
    await waitFor(() => expect(i18n.language).toBe('hi'));
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
    expect(document.documentElement.lang).toBe('hi');
    expect(i18n.t('legal.notLegalNow')).toBe('अभी वैध नहीं');
  });

  it('ignores unsupported languages', () => {
    setLanguage('fr');
    expect(i18n.language).toBe('en');
  });

  it('uses plural forms', () => {
    expect(i18n.t('validation.summary', { count: 1 })).toBe('Please fix 1 field below.');
    expect(i18n.t('validation.summary', { count: 3 })).toBe('Please fix 3 fields below.');
  });
});
