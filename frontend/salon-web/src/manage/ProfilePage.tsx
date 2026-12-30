import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { useSession } from '../auth/session';
import { Button, Checkbox, Field, FieldGroup, FormError, Page, Select, TextArea } from '../components/ui';
import { useApiForm } from '../components/useApiForm';
import { fetchCategories } from '../booking/api';
import { canManage, type SalonProfile, type Tenant } from './api';
import { SalonImages } from './SalonImages';
import { QueryState } from './QueryState';
import { useBusiness, useBusinessMutation, useBusinessQuery } from './useBusiness';

const profileSchema = z.object({
  name: z.string().trim().min(1, 'Enter the business name').max(120, 'Use at most 120 characters'),
  slug: z
    .string()
    .trim()
    .min(3, 'Use at least 3 characters')
    .max(60, 'Use at most 60 characters')
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use small letters, numbers and single hyphens'),
  description: z.string().trim().max(2000, 'Use at most 2000 characters'),
  phone: z.string().trim(),
  email: z.union([z.literal(''), z.email('Enter a valid email address')], 'Enter a valid email address'),
  categories: z.array(z.string()),
});

const settingsSchema = z.object({
  timezone: z.string(),
  currency: z.string().trim().length(3, 'Use a three-letter code such as LKR'),
});

export function ProfilePage() {
  const { api } = useBusiness();
  const profile = useBusinessQuery(['profile'], api.profile);
  const tenant = useBusinessQuery(['tenant'], api.tenant);
  const categories = useQuery({ queryKey: ['salon-categories'], queryFn: fetchCategories, staleTime: Infinity });

  return (
    <Page wide title="Profile">
      <QueryState query={profile}>
        {(data) => <SalonImages profile={data} />}
      </QueryState>
      <QueryState query={profile}>
        {(data) => <QueryState query={categories}>{(list) => <ProfileForm profile={data} categories={list} />}</QueryState>}
      </QueryState>
      <QueryState query={tenant}>{(data) => <SettingsForm tenant={data} />}</QueryState>
    </Page>
  );
}

function ProfileForm({ profile, categories }: { profile: SalonProfile; categories: { code: string; name: string }[] }) {
  const { api, roles } = useBusiness();
  const session = useSession();
  const [saved, setSaved] = useState(false);
  // The name also appears in the header and on the account page.
  const update = useBusinessMutation(api.updateProfile, () => session.refetch());
  const { form, formProps, formError, field, error, submitting } = useApiForm({
    schema: profileSchema,
    defaultValues: {
      name: profile.name,
      slug: profile.slug,
      description: profile.description ?? '',
      phone: profile.phone ?? '',
      email: profile.email ?? '',
      categories: profile.categories,
    },
    onSubmit: async (values) => {
      setSaved(false);
      await update.mutateAsync(values);
      setSaved(true);
    },
  });

  return (
    <form {...formProps} aria-label="Profile">
      <fieldset disabled={!canManage(roles, 'business')} className="space-y-5">
        <FormError message={formError} />
        <Field label="Business name" autoComplete="organization" {...field('name')} />
        <Field
          label="Web address"
          hint={
            profile.publishedAt
              ? 'Your profile is published. Changing this breaks links people already have.'
              : 'The last part of your public page address, such as glow-colombo.'
          }
          autoCapitalize="none"
          spellCheck={false}
          {...field('slug')}
        />
        <TextArea label="Description" {...field('description')} />
        <FieldGroup legend="Salon categories" error={error('categories')}>
          <div className="mt-1 grid sm:grid-cols-2">
            {categories.map(({ code, name }) => (
              <Checkbox key={code} label={name} value={code} {...form.register('categories')} />
            ))}
          </div>
        </FieldGroup>
        <Field label="Public phone number" type="tel" hint="Customers will see this." {...field('phone')} />
        <Field label="Public email (optional)" type="email" hint="Customers will see this." {...field('email')} />
        <SaveBar submitting={submitting} saved={saved} label="Save profile" />
      </fieldset>
    </form>
  );
}

function SettingsForm({ tenant }: { tenant: Tenant }) {
  const { api, roles } = useBusiness();
  const [saved, setSaved] = useState(false);
  const update = useBusinessMutation(api.updateTenant);
  const { formProps, formError, field, submitting } = useApiForm({
    schema: settingsSchema,
    defaultValues: { timezone: tenant.timezone, currency: tenant.currency },
    onSubmit: async ({ timezone, currency }) => {
      setSaved(false);
      await update.mutateAsync({ timezone, currency: currency.toUpperCase() });
      setSaved(true);
    },
  });
  // Some browsers leave out the saved zone's exact name.
  const zones = [...new Set([tenant.timezone, ...Intl.supportedValuesOf('timeZone')])].sort();

  return (
    <form {...formProps} aria-labelledby="settings" className="border-t border-slate-300 pt-6">
      <fieldset disabled={!canManage(roles, 'business')} className="space-y-5">
        <h2 id="settings" className="text-lg font-semibold text-slate-900">
          Time zone and currency
        </h2>
        <FormError message={formError} />
        <Select label="Time zone" hint="Opening hours use this time zone." {...field('timezone')}>
          {zones.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </Select>
        <Field label="Currency" hint="Cannot change once you have added services." maxLength={3} {...field('currency')} />
        <SaveBar submitting={submitting} saved={saved} label="Save settings" />
      </fieldset>
    </form>
  );
}

function SaveBar({ submitting, saved, label }: { submitting: boolean; saved: boolean; label: string }) {
  return (
    <div className="flex items-center gap-4">
      <Button type="submit" disabled={submitting}>
        {submitting ? 'Please wait…' : label}
      </Button>
      <span role="status" className="text-green-800">
        {saved && !submitting && 'Saved'}
      </span>
    </div>
  );
}
