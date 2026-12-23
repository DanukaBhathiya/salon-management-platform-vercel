import { useState } from 'react';
import { Link } from 'react-router';
import { forgotPasswordSchema } from '../auth/schemas';
import { Form } from '../components/Form';
import { linkClass, Page } from '../components/ui';
import { forgotPassword } from '../lib/api';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <Page title="Check your email">
        <p role="status">If that address has an account, we have sent a link to reset the password.</p>
        <Link to="/login" className={linkClass}>
          Back to sign in
        </Link>
      </Page>
    );
  }
  return (
    <Page title="Reset your password">
      <p>Enter your email address and we will send you a link.</p>
      <Form
        schema={forgotPasswordSchema}
        defaultValues={{ email: '' }}
        fields={[{ name: 'email', label: 'Email', type: 'email', autoComplete: 'username' }]}
        submitLabel="Send link"
        onSubmit={async (values) => {
          await forgotPassword(values);
          setSent(true);
        }}
      />
    </Page>
  );
}
