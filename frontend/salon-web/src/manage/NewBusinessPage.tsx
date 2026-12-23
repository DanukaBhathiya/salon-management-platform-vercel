import { useNavigate } from 'react-router';
import { z } from 'zod';
import { useSession } from '../auth/session';
import { Form } from '../components/Form';
import { ButtonLink, Page } from '../components/ui';
import { createBusiness } from './api';

const schema = z.object({ name: z.string().trim().min(1, 'Enter the business name').max(120, 'Use at most 120 characters') });

export function NewBusinessPage() {
  const session = useSession();
  const navigate = useNavigate();

  if (!session.data?.emailVerified) {
    return (
      <Page title="Confirm your email first">
        <p>You can add a business once your email address is confirmed.</p>
        <ButtonLink to="/account">Go to your account</ButtonLink>
      </Page>
    );
  }
  return (
    <Page title="Add a business">
      <Form
        schema={schema}
        defaultValues={{ name: '' }}
        fields={[
          { name: 'name', label: 'Business name', hint: 'Customers will see this name.', autoComplete: 'organization' },
        ]}
        submitLabel="Add business"
        onSubmit={async ({ name }) => {
          const { id } = await createBusiness(name);
          // Brings the new membership into the session.
          await session.refetch();
          await navigate(`/manage/${id}`, { replace: true });
        }}
      />
    </Page>
  );
}
