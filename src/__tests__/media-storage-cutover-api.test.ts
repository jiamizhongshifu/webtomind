// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import uploadReference from '../../api/image/references/upload';
import readPublicMedia from '../../api/media/public';
import uploadWorkspaceMedia from '../../api/media/upload';
import uploadVideoReference from '../../api/video/references/upload';
import { putPublicMedia } from '../../api/utils/media-storage/public-media';

const supabase = vi.hoisted(() => ({
  from: vi.fn(),
  storage: { from: vi.fn() }
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => supabase }));
vi.mock('../../api/utils/auth', () => ({
  getCorsHeadersForRequest: () => ({}),
  getUserIdFromRequest: async () => 'user-1',
  getSupabaseAdmin: () => supabase
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function configureR2() {
  vi.stubEnv('MEDIA_STORAGE_PROVIDER', 'dual');
  vi.stubEnv('MEDIA_R2_BUCKET', 'test-media');
  vi.stubEnv('MEDIA_PUBLIC_BASE_URL', '');
  vi.stubEnv('R2_S3_ENDPOINT', 'https://test.r2.invalid');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'test-access');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');
  vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
}

describe('cutover upload endpoints', () => {
  it('stores the uploaded reference in R2 and returns a signed URL without touching Supabase Storage', async () => {
    configureR2();
    const put = vi.fn(async () => ({ size: 4 }));
    vi.stubGlobal('__WEBTOMIND_MEDIA_BUCKET', { put });
    const insert = vi.fn((row: Record<string, unknown>) => ({
      select: () => ({
        single: async () => ({ data: { id: 'ref-1', ...row }, error: null })
      })
    }));
    supabase.from.mockReturnValue({ insert });

    const response = await uploadReference(
      new Request('https://webtomind.test/api/image/references/upload', {
        method: 'POST',
        body: JSON.stringify({ imageBase64: 'iVBORw==', mimeType: 'image/png' })
      })
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(put).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^image-references\/user-1\//),
      new Uint8Array([137, 80, 78, 71]),
      expect.anything()
    );
    expect(supabase.from).toHaveBeenCalledWith('image_reference_assets');
    expect(supabase.storage.from).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        storage_bucket: 'test-media',
        metadata: expect.objectContaining({ storageProvider: 'r2' })
      })
    );
    expect(
      new URL(body.reference.thumbnailUrl).searchParams.has('X-Amz-Signature')
    ).toBe(true);
  });

  it('serves a stable public URL with byte ranges and rejects private keys', async () => {
    configureR2();
    const contents = new Uint8Array([11, 12, 13, 14]);
    const put = vi.fn(async () => ({ size: contents.length }));
    const head = vi.fn(async () => ({
      size: contents.length,
      httpMetadata: { contentType: 'video/mp4' }
    }));
    const get = vi.fn(async () => ({
      arrayBuffer: async () => contents.slice(1, 3).buffer
    }));
    vi.stubGlobal('__WEBTOMIND_MEDIA_BUCKET', { put, head, get });

    const { url, record } = await putPublicMedia(
      supabase as never,
      'original-public-bucket',
      {
        key: 'clip.mp4',
        body: contents,
        contentType: 'video/mp4'
      },
      'https://webtomind.test'
    );
    const response = await readPublicMedia(
      new Request(url, { headers: { Range: 'bytes=1-2' } })
    );
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe('bytes 1-2/4');
    expect(response.headers.get('Content-Type')).toBe('video/mp4');
    expect(response.headers.get('Content-Security-Policy')).toBe('sandbox');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([12, 13])
    );
    expect(get).toHaveBeenCalledExactlyOnceWith(record.key, {
      range: { offset: 1, length: 2 }
    });

    const privateUrl = new URL(url);
    privateUrl.searchParams.set('key', 'image-references/user-1/private.png');
    expect((await readPublicMedia(new Request(privateUrl))).status).toBe(404);
    expect(head).toHaveBeenCalledTimes(1);
    expect(supabase.storage.from).not.toHaveBeenCalled();
  });
});

describe('remaining upload bypasses', () => {
  it('prepares a same-origin video reference upload and stores the PUT in R2', async () => {
    configureR2();
    const put = vi.fn<
      (
        key: string,
        value: ArrayBuffer | Uint8Array | Blob | ReadableStream,
        options?: { httpMetadata?: { contentType?: string } }
      ) => Promise<{ size: number }>
    >(async () => ({ size: 4 }));
    const head = vi.fn(async () => ({ size: 4 }));
    vi.stubGlobal('__WEBTOMIND_MEDIA_BUCKET', { put, head });

    const preparedResponse = await uploadVideoReference(
      new Request('https://webtomind.test/api/video/references/upload', {
        method: 'POST',
        body: JSON.stringify({
          action: 'prepare',
          mediaType: 'video',
          mimeType: 'video/mp4',
          fileSizeBytes: 4
        })
      })
    );
    const prepared = await preparedResponse.json();
    expect(preparedResponse.status).toBe(200);
    const uploadUrl = new URL(prepared.uploadUrl);
    expect(uploadUrl.origin).toBe('https://webtomind.test');
    expect(uploadUrl.pathname).toBe('/api/video/references/upload');
    expect(prepared.filePath).toMatch(/^video-references\/user-1\//);

    const putResponse = await uploadVideoReference(
      new Request(prepared.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4' },
        body: new Uint8Array([1, 2, 3, 4])
      })
    );
    expect(putResponse.status).toBe(200);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0][0]).toBe(prepared.filePath);
    expect(supabase.storage.from).not.toHaveBeenCalled();

    const completeResponse = await uploadVideoReference(
      new Request('https://webtomind.test/api/video/references/upload', {
        method: 'POST',
        body: JSON.stringify({
          action: 'complete',
          filePath: prepared.filePath
        })
      })
    );
    const completed = await completeResponse.json();
    expect(completeResponse.status).toBe(200);
    expect(new URL(completed.mediaUrl).searchParams.has('X-Amz-Signature')).toBe(true);
    expect(supabase.storage.from).not.toHaveBeenCalled();
  });

  it('stores a workspace upload through the public media route without Supabase Storage', async () => {
    configureR2();
    const put = vi.fn<
      (
        key: string,
        value: ArrayBuffer | Uint8Array | Blob | ReadableStream,
        options?: { httpMetadata?: { contentType?: string } }
      ) => Promise<{ size: number }>
    >(async () => ({ size: 3 }));
    vi.stubGlobal('__WEBTOMIND_MEDIA_BUCKET', { put });

    const response = await uploadWorkspaceMedia(
      new Request('https://webtomind.test/api/media/upload?name=note.png', {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: new Uint8Array([9, 8, 7])
      })
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(put).toHaveBeenCalledTimes(1);
    expect(String(put.mock.calls[0][0])).toMatch(/^public-media\/generated-images\/user-1\//);
    expect(body.url).toContain('/api/media/public?key=');
    expect(supabase.storage.from).not.toHaveBeenCalled();
  });
});

describe('migrated public media dual-read', () => {
  it('serves allowlisted migrated keys from R2 and rejects private migrated buckets', async () => {
    configureR2();
    vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
    const contents = new Uint8Array([21, 22, 23]);
    const head = vi.fn(async (key: string) =>
      key.startsWith('supabase-migrated/generated-images/')
        ? { size: contents.length, httpMetadata: { contentType: 'image/webp' } }
        : null
    );
    const get = vi.fn(async () => ({
      body: undefined,
      arrayBuffer: async () => contents.buffer
    }));
    vi.stubGlobal('__WEBTOMIND_MEDIA_BUCKET', { head, get, put: vi.fn() });

    const ok = await readPublicMedia(
      new Request(
        'https://webtomind.test/api/media/public?key=supabase-migrated%2Fgenerated-images%2Fprompt-case-covers%2Fa.webp'
      )
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get('X-Public-Media-Source')).toBe('r2-migrated');
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(contents);

    const denied = await readPublicMedia(
      new Request(
        'https://webtomind.test/api/media/public?key=supabase-migrated%2Fuser-generated-images%2Fuser-1%2Fa.webp'
      )
    );
    expect(denied.status).toBe(404);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('falls back to Supabase public object when the migrated R2 key is missing', async () => {
    configureR2();
    vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
    const head = vi.fn(async () => null);
    vi.stubGlobal('__WEBTOMIND_MEDIA_BUCKET', {
      head,
      get: vi.fn(),
      put: vi.fn()
    });
    const upstreamBytes = new Uint8Array([9, 8, 7]);
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(upstreamBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/png' }
        })
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await readPublicMedia(
      new Request(
        'https://webtomind.test/api/media/public?key=supabase-migrated%2Fgenerated-images%2Fprompt-case-covers%2Fmissing.webp'
      )
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Public-Media-Source')).toBe(
      'supabase-fallback'
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(upstreamBytes);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://supabase.invalid/storage/v1/object/public/generated-images/prompt-case-covers/missing.webp',
      expect.objectContaining({ method: 'GET' })
    );
  });
});
