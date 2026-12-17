import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ADMIN_NAV } from './navigation';
import { cn } from '../../utils/format';

/** Desktop: sidebar. Tablet/phone: horizontally scrollable section tabs. */
export default function AdminLayout() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex max-w-[1440px] gap-6 px-3 py-4 sm:px-5 lg:py-6">
      <aside className="hidden w-56 shrink-0 lg:block">
        <nav aria-label={t('nav.adminSections')} className="sticky top-20 space-y-1">
          {ADMIN_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-semibold transition',
                  isActive ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:bg-brand-mint hover:text-brand-deep',
                )
              }
            >
              <item.icon className="h-4 w-4" aria-hidden="true" />
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <nav aria-label={t('nav.adminSections')} className="-mx-3 mb-4 overflow-x-auto px-3 lg:hidden">
          <ul className="flex w-max gap-2">
            {ADMIN_NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-semibold',
                      isActive ? 'border-brand bg-brand text-white' : 'border-surface-line bg-white text-ink-soft',
                    )
                  }
                >
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                  {t(item.label)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <Outlet />
      </div>
    </div>
  );
}
