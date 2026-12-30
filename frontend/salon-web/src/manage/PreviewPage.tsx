import { Page } from '../components/ui';
import { Avatar } from './Avatar';
import { formatDay, formatDuration, formatMoney, WEEKDAYS } from './format';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function PreviewPage() {
  const { api } = useBusiness();
  const preview = useBusinessQuery(['preview'], api.preview);

  return (
    <Page wide title="Preview">
      <p>This is the information customers will see.</p>
      <QueryState query={preview}>
        {(salon) => (
          <article aria-label={salon.name} className="space-y-6 rounded-lg border border-slate-300 bg-white p-5">
            <header>
              {salon.logoUrl && <img src={salon.logoUrl} alt="" className="mb-3 size-20 rounded-md object-contain" />}
              <h2 className="text-xl font-semibold break-words text-slate-900">{salon.name}</h2>
              <p>{salon.categories.join(', ')}</p>
              <p className="mt-3 break-words whitespace-pre-line">{salon.description ?? 'No description yet.'}</p>
              <p className="mt-3">{[salon.phone, salon.email].filter(Boolean).join(' · ')}</p>
            </header>
            {salon.galleryUrls.length > 0 && (
              <ul aria-label="Gallery" className="grid grid-cols-3 gap-2">
                {salon.galleryUrls.map((url, index) => (
                  <li key={url}>
                    <img src={url} alt={`Gallery image ${index + 1}`} loading="lazy" className="aspect-square w-full rounded-md object-cover" />
                  </li>
                ))}
              </ul>
            )}
            <section aria-labelledby="preview-services">
              <h3 id="preview-services" className="font-semibold text-slate-900">
                Services
              </h3>
              {salon.services.length === 0 && <p>No public services yet.</p>}
              <ul className="divide-y divide-slate-300">
                {salon.services.map((service) => (
                  <li key={service.id} className="flex flex-wrap justify-between gap-x-4 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-slate-900">{service.name}</p>
                      <p className="text-sm">
                        {[formatDuration(service.durationMinutes), service.category].filter(Boolean).join(' · ')}
                      </p>
                      {service.description && <p className="text-sm break-words">{service.description}</p>}
                    </div>
                    <p className="text-slate-900 tabular-nums">{formatMoney(service.price, salon.currency)}</p>
                  </li>
                ))}
              </ul>
            </section>
            {salon.staff.length > 0 && (
              <section aria-labelledby="preview-staff">
                <h3 id="preview-staff" className="font-semibold text-slate-900">
                  Staff
                </h3>
                <ul className="mt-2 space-y-3">
                  {salon.staff.map((person) => (
                    <li key={person.id} className="flex items-center gap-3">
                      <Avatar name={person.name} url={person.photoUrl} />
                      <div className="min-w-0">
                        <p className="break-words text-slate-900">{person.name}</p>
                        {person.jobTitle && <p className="text-sm break-words">{person.jobTitle}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section aria-labelledby="preview-branches" className="space-y-4">
              <h3 id="preview-branches" className="font-semibold text-slate-900">
                Branches
              </h3>
              {salon.branches.length === 0 && <p>No active branches yet.</p>}
              {salon.branches.map((branch) => (
                <div key={branch.id}>
                  <p className="font-medium break-words text-slate-900">{branch.name}</p>
                  <p className="break-words">
                    {branch.address}, {branch.city}
                  </p>
                  {branch.phone && <p>{branch.phone}</p>}
                  <dl className="mt-2 grid max-w-xs grid-cols-[auto_1fr] gap-x-6 text-sm tabular-nums">
                    {WEEKDAYS.map((day, index) => (
                      <div key={day} className="contents">
                        <dt>{day}</dt>
                        <dd>{formatDay(branch.openingHours, index + 1)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              <p className="text-sm">Times are in the {salon.timezone} time zone.</p>
            </section>
          </article>
        )}
      </QueryState>
    </Page>
  );
}
