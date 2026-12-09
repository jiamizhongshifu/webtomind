import type { SupabaseClient } from '@supabase/supabase-js';
import { createMediaStorageAdapter } from './index.js';
import type { MediaObjectRecord, PutMediaObjectInput } from './types.js';

export const PUBLIC_MEDIA_ROUTE = '/api/media/public';
export const PUBLIC_MEDIA_PREFIX = 'public-media/';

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
