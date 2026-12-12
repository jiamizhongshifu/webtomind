import type { SupabaseClient } from '@supabase/supabase-js';
import { createMediaStorageAdapter } from './index.js';
import type { MediaObjectRecord, PutMediaObjectInput } from './types.js';
import {
  PUBLIC_MEDIA_ROUTE,
  MIGRATED_MEDIA_PREFIX,
  MIGRATED_PUBLIC_MEDIA_BUCKETS,
  buildMigratedPublicMediaKey,
  buildMigratedPublicMediaRoute,
  isAllowlistedMigratedPublicMediaKey,
  parseMigratedPublicMediaKey,
  rewriteAllowlistedSupabasePublicMediaUrl
} from '../../../src/shared/migrated-public-media.js';

export const PUBLIC_MEDIA_PREFIX = 'public-media/';
export {
  PUBLIC_MEDIA_ROUTE,
  MIGRATED_MEDIA_PREFIX,
  MIGRATED_PUBLIC_MEDIA_BUCKETS,
  buildMigratedPublicMediaKey,
  buildMigratedPublicMediaRoute,
  isAllowlistedMigratedPublicMediaKey,
  parseMigratedPublicMediaKey,
  rewriteAllowlistedSupabasePublicMediaUrl
};

function isSafeKeyPart(key: string): boolean {
  return !key
    .split('/')
    .some(
      (part) => !part || part === '.' || part === '..' || part.includes('\\')
    );
}

/** Keys allowed on the unauthenticated public media route. */
export function isAllowedPublicMediaKey(key: string): boolean {
  if (!key || !isSafeKeyPart(key)) return false;
  if (key.startsWith(PUBLIC_MEDIA_PREFIX)) return true;
  return isAllowlistedMigratedPublicMediaKey(key);
}

export function buildSupabasePublicObjectUrl(
  bucket: string,
  path: string,
  supabaseUrl = typeof process !== 'undefined' ? process.env.SUPABASE_URL || '' : ''
): string | null {
  const base = supabaseUrl.trim().replace(/\/+$/, '');
  if (!base || !bucket || !path || !isSafeKeyPart(path)) return null;
  const encodedPath = path
    .replace(/^\/+/, '')
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `${base}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
}

export async function putPublicMedia(
  supabase: SupabaseClient,
  defaultBucket: string,
  input: PutMediaObjectInput,
  origin = process.env.PUBLIC_SITE_URL || 'https://webtomind.com'
): Promise<{ record: MediaObjectRecord; url: string }> {
  const storage = createMediaStorageAdapter({ supabase, defaultBucket });
  const record = await storage.putObject({
    ...input,
    key:
      storage.provider === 'r2'
        ? `${PUBLIC_MEDIA_PREFIX}${defaultBucket}/${input.key}`
        : input.key
  });
  if (record.provider === 'supabase') {
    const { data } = supabase.storage
      .from(record.bucket)
      .getPublicUrl(record.key);
    return { record, url: data.publicUrl };
  }
  const url = new URL(PUBLIC_MEDIA_ROUTE, origin);
  url.searchParams.set('key', record.key);
  return { record, url: url.toString() };
}
