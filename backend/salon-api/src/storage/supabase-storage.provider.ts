import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BaseEnv } from '../config/env.js';
import { StorageProvider } from './storage-provider.js';

const TIMEOUT_MS = 20_000;

/** New Supabase keys go in `apikey`. The older kind is a JWT and is also a bearer token. */
export const supabaseHeaders = (key: string): Record<string, string> => ({
  apikey: key,
  ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
});

/** Uses the Supabase Storage HTTP API. */
@Injectable()
export class SupabaseStorageProvider extends StorageProvider {
  private readonly url: string;
  private readonly browserUrl: string;
  private readonly headers: Record<string, string>;
  private readonly buckets: { uploads: string; public: string };

  constructor(config: ConfigService<BaseEnv, true>) {
    super();
    this.url = config.get<string>('STORAGE_URL');
    this.browserUrl = config.get<string | undefined>('STORAGE_BROWSER_URL') ?? this.url;
    this.headers = supabaseHeaders(config.get<string>('STORAGE_SECRET_KEY'));
    this.buckets = {
      uploads: config.get<string>('STORAGE_PRIVATE_BUCKET'),
      public: config.get<string>('STORAGE_PUBLIC_BUCKET'),
    };
  }

  async createUploadUrl(key: string): Promise<string> {
    const response = await this.request('POST', `/object/upload/sign/${this.buckets.uploads}/${key}`, '{}');
    await this.assertOk(response, 'sign an upload');
    return `${this.browserUrl}${((await response.json()) as { url: string }).url}`;
  }

  async readUpload(key: string): Promise<Buffer | null> {
    const response = await this.request('GET', `/object/${this.buckets.uploads}/${key}`);
    if (await this.isError(response, 'NoSuchKey')) return null;
    await this.assertOk(response, 'read an upload');
    return Buffer.from(await response.arrayBuffer());
  }

  async publish(key: string, content: Buffer, contentType: string): Promise<void> {
    const response = await this.request('POST', `/object/${this.buckets.public}/${key}`, new Uint8Array(content), {
      'Content-Type': contentType,
      'Cache-Control': 'max-age=86400',
    });
    // A repeated request already published this file. Its key is never reused.
    if (await this.isError(response, 'KeyAlreadyExists')) return;
    await this.assertOk(response, 'publish a file');
  }

  async remove(area: 'uploads' | 'public', keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    const response = await this.request('DELETE', `/object/${this.buckets[area]}`, JSON.stringify({ prefixes: keys }));
    await this.assertOk(response, 'remove files');
  }

  publicUrl(key: string): string {
    return `${this.browserUrl}/object/public/${this.buckets.public}/${key}`;
  }

  private request(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
    return fetch(`${this.url}${path}`, {
      method,
      body,
      headers: { ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...headers, ...this.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  private async isError(response: Response, code: string): Promise<boolean> {
    if (response.ok) return false;
    const body = (await response.clone().json().catch(() => null)) as { code?: string } | null;
    return body?.code === code;
  }

  private async assertOk(response: Response, action: string): Promise<void> {
    if (response.ok) return;
    const body = (await response.json().catch(() => null)) as { code?: string } | null;
    // Without the address, which can hold an upload token.
    throw new Error(`Storage could not ${action}: HTTP ${response.status} ${body?.code ?? ''}`.trim());
  }
}
