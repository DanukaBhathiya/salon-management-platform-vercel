import { Link, NavLink, Outlet, useParams } from 'react-router';
import { useSession } from '../auth/session';
import type { TenantRole } from '../lib/api';
import { ButtonLink, linkClass, Page } from '../components/ui';

const LINKS: [path: string, label: string, roles?: TenantRole[]][] = [
  ['', 'Overview'],
  ['appointments', 'Appointments'],
  ['customers', 'Customers', ['SALON_OWNER', 'SALON_MANAGER']],
  ['reports', 'Reports', ['SALON_OWNER', 'SALON_MANAGER']],
  ['profile', 'Profile'],
  ['branches', 'Branches'],
  ['services', 'Services'],
  ['staff', 'Staff', ['SALON_OWNER', 'SALON_MANAGER']],
  ['team', 'Access', ['SALON_OWNER']],
  ['activity', 'Activity', ['SALON_OWNER']],
  ['my-schedule', 'My schedule', ['EMPLOYEE']],
  ['preview', 'Preview'],
];

export function ManageLayout() {
  const { tenantId } = useParams();
  const { data: user } = useSession();
  const membership = user?.memberships.find((m) => m.tenantId === tenantId);

  if (!membership || membership.tenantStatus !== 'ACTIVE') {
    return (
      <Page title={membership ? 'This business is not active' : 'Business not found'}>
        <p>{membership ? 'Contact support to restore access.' : 'It may not exist, or you may not have access to it.'}</p>
        <ButtonLink to="/account">Go to your account</ButtonLink>
      </Page>
    );
  }
  return (
    <>
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p className="min-w-0 font-semibold break-words text-slate-900">{membership.tenantName}</p>
            <Link to="/account" className={linkClass}>
              Your account
            </Link>
          </div>
          <nav aria-label="Business" className="-mx-1.5 mt-2 flex flex-wrap sm:-mx-2">
            {LINKS.filter(([, , roles]) => !roles || roles.some((r) => membership.roles.includes(r))).map(([path, label]) => (
              <NavLink
                key={path}
                to={path}
                end={path === ''}
                className="flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-1.5 text-slate-700 sm:px-2 hover:text-slate-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-slate-900 aria-[current=page]:border-slate-900 aria-[current=page]:font-semibold aria-[current=page]:text-slate-900"
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <Outlet key={tenantId} context={membership} />
    </>
  );
}
