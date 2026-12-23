import { useState } from 'react';
import { Link } from 'react-router';
import { ButtonLink, linkClass, Page } from '../components/ui';
import { canManage } from './api';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function BranchesPage() {
  const { api, roles } = useBusiness();
  const [page, setPage] = useState(1);
  const branches = useBusinessQuery(['branches', page], () => api.branches(page));

  return (
    <Page wide title="Branches">
      {canManage(roles, 'business') && <ButtonLink to="new">Add a branch</ButtonLink>}
      <QueryState query={branches}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <p>No branches yet.</p>
            ) : (
              <ul className="divide-y divide-slate-300">
                {data.items.map((branch) => (
                  <li key={branch.id} className="py-3">
                    <Link to={branch.id} className={`${linkClass} break-words`}>
                      {branch.name}
                    </Link>
                    {branch.status === 'INACTIVE' && <span className="text-sm"> · Inactive</span>}
                    <p className="break-words">
                      {branch.address}, {branch.city}
                    </p>
                    {branch.openingHours.length === 0 && <p className="text-sm text-amber-800">No opening hours set</p>}
                  </li>
                ))}
              </ul>
            )}
            <Pager {...data} onPage={setPage} />
          </>
        )}
      </QueryState>
    </Page>
  );
}
