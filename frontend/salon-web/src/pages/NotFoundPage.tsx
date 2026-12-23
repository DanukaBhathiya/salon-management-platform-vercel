import { Link } from 'react-router';
import { linkClass, Page } from '../components/ui';

export function NotFoundPage() {
  return (
    <Page title="Page not found">
      <Link to="/" className={linkClass}>
        Go to the home page
      </Link>
    </Page>
  );
}
