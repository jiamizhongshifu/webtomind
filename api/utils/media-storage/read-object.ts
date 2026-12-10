import { getR2MediaBucketName } from './r2-binding-storage.js';
import type {
  MediaObjectLocator,
  MediaStorageAdapter,
  MediaStorageProvider
} from './types.js';

export const MIGRATED_MEDIA_PREFIX = 'supabase-migrated/';

export type MediaStorageAdapters = Record<
  MediaStorageProvider,
  MediaStorageAdapter | null
>;

export function parseSupabaseObjectUrl(
  value: string
): MediaObjectLocator | null {
  try {
    const url = new URL(value.replace(/&amp;/g, '&').trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const match =
      /^\/storage\/v1\/(?:object|render\/image)\/(?:sign|public)\/([^/]+)\/(.+)$/.exec(
        url.pathname
      );
    if (!match) return null;
    const bucket = decodeURIComponent(match[1]);
    const key = match[2].split('/').map(decodeURIComponent).join('/');
    if (
      !bucket ||
      bucket.includes('/') ||
      !key ||
      key.split('/').some((part) => !part || part === '.' || part === '..')
    )
      return null;
    return { provider: 'supabase', bucket, key };
  } catch {
    return null;
  }
}

export function parseMigratedMediaLocator(
  locator: MediaObjectLocator
): MediaObjectLocator | null {
  if (locator.provider !== 'r2' || !locator.key.startsWith(MIGRATED_MEDIA_PREFIX))
    return null;
  const path = locator.key.slice(MIGRATED_MEDIA_PREFIX.length);
  const separator = path.indexOf('/');
  if (separator <= 0 || separator === path.length - 1) return null;
  return {
    provider: 'supabase',
    bucket: path.slice(0, separator),
    key: path.slice(separator + 1)
  };
}

function readCandidates(
  locator: MediaObjectLocator,
  legacyLocator?: MediaObjectLocator | null
): MediaObjectLocator[] {
  const legacy =
    locator.provider === 'supabase'
      ? locator
      : legacyLocator || parseMigratedMediaLocator(locator);
  const candidates = locator.provider === 'r2' ? [locator] : [];
  if (legacy?.provider === 'supabase') {
    const migratedKey = `${MIGRATED_MEDIA_PREFIX}${legacy.bucket}/${legacy.key}`;
    if (locator.provider !== 'r2' || locator.key !== migratedKey) {
      candidates.push({
        provider: 'r2',
        bucket: getR2MediaBucketName(),
        key: migratedKey
      });
    }
    candidates.push(legacy);
  }
  return candidates;
}

async function readObject<T>(
  adapters: MediaStorageAdapters,
  locator: MediaObjectLocator,
  legacyLocator: MediaObjectLocator | null | undefined,
  read: (
    adapter: MediaStorageAdapter,
    candidate: MediaObjectLocator
  ) => Promise<T | null>
): Promise<T | null> {
  for (const candidate of readCandidates(locator, legacyLocator)) {
    const adapter = adapters[candidate.provider];
    if (!adapter) continue;
    try {
      const result = await read(adapter, candidate);
      if (result !== null) return result;
    } catch (error) {
      console.warn('[MediaStorage] read failed:', {
        provider: candidate.provider,
        error: error instanceof Error ? error.name : 'unknown'
      });
    }
  }
  return null;
}

export function downloadMediaObject(
  adapters: MediaStorageAdapters,
  locator: MediaObjectLocator,
  legacyLocator?: MediaObjectLocator | null
): Promise<ArrayBuffer | null> {
  return readObject(adapters, locator, legacyLocator, (adapter, candidate) =>
    adapter.downloadObject(candidate)
  );
}

export function signMediaObject(
  adapters: MediaStorageAdapters,
  locator: MediaObjectLocator,
  expiresIn: number,
  options: {
    legacyLocator?: MediaObjectLocator | null;
    fallbackUrl?: string | null;
  } = {}
): Promise<string | null> {
  return readObject(
    adapters,
    locator,
    options.legacyLocator,
    async (adapter, candidate) => {
      // Presigning alone can succeed for keys that were never copied.
      if (
        candidate.provider === 'r2' &&
        adapter.hasObject &&
        !(await adapter.hasObject(candidate))
      )
        return null;
      return adapter.signReadUrl({ locator: candidate, expiresIn });
    }
  ).then((url) => url || options.fallbackUrl || null);
}
