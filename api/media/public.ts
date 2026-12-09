import { parseSingleByteRange } from '../utils/byte-range.js';
import { PUBLIC_MEDIA_PREFIX } from '../utils/media-storage/public-media.js';
import {
  getR2MediaBucketName,
  getRuntimeR2BucketBinding
} from '../utils/media-storage/r2-binding-storage.js';
import { createR2S3MediaStorageAdapter } from '../utils/media-storage/r2-s3-storage.js';

export const config = { runtime: 'edge' };

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const key = new URL(request.url).searchParams.get('key') || '';
  if (
    !key.startsWith(PUBLIC_MEDIA_PREFIX) ||
    key
      .split('/')
      .some(
        (part) => !part || part === '.' || part === '..' || part.includes('\\')
      )
  ) {
    return new Response(null, { status: 404 });
  }

  const headers = new Headers({
    'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=3600'
  });
  const bucket = getRuntimeR2BucketBinding();
  const rangeHeader = request.headers.get('Range');
  if (bucket) {
    const head = await bucket.head(key);
    if (!head) return new Response(null, { status: 404 });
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
    if (!object) return new Response(null, { status: 404 });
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
  if (request.method === 'HEAD') {
    return new Response(null, {
      status: (await r2?.hasObject?.(locator)) ? 200 : 404,
      headers
    });
  }
  const url = await r2?.signReadUrl({ locator, expiresIn: 3600 });
  if (!url) return new Response(null, { status: 404 });
  headers.set('Location', url);
  headers.set('Cache-Control', 'public, max-age=300');
  return new Response(null, { status: 302, headers });
}
