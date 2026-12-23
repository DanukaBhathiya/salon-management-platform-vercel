import { useState } from 'react';
import { Link } from 'react-router';
import { ButtonLink, linkClass, Page } from '../components/ui';
import { canManage } from './api';
import { formatDuration, formatMoney } from './format';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function ServicesPage() {
  const { api, roles } = useBusiness();
  const [page, setPage] = useState(1);
  const services = useBusinessQuery(['services', page], () => api.services(page));

  return (
    <Page wide title="Services">
      {canManage(roles, 'services') && (
        <div className="flex flex-wrap gap-3">
          <ButtonLink to="new">Add a service</ButtonLink>
          <ButtonLink secondary to="categories">
            Categories
          </ButtonLink>
        </div>
      )}
      <QueryState query={services}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <p>No services yet.</p>
            ) : (
              <ul className="divide-y divide-slate-300">
                {data.items.map((service) => (
                  <li key={service.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
                    <div className="min-w-0">
                      <Link to={service.id} className={`${linkClass} break-words`}>
                        {service.name}
                      </Link>
                      <p className="text-sm">
                        {[
                          formatDuration(service.durationMinutes),
                          service.category?.name,
                          service.status === 'INACTIVE' && 'Inactive',
                          !service.isPublic && 'Hidden from customers',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {service.branchIds.length === 0 && (
                        <p className="text-sm text-amber-800">Not offered at any branch</p>
                      )}
                    </div>
                    <p className="text-slate-900 tabular-nums">{formatMoney(service.price, service.currency)}</p>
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
