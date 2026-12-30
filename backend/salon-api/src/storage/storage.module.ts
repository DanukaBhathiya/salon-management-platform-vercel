import { Global, Module } from '@nestjs/common';
import { StorageProvider } from './storage-provider.js';
import { SupabaseStorageProvider } from './supabase-storage.provider.js';

@Global()
@Module({ providers: [{ provide: StorageProvider, useClass: SupabaseStorageProvider }], exports: [StorageProvider] })
export class StorageModule {}
