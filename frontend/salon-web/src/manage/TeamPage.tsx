import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useSession } from '../auth/session';
import { Button, Checkbox, ConfirmButton, Field, FieldGroup, FormError, Page } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import type { TenantRole } from '../lib/api';
import { type Branch, type Member, ROLE_NAMES } from './api';
import { InvitationActions } from './InvitationActions';
import { Pager, QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

const NEEDS_BRANCH = 'Choose at least one branch';

export function TeamPage() {
  const { api } = useBusiness();
  const [page, setPage] = useState(1);
  const branches = useBusinessQuery(['all-branches'], api.allBranches);
  const members = useBusinessQuery(['members', page], () => api.members(page));
  const invitations = useBusinessQuery(['invitations'], api.invitations);

  return (
    <Page wide title="Access">
      <p>People who can sign in to this business. To give a staff member a login, open their staff details.</p>
      <QueryState query={branches}>
        {(options) => (
          <>
            <QueryState query={members}>
              {(data) => (
                <>
                  <ul className="divide-y divide-slate-300 border-y border-slate-300">
                    {data.items.map((member) => (
                      <li key={member.id} className="py-4">
                        <MemberRow member={member} branches={options} />
                      </li>
                    ))}
                  </ul>
                  <Pager {...data} onPage={setPage} />
                </>
              )}
            </QueryState>
            <section aria-labelledby="invitations" className="space-y-4">
              <h2 id="invitations" className="text-lg font-semibold text-slate-900">
                Invitations
              </h2>
              <QueryState query={invitations}>
                {(open) =>
                  open.length === 0 ? (
                    <p>No open invitations.</p>
                  ) : (
                    <ul className="divide-y divide-slate-300">
                      {open.map((invitation) => (
                        <li key={invitation.id} className="py-3">
                          <InvitationActions invitation={invitation} />
                        </li>
                      ))}
                    </ul>
                  )
                }
              </QueryState>
              <InviteManager branches={options} />
            </section>
          </>
        )}
      </QueryState>
    </Page>
  );
}

const describeAccess = ({ roles, allBranches, branchIds }: Member, branches: Branch[]) => {
  if (roles.includes('SALON_OWNER') || !roles.includes('SALON_MANAGER')) return null;
  if (allBranches) return 'All branches';
  return branches.filter((b) => branchIds.includes(b.id)).map((b) => b.name).join(', ') || 'No branches';
};

function MemberRow({ member, branches }: { member: Member; branches: Branch[] }) {
  const { api } = useBusiness();
  const session = useSession();
  const [editing, setEditing] = useState(false);
  // Changing your own access also changes what this app shows.
  const refresh = () => (session.data?.email === member.email ? session.refetch() : undefined);
  const remove = useBusinessMutation(() => api.removeMember(member.id), refresh);
  const access = describeAccess(member, branches);

  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium break-words text-slate-900">{member.fullName}</p>
        <p className="break-words">{member.email}</p>
        <p className="text-sm">{[member.roles.map((r) => ROLE_NAMES[r]).join(', '), access].filter(Boolean).join(' · ')}</p>
      </div>
      {editing ? (
        <AccessForm member={member} branches={branches} onDone={() => setEditing(false)} onSaved={refresh} />
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button secondary aria-label={`Change access for ${member.fullName}`} onClick={() => setEditing(true)}>
            Change access
          </Button>
          <ConfirmButton
            label="Remove access"
            name={`Remove access for ${member.fullName}`}
            question={`Stop ${member.fullName} from using this business?`}
            confirmLabel="Yes, remove access"
            disabled={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        </div>
      )}
      <FormError message={remove.error?.message} />
    </div>
  );
}

const accessSchema = z
  .object({ roles: z.array(z.string()).min(1, 'Choose at least one role'), allBranches: z.boolean(), branchIds: z.array(z.string()) })
  .refine((v) => v.allBranches || v.roles.includes('SALON_OWNER') || !v.roles.includes('SALON_MANAGER') || v.branchIds.length > 0, {
    path: ['branchIds'],
    message: NEEDS_BRANCH,
  });

function AccessForm({ member, branches, onDone, onSaved }: { member: Member; branches: Branch[]; onDone: () => void; onSaved: () => unknown }) {
  const { api } = useBusiness();
  const save = useBusinessMutation((v: z.infer<typeof accessSchema>) => api.saveMember(member.id, { ...v, roles: v.roles as TenantRole[] }), onSaved);
  const { form, formProps, formError, error, submitting } = useApiForm({
    schema: accessSchema,
    defaultValues: { roles: member.roles, allBranches: member.allBranches, branchIds: member.branchIds },
    onSubmit: async (values) => {
      await save.mutateAsync(values);
      onDone();
    },
  });
  const [roles, allBranches] = useWatch({ control: form.control, name: ['roles', 'allBranches'] });
  return (
    <form {...formProps} aria-label={`Access for ${member.fullName}`} className="space-y-4">
      <FormError message={formError} />
      <FieldGroup legend="Roles" error={error('roles')}>
        {(Object.keys(ROLE_NAMES) as TenantRole[]).map((role) => (
          <Checkbox key={role} label={ROLE_NAMES[role]} value={role} {...form.register('roles')} />
        ))}
      </FieldGroup>
      {roles.includes('SALON_MANAGER') && !roles.includes('SALON_OWNER') && (
        <FieldGroup legend="Branches they manage" error={error('branchIds')}>
          <Checkbox label="All branches" {...form.register('allBranches')} />
          {!allBranches && branches.map((b) => <Checkbox key={b.id} label={b.name} value={b.id} {...form.register('branchIds')} />)}
        </FieldGroup>
      )}
      <div className="flex gap-3">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Please wait…' : 'Save access'}
        </Button>
        <Button secondary onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const inviteSchema = z
  .object({ email: z.string().trim().pipe(z.email('Enter a valid email address')), allBranches: z.boolean(), branchIds: z.array(z.string()) })
  .refine((v) => v.allBranches || v.branchIds.length > 0, { path: ['branchIds'], message: NEEDS_BRANCH });
const NO_INVITE = { email: '', allBranches: false, branchIds: [] };

function InviteManager({ branches }: { branches: Branch[] }) {
  const { api } = useBusiness();
  const invite = useBusinessMutation(api.invite);
  const { form, formProps, formError, field, error, submitting } = useApiForm({
    schema: inviteSchema,
    defaultValues: NO_INVITE,
    onSubmit: async (values) => {
      await invite.mutateAsync({ ...values, role: 'SALON_MANAGER', employeeId: null });
      form.reset(NO_INVITE);
    },
  });
  const allBranches = useWatch({ control: form.control, name: 'allBranches' });
  return (
    <form {...formProps} aria-label="Invite a manager" className="space-y-4">
      <h3 className="font-semibold text-slate-900">Invite a manager</h3>
      <p>Managers can edit services, staff and schedules at their branches.</p>
      <FormError message={formError} />
      <Field label="Email" type="email" autoComplete="off" {...field('email')} />
      <FieldGroup legend="Branches they manage" error={error('branchIds')}>
        <Checkbox label="All branches" {...form.register('allBranches')} />
        {!allBranches && branches.map((b) => <Checkbox key={b.id} label={b.name} value={b.id} {...form.register('branchIds')} />)}
      </FieldGroup>
      <Button type="submit" secondary disabled={submitting}>
        {submitting ? 'Please wait…' : 'Send invitation'}
      </Button>
    </form>
  );
}
