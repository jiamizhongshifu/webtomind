import {
  getCorsHeadersForRequest,
  getSupabaseAdmin,
  getUserIdFromRequest
} from '../../utils/auth.js';
import {
  AUDIO_REFERENCE_MIME_TYPES,
  VIDEO_REFERENCE_MEDIA_LIMITS,
  VIDEO_REFERENCE_MIME_TYPES
} from '../../../src/shared/video-reference-media-rules.js';
import {
  createMediaStorageAdapter,
  createMediaStorageAdapters,
  getMediaStorageProviderPreference,
  signMediaObject
} from '../../utils/media-storage/index.js';
import {
  getR2MediaBucketName,
  getRuntimeR2BucketBinding
} from '../../utils/media-storage/r2-binding-storage.js';

export const config = { runtime: 'edge' };

const SIGNED_URL_EXPIRES_IN_SECONDS = 60 * 60 * 24;
const VIDEO_MIME_TYPES = new Set<string>(VIDEO_REFERENCE_MIME_TYPES);
const AUDIO_MIME_TYPES = new Set<string>(AUDIO_REFERENCE_MIME_TYPES);

type ReferenceMediaType = 'video' | 'audio';

function jsonResponse(
  data: unknown,
  corsHeaders: Record<string, string>,
  status = 200
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders }
  });
}

function getReferenceBucket(): string {
  return (
    process.env.VIDEO_REFERENCE_BUCKET ||
    process.env.GENERATED_VIDEO_BUCKET ||
    'user-generated-videos'
  );
}

function getExtension(mediaType: ReferenceMediaType, mimeType: string): string {
  if (mediaType === 'video') {
    return mimeType === 'video/quicktime' ? 'mov' : 'mp4';
  }
  return mimeType.includes('wav') ? 'wav' : 'mp3';
}

function getUserPathPrefix(userId: string): string {
  return `video-references/${userId}/`;
}

function createReferencePath(
  userId: string,
  mediaType: ReferenceMediaType,
  mimeType: string
): string {
  const month = new Date().toISOString().slice(0, 7).replace('-', '');
  const random = crypto.randomUUID();
  return `${getUserPathPrefix(userId)}${month}/${mediaType}-${random}.${getExtension(
    mediaType,
    mimeType
  )}`;
}

function isSafeObjectPath(filePath: string): boolean {
  return (
    Boolean(filePath) &&
    !filePath.includes('\\') &&
    filePath.split('/').every((part) => part && part !== '.' && part !== '..')
  );
}

function validateMediaInput(input: {
  mediaType?: string;
  mimeType?: string;
  fileSizeBytes?: number;
}):
  | { ok: true; mediaType: ReferenceMediaType; mimeType: string }
  | {
      ok: false;
      message: string;
      status: number;
    } {
  const mediaType =
    input.mediaType === 'video' || input.mediaType === 'audio'
      ? input.mediaType
      : null;
  if (!mediaType) {
    return { ok: false, message: '不支持的参考素材类型。', status: 400 };
  }
  const mimeType = String(input.mimeType || '').toLowerCase();
  const supported =
    mediaType === 'video'
      ? VIDEO_MIME_TYPES.has(mimeType)
      : AUDIO_MIME_TYPES.has(mimeType);
  if (!supported) {
    return {
      ok: false,
      message:
        mediaType === 'video'
          ? '参考视频仅支持 MP4、MOV。'
          : '参考音频仅支持 MP3、WAV。',
      status: 400
    };
  }
  const fileSizeBytes = Number(input.fileSizeBytes || 0);
  const maxBytes = VIDEO_REFERENCE_MEDIA_LIMITS.fileBytes[mediaType];
  if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return { ok: false, message: '素材文件大小无效。', status: 400 };
  }
  if (fileSizeBytes > maxBytes) {
    return {
      ok: false,
      message: `${mediaType === 'video' ? '参考视频' : '参考音频'}不得超过 ${
        maxBytes / 1024 / 1024
      }MB。`,
      status: 413
    };
  }
  return { ok: true, mediaType, mimeType };
}

function limitStream(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): ReadableStream<Uint8Array> {
  let total = 0;
  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        total += chunk.byteLength;
        if (total > maxBytes) {
          controller.error(new Error('reference media exceeds size limit'));
          return;
        }
        controller.enqueue(chunk);
      }
    })
  );
}

async function readBodyWithLimit(
  request: Request,
  maxBytes: number
): Promise<Uint8Array> {
  const declared = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('reference media exceeds size limit');
  }
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (
    let result = await reader.read();
    !result.done;
    result = await reader.read()
  ) {
    const value = result.value;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel('reference media exceeds size limit').catch(() => undefined);
      throw new Error('reference media exceeds size limit');
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function storeReferenceUpload(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  bucket: string,
  filePath: string,
  request: Request,
  contentType: string,
  maxBytes: number
): Promise<{ provider: 'r2' | 'supabase'; bucket: string }> {
  const declared = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('reference media exceeds size limit');
  }

  const preference = getMediaStorageProviderPreference();
  const binding = getRuntimeR2BucketBinding();
  if ((preference === 'r2' || preference === 'dual') && binding && request.body) {
    await binding.put(filePath, limitStream(request.body, maxBytes), {
      httpMetadata: {
        contentType,
        cacheControl: '31536000'
      }
    });
    return { provider: 'r2', bucket: getR2MediaBucketName() };
  }

  const bytes = await readBodyWithLimit(request, maxBytes);
  if (!bytes.byteLength) {
    throw new Error('empty reference media');
  }
  const storage = createMediaStorageAdapter({ supabase, defaultBucket: bucket });
  const record = await storage.putObject({
    key: filePath,
    body: bytes,
    contentType,
    cacheControl: '31536000',
    byteSize: bytes.byteLength
  });
  return { provider: record.provider, bucket: record.bucket };
}

async function signReferenceRead(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  bucket: string,
  filePath: string,
  storedProvider: 'r2' | 'supabase'
): Promise<string | null> {
  const adapters = createMediaStorageAdapters({
    supabase,
    defaultBucket: bucket
  });
  const legacy = {
    provider: 'supabase' as const,
    bucket,
    key: filePath
  };
  const locator =
    storedProvider === 'r2'
      ? {
          provider: 'r2' as const,
          bucket: getR2MediaBucketName(),
          key: filePath
        }
      : legacy;
  return signMediaObject(adapters, locator, SIGNED_URL_EXPIRES_IN_SECONDS, {
    legacyLocator: legacy
  });
}

export default async function handler(request: Request): Promise<Response> {
  const corsHeaders = getCorsHeadersForRequest(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const userId = await getUserIdFromRequest(request);
  if (!userId) {
    return jsonResponse({ error: '请先登录' }, corsHeaders, 401);
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return jsonResponse({ error: '素材存储服务未配置' }, corsHeaders, 503);
  }

  const bucket = getReferenceBucket();

  if (request.method === 'PUT') {
    const url = new URL(request.url);
    const filePath = url.searchParams.get('filePath') || '';
    const mediaTypeParam = url.searchParams.get('mediaType') || '';
    const mediaType =
      mediaTypeParam === 'video' || mediaTypeParam === 'audio'
        ? mediaTypeParam
        : null;
    if (
      !mediaType ||
      !isSafeObjectPath(filePath) ||
      !filePath.startsWith(getUserPathPrefix(userId))
    ) {
      return jsonResponse({ error: '参考素材路径无效' }, corsHeaders, 403);
    }
    const contentType = (request.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const supported =
      mediaType === 'video'
        ? VIDEO_MIME_TYPES.has(contentType)
        : AUDIO_MIME_TYPES.has(contentType);
    if (!supported) {
      return jsonResponse({ error: '参考素材类型不支持。' }, corsHeaders, 400);
    }
    const maxBytes = VIDEO_REFERENCE_MEDIA_LIMITS.fileBytes[mediaType];
    try {
      const stored = await storeReferenceUpload(
        supabase,
        bucket,
        filePath,
        request,
        contentType,
        maxBytes
      );
      return jsonResponse(
        {
          success: true,
          filePath,
          bucket: stored.bucket,
          storageProvider: stored.provider
        },
        corsHeaders
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const tooLarge = message.includes('exceeds size limit');
      console.error('[VideoReferenceUpload] put failed:', error);
      return jsonResponse(
        { error: tooLarge ? '参考素材超过大小限制。' : '参考素材上传失败。' },
        corsHeaders,
        tooLarge ? 413 : 500
      );
    }
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, corsHeaders, 405);
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'prepare' | 'complete';
    mediaType?: string;
    mimeType?: string;
    fileSizeBytes?: number;
    filePath?: string;
  };
  const action = body.action || 'prepare';

  if (action === 'complete') {
    const filePath = String(body.filePath || '');
    if (
      !isSafeObjectPath(filePath) ||
      !filePath.startsWith(getUserPathPrefix(userId))
    ) {
      return jsonResponse({ error: '参考素材路径无效' }, corsHeaders, 403);
    }
    const storage = createMediaStorageAdapter({
      supabase,
      defaultBucket: bucket
    });
    const signedUrl = await signReferenceRead(
      supabase,
      bucket,
      filePath,
      storage.provider
    );
    if (!signedUrl) {
      return jsonResponse(
        { error: '参考素材读取签名失败' },
        corsHeaders,
        500
      );
    }
    return jsonResponse(
      {
        success: true,
        mediaUrl: signedUrl,
        filePath,
        bucket: storage.provider === 'r2' ? getR2MediaBucketName() : bucket,
        expiresIn: SIGNED_URL_EXPIRES_IN_SECONDS
      },
      corsHeaders
    );
  }

  const validated = validateMediaInput(body);
  if (!validated.ok) {
    return jsonResponse(
      { error: validated.message },
      corsHeaders,
      validated.status
    );
  }
  const filePath = createReferencePath(
    userId,
    validated.mediaType,
    validated.mimeType
  );
  const uploadUrl = new URL('/api/video/references/upload', request.url);
  uploadUrl.searchParams.set('filePath', filePath);
  uploadUrl.searchParams.set('mediaType', validated.mediaType);
  const storage = createMediaStorageAdapter({
    supabase,
    defaultBucket: bucket
  });
  return jsonResponse(
    {
      success: true,
      uploadUrl: uploadUrl.toString(),
      filePath,
      bucket: storage.provider === 'r2' ? getR2MediaBucketName() : bucket,
      mediaType: validated.mediaType
    },
    corsHeaders
  );
}
