import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ButtonLink, linkClass, Page } from '../components/ui';
import { QueryState } from '../manage/QueryState';
import { fetchSalon } from './api';
import { SalonDetails } from './SalonDetails';

export function SalonPage() {
  const slug = useParams().slug!;
  const salon = useQuery({ queryKey: ['salon', slug], queryFn: () => fetchSalon(slug), retry: false });
  return (
    <Page wide title={salon.data?.name ?? 'Salon'}>
      <p>
        <Link to="/" className={linkClass}>
          Find another salon
        </Link>
      </p>
      <QueryState query={salon}>
        {(data) => (
          <>
            <ButtonLink to="book">Book an appointment</ButtonLink>
            <SalonDetails salon={data} />
          </>
        )}
      </QueryState>
    </Page>
  );
}
