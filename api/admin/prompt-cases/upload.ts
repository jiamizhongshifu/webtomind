import { readResponseArrayBufferWithLimit } from '../../utils/model-fetch.js';
import { putPublicMedia } from '../../utils/media-storage/public-media.js';
import { createClient } from '@supabase/supabase-js';
import { getCorsHeadersForRequest } from '../../utils/auth';
import { assertPromptCaseAdmin } from '../prompt-case-auth';

export const config = { runtime: 'edge' };

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function getPromptCaseBucket() {
  return (
    process.env.PROMPT_CASE_BUCKET ||
    process.env.PROMPT_ASSET_BUCKET ||
    'generated-images'
  );
}

function jsonResponse(
  data: unknown,
  corsHeaders: Record<string, string>,
  status = 200
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders
    }
  });
}

function parseBase64Payload(value: string): {
  mimeType: string;
  base64: string;
} | null {
  const match = value.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  if (/^[A-Za-z0-9+/=]+$/.test(value)) {
    return { mimeType: 'image/png', base64: value };
  }
  return null;
}

function detectExtension(mimeType: string): string {
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('gif')) return 'gif';
  if (mimeType.includes('heic')) return 'heic';
  if (mimeType.includes('heif')) return 'heif';
  return 'png';
}

function createPromptCaseFilePath(userId: string | undefined, mimeType: string) {
  const ext = detectExtension(mimeType);
  const date = new Date();
  const month = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
  const random = Math.random().toString(36).slice(2, 10);
  return `prompt-case-covers/${userId || 'admin'}/${month}/${Date.now()}-${random}.${ext}`;
}

export default async function handler(request: Request) {
  const corsHeaders = getCorsHeadersForRequest(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, corsHeaders, 405);
  }

  const admin = await assertPromptCaseAdmin(request);
  if (!admin.ok) {
    return jsonResponse(
      { error: admin.error || 'Prompt case admin access required' },
      corsHeaders,
      admin.status
    );
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse(
      { error: 'Supabase admin is not configured' },
      corsHeaders,
      500
    );
  }

  const requestType = request.headers.get('Content-Type') || '';
  let mimeType: string;
  let bytes: ArrayBuffer | Uint8Array;
  if (requestType.startsWith('image/')) {
    mimeType = requestType;
    try {
      bytes = await readResponseArrayBufferWithLimit(
        new Response(request.body, { headers: request.headers }), MAX_IMAGE_BYTES
      );
    } catch {
      return jsonResponse({ error: '图片无法读取或超过 20MB 大小限制' }, corsHeaders, 413);
    }
  } else {
    const body = (await request.json().catch(() => ({}))) as {
      imageBase64?: string;
      mimeType?: string;
    };
    const parsed = parseBase64Payload(body.imageBase64 || '');
    if (!parsed) {
      return jsonResponse({ error: '图片数据格式错误' }, corsHeaders, 400);
    }
    mimeType = body.mimeType || parsed.mimeType;
    if (Math.ceil((parsed.base64.length * 3) / 4) > MAX_IMAGE_BYTES) {
      return jsonResponse({ error: '图片超过 20MB 大小限制' }, corsHeaders, 413);
    }
    bytes = Uint8Array.from(atob(parsed.base64), (char) => char.charCodeAt(0));
  }
  if (!mimeType.startsWith('image/') || !bytes.byteLength) {
    return jsonResponse({ error: '仅支持图片格式' }, corsHeaders, 400);
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: '图片超过 20MB 大小限制' }, corsHeaders, 413);
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const filePath = createPromptCaseFilePath(admin.userId, mimeType);
  try {
    const { url: imageUrl } = await putPublicMedia(supabase, getPromptCaseBucket(), {
      key: filePath, body: bytes, contentType: mimeType
    }, new URL(request.url).origin);
    return jsonResponse({ success: true, imageUrl, filePath }, corsHeaders);
  } catch (error) {
    console.error('[PromptCaseUpload] upload failed:', error);
    return jsonResponse({ error: '图片上传失败' }, corsHeaders, 500);
  }
}
