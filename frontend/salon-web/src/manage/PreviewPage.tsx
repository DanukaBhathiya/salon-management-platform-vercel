import { SalonDetails } from '../booking/SalonDetails';
import { Page } from '../components/ui';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessQuery } from './useBusiness';

export function PreviewPage() {
  const { api } = useBusiness();
  const preview = useBusinessQuery(['preview'], api.preview);

  return (
    <Page wide title="Preview">
      <p>This is the information customers will see.</p>
      <QueryState query={preview}>{(salon) => <SalonDetails salon={salon} />}</QueryState>
    </Page>
  );
}
