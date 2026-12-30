import { useState } from 'react';
import { Link } from 'react-router';
import { ButtonLink, linkClass, Page } from '../components/ui';
import { Avatar } from './Avatar';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function StaffPage() {
  const { api } = useBusiness();
  const [page, setPage] = useState(1);
  const staff = useBusinessQuery(['employees', page], () => api.employees(page));

  return (
    <Page wide title="Staff">
      <ButtonLink to="new">Add a staff member</ButtonLink>
      <QueryState query={staff}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <p>No staff yet.</p>
            ) : (
              <ul className="divide-y divide-slate-300">
                {data.items.map((person) => (
                  <li key={person.id} className="flex items-center gap-4 py-3">
                    <Avatar name={person.fullName} url={person.photo?.url ?? null} />
                    <div className="min-w-0 flex-1">
                      <Link to={person.id} className={`${linkClass} break-words`}>
                        {person.fullName}
                      </Link>
                      <p className="text-sm break-words">
                        {[person.jobTitle, person.status === 'INACTIVE' && 'Inactive', !person.isPublic && 'Hidden from customers']
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {person.serviceIds.length === 0 && <p className="text-sm text-amber-800">No services chosen</p>}
                    </div>
                    <Link to={`${person.id}/schedule`} aria-label={`Schedule for ${person.fullName}`} className={linkClass}>
                      Schedule
                    </Link>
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
