/** Same-origin route that serves allowlisted public media from R2. */
export const PUBLIC_MEDIA_ROUTE = '/api/media/public';

/** R2 key prefix for objects copied from Supabase Storage. */
export const MIGRATED_MEDIA_PREFIX = 'supabase-migrated/';

/**
 * Buckets that were already publicly readable on Supabase.
 * Only these may be exposed through the same-origin public media route
 * under the migrated prefix. Private buckets stay signed-only.
 */
export const MIGRATED_PUBLIC_MEDIA_BUCKETS = new Set(['generated-images']);

const SUPABASE_PUBLIC_OBJECT_MARKERS = [
  '/storage/v1/object/public/',
  '/storage/v1/render/image/public/'
] as const;

function isSafeStorageKey(key: string): boolean {
  return (
    Boolean(key) &&
    !key
      .split('/')
      .some(
        (part) => !part || part === '.' || part === '..' || part.includes('\\')
      )
  );
}

export function buildMigratedPublicMediaKey(
  bucket: string,
  path: string
): string | null {
  const normalizedBucket = bucket.trim();
  const normalizedPath = path.replace(/^\/+/, '').trim();
  if (
    !MIGRATED_PUBLIC_MEDIA_BUCKETS.has(normalizedBucket) ||
    !normalizedPath ||
    !isSafeStorageKey(normalizedPath)
  ) {
    return null;
  }
  return `${MIGRATED_MEDIA_PREFIX}${normalizedBucket}/${normalizedPath}`;
}

export const DEFAULT_PUBLIC_MEDIA_ORIGIN = 'https://webtomind.com';

export function buildMigratedPublicMediaRoute(
  bucket: string,
  path: string,
  origin: string | null = DEFAULT_PUBLIC_MEDIA_ORIGIN
): string | null {
  const key = buildMigratedPublicMediaKey(bucket, path);
  if (!key) return null;
  const route = `${PUBLIC_MEDIA_ROUTE}?key=${encodeURIComponent(key)}`;
  if (!origin) return route;
  return new URL(route, origin).toString();
}

export function isAllowlistedMigratedPublicMediaKey(key: string): boolean {
  if (!key.startsWith(MIGRATED_MEDIA_PREFIX) || !isSafeStorageKey(key)) {
    return false;
  }
  const rest = key.slice(MIGRATED_MEDIA_PREFIX.length);
  const separator = rest.indexOf('/');
  if (separator <= 0 || separator === rest.length - 1) return false;
  const bucket = rest.slice(0, separator);
  return MIGRATED_PUBLIC_MEDIA_BUCKETS.has(bucket);
}

export function parseMigratedPublicMediaKey(
  key: string
): { bucket: string; path: string } | null {
  if (!isAllowlistedMigratedPublicMediaKey(key)) return null;
  const rest = key.slice(MIGRATED_MEDIA_PREFIX.length);
  const separator = rest.indexOf('/');
  return {
    bucket: rest.slice(0, separator),
    path: rest.slice(separator + 1)
  };
}

/**
 * Rewrite an allowlisted Supabase public (or render/public) URL to the
 * same-origin migrated public media route. Returns null for signed URLs,
 * private buckets, or non-Supabase URLs.
 */
export function rewriteAllowlistedSupabasePublicMediaUrl(
  value: string
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed.replace(/&amp;/g, '&'));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const marker = SUPABASE_PUBLIC_OBJECT_MARKERS.find((item) =>
      url.pathname.includes(item)
    );
    if (!marker) return null;
    const markerIndex = url.pathname.indexOf(marker);
    const bucketAndPath = url.pathname.slice(markerIndex + marker.length);
    const separator = bucketAndPath.indexOf('/');
    if (separator <= 0 || separator === bucketAndPath.length - 1) return null;
    const bucket = decodeURIComponent(bucketAndPath.slice(0, separator));
    const path = bucketAndPath
      .slice(separator + 1)
      .split('/')
      .map(decodeURIComponent)
      .join('/');
    return buildMigratedPublicMediaRoute(bucket, path, DEFAULT_PUBLIC_MEDIA_ORIGIN);
  } catch {
    return null;
  }
}
