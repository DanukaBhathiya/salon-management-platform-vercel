import { existsSync } from 'node:fs';
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '../media/image.js';
import { supabaseHeaders } from './supabase-storage.provider.js';

type Settings = Record<'STORAGE_URL' | 'STORAGE_SECRET_KEY' | 'STORAGE_PUBLIC_BUCKET' | 'STORAGE_PRIVATE_BUCKET', string>;

/** Creates both buckets, or updates their limits. Safe to run again. */
export async function setupBuckets(env: Settings): Promise<void> {
  const send = (method: string, path: string, body: object) =>
    fetch(`${env.STORAGE_URL}${path}`, {
      method,
      headers: { ...supabaseHeaders(env.STORAGE_SECRET_KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const buckets = [
    { id: env.STORAGE_PRIVATE_BUCKET, public: false, allowed_mime_types: IMAGE_TYPES },
    // Only the server writes here, and only in this format.
    { id: env.STORAGE_PUBLIC_BUCKET, public: true, allowed_mime_types: ['image/webp'] },
  ];
  for (const bucket of buckets) {
    const settings = { ...bucket, name: bucket.id, file_size_limit: MAX_IMAGE_BYTES };
    let response = await send('POST', '/bucket', settings);
    if (!response.ok) response = await send('PUT', `/bucket/${bucket.id}`, settings);
    if (!response.ok) throw new Error(`Could not set up bucket "${bucket.id}": HTTP ${response.status} ${await response.text()}`);
  }
}

if (import.meta.main) {
  // Local development keeps one .env at the repository root.
  const envFile = '../../.env';
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const names = ['STORAGE_URL', 'STORAGE_SECRET_KEY', 'STORAGE_PUBLIC_BUCKET', 'STORAGE_PRIVATE_BUCKET'] as const;
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Missing settings: ${missing.join(', ')}`);
  await setupBuckets(process.env as unknown as Settings);
  console.log('Storage buckets are ready.');
}
