import type { SupabaseClient } from '@supabase/supabase-js';
import { createMediaStorageAdapter } from '../utils/media-storage/index.js';
import { readResponseArrayBufferWithLimit } from '../utils/model-fetch.js';
import { fetchTrustedRemoteWithTimeout } from '../utils/safe-remote-url.js';

export const VIDEO_SIGNED_URL_EXPIRES_IN = 60 * 60 * 24;
const MAX_PROVIDER_VIDEO_BYTES = 256 * 1024 * 1024;

export function getGeneratedVideoBucket(): string {
  return process.env.GENERATED_VIDEO_BUCKET || 'user-generated-videos';
}

export function videoMediaMetadata(record: {
  storage_bucket: string | null;
  storage_path: string | null;
  metadata: Record<string, unknown> | null;
}) {
  return {
    storageBucket: record.storage_bucket,
    storagePath: record.storage_path,
    ...record.metadata
  };
}

function getVideoExtension(
  contentType: string | null,
  fallback: unknown
): string {
  if (contentType?.includes('webm')) return 'webm';
  if (contentType?.includes('quicktime')) return 'mov';
  if (fallback === 'webm') return 'webm';
  if (fallback === 'mov') return 'mov';
  return 'mp4';
}

export async function storeProviderVideo(
  sb: SupabaseClient,
  task: {
    id: string;
    user_id: string;
    request_payload: Record<string, unknown>;
  },
  videoUrl: string,
  options: { headers?: Record<string, string> } = {}
) {
  const response = await fetchTrustedRemoteWithTimeout(
    videoUrl,
    { headers: options.headers },
    30_000
  );
  if (!response.ok) {
    throw new Error(
      `Provider video download failed with status ${response.status}`
    );
  }

  const request = task.request_payload || {};
  const contentType =
    response.headers.get('content-type') ||
    (request.outputFormat === 'mov'
      ? 'video/quicktime'
      : request.outputFormat === 'webm'
        ? 'video/webm'
        : 'video/mp4');
  if (
    !contentType.toLowerCase().startsWith('video/') &&
    !contentType.toLowerCase().startsWith('application/octet-stream')
  ) {
    throw new Error(
      `Provider video returned unsupported content type: ${contentType}`
    );
  }
  const bytes = await readResponseArrayBufferWithLimit(
    response,
    MAX_PROVIDER_VIDEO_BYTES,
    { timeoutMs: 90_000, label: 'provider video download' }
  );
  const extension = getVideoExtension(contentType, request.outputFormat);
  const key = `${task.user_id}/${task.id}/${crypto.randomUUID()}.${extension}`;
  const storage = createMediaStorageAdapter({
    supabase: sb,
    defaultBucket: getGeneratedVideoBucket()
  });

  const record = await storage.putObject({
    key,
    body: bytes,
    contentType,
    cacheControl: '31536000',
    byteSize: bytes.byteLength
  });
  const signedUrl = await storage.signReadUrl({
    locator: {
      provider: record.provider,
      bucket: record.bucket,
      key: record.key
    },
    expiresIn: VIDEO_SIGNED_URL_EXPIRES_IN,
    fallbackUrl: record.publicUrl
  });
  if (!signedUrl) {
    await storage.deleteObjects([
      {
        provider: record.provider,
        bucket: record.bucket,
        key: record.key
      }
    ]);
    throw new Error('Video signed URL failed: empty URL');
  }

  return {
    record,
    signedUrl,
    byteSize: bytes.byteLength
  };
}
