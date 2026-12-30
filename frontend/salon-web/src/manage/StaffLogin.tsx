import { z } from 'zod';
import { Button, Field, FormError } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { type Employee, ROLE_NAMES } from './api';
import { InvitationActions } from './InvitationActions';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

const schema = z.object({ email: z.string().trim().pipe(z.email('Enter a valid email address')) });

/** Lets an owner give this person a login that shows only their own schedule. */
export function StaffLogin({ employee }: { employee: Employee }) {
  const { api } = useBusiness();
  const invitations = useBusinessQuery(['invitations'], api.invitations);

  return (
    <section aria-labelledby="login" className="space-y-3 border-t border-slate-300 pt-6">
      <h2 id="login" className="text-lg font-semibold text-slate-900">
        Login
      </h2>
      {employee.account ? (
        <p className="break-words">
          {employee.account.email} ({employee.account.roles.map((r) => ROLE_NAMES[r]).join(', ')})
        </p>
      ) : (
        <QueryState query={invitations}>
          {(open) => {
            const invitation = open.find((i) => i.employeeId === employee.id);
            return invitation ? <InvitationActions invitation={invitation} /> : <InviteStaff employeeId={employee.id} />;
          }}
        </QueryState>
      )}
    </section>
  );
}

function InviteStaff({ employeeId }: { employeeId: string }) {
  const { api } = useBusiness();
  const invite = useBusinessMutation(api.invite);
  const { formProps, formError, field, submitting } = useApiForm({
    schema,
    defaultValues: { email: '' },
    onSubmit: ({ email }) => invite.mutateAsync({ email, role: 'EMPLOYEE', employeeId, allBranches: false, branchIds: [] }),
  });
  return (
    <form {...formProps} aria-label="Invite to sign in" className="space-y-3">
      <p>Optional. They can sign in and see their own schedule.</p>
      <FormError message={formError} />
      <Field label="Email" type="email" autoComplete="off" {...field('email')} />
      <Button type="submit" secondary disabled={submitting}>
        {submitting ? 'Please wait…' : 'Send invitation'}
      </Button>
    </form>
  );
}
