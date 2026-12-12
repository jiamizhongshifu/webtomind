import { parseSingleByteRange } from '../utils/byte-range.js';
import {
  PUBLIC_MEDIA_PREFIX,
  buildSupabasePublicObjectUrl,
  isAllowedPublicMediaKey,
  parseMigratedPublicMediaKey
} from '../utils/media-storage/public-media.js';
import {
  getR2MediaBucketName,
  getRuntimeR2BucketBinding
} from '../utils/media-storage/r2-binding-storage.js';
import { createR2S3MediaStorageAdapter } from '../utils/media-storage/r2-s3-storage.js';

export const config = { runtime: 'edge' };

function publicResponseHeaders(): Headers {
  return new Headers({
    'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=3600'
  });
}

async function fallbackMigratedPublicMedia(
  request: Request,
  key: string
): Promise<Response | null> {
  const migrated = parseMigratedPublicMediaKey(key);
  if (!migrated) return null;
  const upstreamUrl = buildSupabasePublicObjectUrl(
    migrated.bucket,
    migrated.path
  );
  if (!upstreamUrl) return null;

  const upstream = await fetch(upstreamUrl, {
    method: request.method,
    headers: {
      accept:
        request.headers.get('accept') || 'image/avif,image/webp,image/*,*/*',
      ...(request.headers.get('range')
        ? { Range: request.headers.get('range') as string }
        : {})
    }
  });
  if (!upstream.ok && upstream.status !== 206) return null;

  const headers = publicResponseHeaders();
  headers.set(
    'Content-Type',
    upstream.headers.get('content-type') || 'application/octet-stream'
  );
  headers.set('X-Public-Media-Source', 'supabase-fallback');
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) headers.set('Content-Length', contentLength);
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) headers.set('Content-Range', contentRange);
  const acceptRanges = upstream.headers.get('accept-ranges');
  if (acceptRanges) headers.set('Accept-Ranges', acceptRanges);
  const etag = upstream.headers.get('etag');
  if (etag) headers.set('ETag', etag);
  const lastModified = upstream.headers.get('last-modified');
  if (lastModified) headers.set('Last-Modified', lastModified);

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers
  });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const key = new URL(request.url).searchParams.get('key') || '';
  if (!isAllowedPublicMediaKey(key)) {
    return new Response(null, { status: 404 });
  }

  const headers = publicResponseHeaders();
  const bucket = getRuntimeR2BucketBinding();
  const rangeHeader = request.headers.get('Range');
  if (bucket) {
    const head = await bucket.head(key);
    if (!head) {
      return (
        (await fallbackMigratedPublicMedia(request, key)) ||
        new Response(null, { status: 404 })
      );
    }
    const size = head.size ?? 0;
    const range = parseSingleByteRange(rangeHeader, size);
    if (rangeHeader && !range) {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${size}` }
      });
    }

    headers.set(
      'Content-Type',
      head.httpMetadata?.contentType || 'application/octet-stream'
    );
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Content-Length', String(range?.length ?? size));
    headers.set(
      'X-Public-Media-Source',
      key.startsWith(PUBLIC_MEDIA_PREFIX) ? 'r2-public-media' : 'r2-migrated'
    );
    if (range) {
      headers.set(
        'Content-Range',
        `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`
      );
    }
    if (request.method === 'HEAD') {
      return new Response(null, { status: range ? 206 : 200, headers });
    }
    const object = await bucket.get(key, range ? { range } : undefined);
    if (!object) {
      return (
        (await fallbackMigratedPublicMedia(request, key)) ||
        new Response(null, { status: 404 })
      );
    }
    return new Response(object.body || (await object.arrayBuffer()), {
      status: range ? 206 : 200,
      headers
    });
  }

  const r2 = createR2S3MediaStorageAdapter();
  const locator = {
    provider: 'r2' as const,
    bucket: getR2MediaBucketName(),
    key
  };
  const exists = Boolean(await r2?.hasObject?.(locator));
  if (request.method === 'HEAD') {
    if (exists) return new Response(null, { status: 200, headers });
    return (
      (await fallbackMigratedPublicMedia(request, key)) ||
      new Response(null, { status: 404 })
    );
  }
  if (exists) {
    const url = await r2?.signReadUrl({ locator, expiresIn: 3600 });
    if (url) {
      headers.set('Location', url);
      headers.set('Cache-Control', 'public, max-age=300');
      headers.set(
        'X-Public-Media-Source',
        key.startsWith(PUBLIC_MEDIA_PREFIX) ? 'r2-public-media' : 'r2-migrated'
      );
      return new Response(null, { status: 302, headers });
    }
  }
  return (
    (await fallbackMigratedPublicMedia(request, key)) ||
    new Response(null, { status: 404 })
  );
}
