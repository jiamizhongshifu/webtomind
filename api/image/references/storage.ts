import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createMediaStorageAdapters,
  signMediaObject,
  type MediaObjectLocator
} from '../../utils/media-storage/index.js';

export interface ReferenceStorageRow {
  storage_bucket: string;
  storage_path: string;
  metadata?: { storageProvider?: unknown } | null;
}

export function referenceLocator(row: ReferenceStorageRow): MediaObjectLocator {
  return {
    provider: row.metadata?.storageProvider === 'r2' ? 'r2' : 'supabase',
    bucket: row.storage_bucket,
    key: row.storage_path
  };
}

export function signReferenceImage(
  supabase: SupabaseClient,
  row: ReferenceStorageRow,
  expiresIn: number
): Promise<string | null> {
  return signMediaObject(
    createMediaStorageAdapters({ supabase, defaultBucket: row.storage_bucket }),
    referenceLocator(row),
    expiresIn
  );
}
