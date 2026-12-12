import {
  getCorsHeadersForRequest,
  getSupabaseAdmin,
  getUserIdFromRequest
} from '../utils/auth.js';
import { putPublicMedia } from '../utils/media-storage/public-media.js';
import {
  BUCKET_NAME,
  generateStoragePath
} from '../../src/utils/storage-utils.js';

export const config = { runtime: 'edge' };

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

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

function isAllowedMime(mimeType: string): boolean {
  return (
    mimeType.startsWith('image/') ||
    mimeType.startsWith('video/') ||
    mimeType.startsWith('audio/') ||
    mimeType === 'application/pdf' ||
    mimeType === 'text/plain'
  );
}

async function readBodyWithLimit(
  request: Request,
  maxBytes: number
): Promise<Uint8Array> {
  const declared = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('upload exceeds size limit');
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
      await reader.cancel('upload exceeds size limit').catch(() => undefined);
      throw new Error('upload exceeds size limit');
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

export default async function handler(request: Request): Promise<Response> {
  const corsHeaders = getCorsHeadersForRequest(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, corsHeaders, 405);
  }

  const userId = await getUserIdFromRequest(request);
  if (!userId) {
    return jsonResponse({ error: '请先登录' }, corsHeaders, 401);
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return jsonResponse({ error: '素材存储服务未配置' }, corsHeaders, 503);
  }

  const mimeType = (request.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!isAllowedMime(mimeType)) {
    return jsonResponse({ error: '不支持的文件类型' }, corsHeaders, 400);
  }

  let bytes: Uint8Array;
  try {
    bytes = await readBodyWithLimit(request, MAX_UPLOAD_BYTES);
  } catch {
    return jsonResponse({ error: '文件超过 25MB 大小限制' }, corsHeaders, 413);
  }
  if (!bytes.byteLength) {
    return jsonResponse({ error: '文件内容为空' }, corsHeaders, 400);
  }

  const originalName = new URL(request.url).searchParams.get('name') || undefined;
  const filePath = generateStoragePath(userId, mimeType, originalName);
  try {
    const { url, record } = await putPublicMedia(
      supabase,
      BUCKET_NAME,
      {
        key: filePath,
        body: bytes,
        contentType: mimeType,
        byteSize: bytes.byteLength
      },
      new URL(request.url).origin
    );
    return jsonResponse(
      {
        success: true,
        url,
        filePath: record.key,
        bucket: record.bucket,
        storageProvider: record.provider
      },
      corsHeaders
    );
  } catch (error) {
    console.error('[MediaUpload] upload failed:', error);
    return jsonResponse({ error: '文件上传失败' }, corsHeaders, 500);
  }
}
