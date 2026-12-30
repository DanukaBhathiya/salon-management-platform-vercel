import { Button, ConfirmButton, FormError } from '../components/ui';
import { type Invitation, ROLE_NAMES } from './api';
import { useBusiness, useBusinessMutation } from './useBusiness';

export function InvitationActions({ invitation }: { invitation: Invitation }) {
  const { api } = useBusiness();
  const resend = useBusinessMutation(() => api.resendInvitation(invitation.id));
  const cancel = useBusinessMutation(() => api.cancelInvitation(invitation.id));
  const expires = new Date(invitation.expiresAt);
  const day = expires.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <div className="space-y-3">
      <p className="break-words">
        {invitation.email} · {ROLE_NAMES[invitation.role]} · {expires > new Date() ? `Invited, valid until ${day}` : `Expired on ${day}`}
      </p>
      <FormError message={(resend.error ?? cancel.error)?.message} />
      <div className="flex flex-wrap items-center gap-3">
        <Button secondary aria-label={`Send again to ${invitation.email}`} disabled={resend.isPending} onClick={() => resend.mutate()}>
          Send again
        </Button>
        <ConfirmButton
          label="Cancel invitation"
          question={`Cancel the invitation for ${invitation.email}?`}
          confirmLabel="Yes, cancel it"
          disabled={cancel.isPending}
          onConfirm={() => cancel.mutate()}
        />
        <span role="status">{resend.isSuccess && 'Sent'}</span>
      </div>
    </div>
  );
}
