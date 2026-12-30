import { Link, NavLink, Outlet } from 'react-router';
import { useSession } from '../auth/session';
import { linkClass, navLinkClass } from '../components/ui';
import { NotFoundPage } from '../pages/NotFoundPage';

const LINKS = [
  ['', 'Platform'],
  ['businesses', 'Businesses'],
  ['plans', 'Plans'],
  ['payments', 'Payments'],
  ['activity', 'Activity'],
  ['settings', 'Settings'],
] as const;

export function AdminLayout() {
  const { data: user } = useSession();
  // Only hides the screens. The server refuses the data.
  if (user?.platformRole !== 'SUPER_ADMIN') return <NotFoundPage />;
  return (
    <>
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p className="font-semibold text-slate-900">Super Admin</p>
            <Link to="/account" className={linkClass}>
              Your account
            </Link>
          </div>
          <nav aria-label="Administration" className="-mx-1.5 mt-2 flex flex-wrap sm:-mx-2">
            {LINKS.map(([path, label]) => (
              <NavLink key={path} to={path} end={path === ''} className={navLinkClass}>
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <Outlet />
    </>
  );
}
