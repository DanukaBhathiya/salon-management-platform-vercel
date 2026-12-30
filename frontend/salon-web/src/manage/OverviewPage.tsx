import { Link } from 'react-router';
import { Button, ConfirmButton, FormError, linkClass, Page } from '../components/ui';
import { canManage, type OnboardingStep } from './api';
import { Dashboard } from './Dashboard';
import { PlanNotice } from './PlanPage';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

const STEPS: Record<OnboardingStep, [label: string, path: string]> = {
  PROFILE: ['Add a description and phone number', 'profile'],
  CATEGORY: ['Choose a salon category', 'profile'],
  BRANCH: ['Add an active branch with opening hours', 'branches'],
  SERVICE: ['Add a public service at that branch', 'services'],
  STAFF: ['Add someone who offers it, with working hours', 'staff'],
};

export function OverviewPage() {
  const { api, roles } = useBusiness();
  const profile = useBusinessQuery(['profile'], api.profile);
  const publish = useBusinessMutation(api.setPublished);

  return (
    <Page wide title="Overview">
      {canManage(roles, 'business') && <PlanNotice />}
      {canManage(roles, 'staff') && <Dashboard />}
      <QueryState query={profile}>
        {({ onboarding, publishedAt }) => {
          const ready = onboarding.every((s) => s.done);
          return (
            <>
              <p>
                Your profile is{' '}
                <strong className="text-slate-900">{publishedAt ? 'published' : 'not published'}</strong>.
                {publishedAt && ' Customers can find it and book.'}
              </p>
              <section aria-labelledby="setup">
                <h2 id="setup" className="font-semibold text-slate-900">
                  Setup
                </h2>
                <ul className="mt-2 divide-y divide-slate-300">
                  {onboarding.map(({ step, done }) => (
                    <li key={step} className="flex min-h-11 items-center justify-between gap-4 py-2">
                      <Link to={STEPS[step][1]} className={linkClass}>
                        {STEPS[step][0]}
                      </Link>
                      <span className={`shrink-0 text-sm ${done ? 'text-green-800' : 'text-slate-700'}`}>
                        {done ? '✓ Done' : 'To do'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <FormError message={publish.error?.message} />
              {canManage(roles, 'business') &&
                (publishedAt ? (
                  <ConfirmButton
                    label="Unpublish"
                    question="Hide your profile from customers?"
                    confirmLabel="Yes, unpublish"
                    disabled={publish.isPending}
                    onConfirm={() => publish.mutate(false)}
                  />
                ) : (
                  <>
                    <Button disabled={!ready || publish.isPending} onClick={() => publish.mutate(true)}>
                      Publish profile
                    </Button>
                    {!ready && <p>Finish every setup step to publish.</p>}
                  </>
                ))}
            </>
          );
        }}
      </QueryState>
    </Page>
  );
}
