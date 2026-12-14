import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ range: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        not: () => query,
        neq: () => query,
        order: () => query,
        range: mocks.range
      };
      return query;
    }
  })
}));
import { renderSitemapResponse } from '../../api/sitemap-render';
import worker from '../../workers/webtomind';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  mocks.range.mockReset();
});

function configured() {
  vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('SUPABASE_ANON_KEY', 'test-key');
}

function makeDbCase(overrides: Record<string, unknown> = {}) {
  return {
    id: 'case-zh-1',
    slug: 'verified-zh-case',
    locale: 'zh-CN',
    source_case_id: null,
    updated_at: '2026-12-01T00:00:00.000Z',
    created_at: '2026-12-01T00:00:00.000Z',
    image_url: 'https://cdn.example.com/verified.webp',
    image_urls: ['https://cdn.example.com/verified.webp'],
    package_slug: 'ai-image-prompt-examples',
    commercial_intent: '可复用的商业视觉生成案例。',
    category: 'portrait',
    prompt: '主体、构图、镜头与光线完整的公开 Prompt。',
    prompt_zh: '主体、构图、镜头与光线完整的公开 Prompt。',
    prompt_en: null,
    prompt_preview: '可复用的公开案例摘要。',
    prompt_preview_zh: '可复用的公开案例摘要。',
    prompt_preview_en: null,
    title: '已审核可收录案例',
    title_zh: '已审核可收录案例',
    title_en: null,
    model: 'gpt-image-2',
    media_type: 'image',
    video_url: null,
    video_urls: [],
    video_duration_seconds: null,
    video_upload_date: null,
    members_only: false,
    seo_status: 'indexable',
    seo_reviewed_at: '2026-12-01T00:00:00.000Z',
    seo_evidence: {
      source_verified: true,
      media_verified: true
    },
    deleted_at: null,
    is_published: true,
    ...overrides
  };
}

describe('sitemap availability and hygiene', () => {
  it('returns a noncacheable retryable error instead of a partial static sitemap or fallback query', async () => {
    configured();
    mocks.range.mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' }
    });
    const response = await renderSitemapResponse(
      new Request('https://webtomind.com/sitemap.xml')
    );
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('retry-after')).toBe('300');
    expect(await response.text()).not.toContain('<urlset');
    // Must not retry with a legacy column fallback that strips seo_status.
    expect(mocks.range).toHaveBeenCalledTimes(1);
  });

  it('does not turn a timed out query into a successful empty sitemap', async () => {
    configured();
    vi.useFakeTimers();
    mocks.range.mockImplementation(() => new Promise(() => {}));
    const pending = renderSitemapResponse(
      new Request('https://webtomind.com/sitemap.xml')
    );
    await vi.advanceTimersByTimeAsync(20000);
    expect((await pending).status).toBe(503);
  });

  it('renders only indexable prompt detail pages in a single scan and omits noindex, placeholder, and share URLs', async () => {
    configured();
    mocks.range.mockResolvedValue({
      data: [
        makeDbCase({ id: 'zh-1', slug: 'verified-zh-case', locale: 'zh-CN' }),
        makeDbCase({
          id: 'en-1',
          slug: 'verified-en-case',
          locale: 'en-US',
          source_case_id: 'zh-1'
        }),
        makeDbCase({
          id: 'placeholder-1',
          slug: 'imported-placeholder-case',
          commercial_intent:
            'X/Twitter 图片生成案例导入，待人工整理为可复用 Prompt Case。'
        }),
        makeDbCase({
          id: 'review-1',
          slug: 'review-noindex-case',
          seo_status: 'review'
        }),
        makeDbCase({
          id: 'share-only-1',
          slug: null
        }),
        makeDbCase({
          id: 'member-only-1',
          slug: 'member-only-case',
          members_only: true
        })
      ],
      error: null
    });

    const response = await renderSitemapResponse(
      new Request('https://webtomind.com/sitemap.xml')
    );
    expect(response.status).toBe(200);
    const xml = await response.text();

    // Only one primary database scan is needed when row count is below the cap.
    expect(mocks.range).toHaveBeenCalledTimes(1);

    // Eligible prompt cases + hreflang alternates + key static/blog/topic pages are retained.
    expect(xml).toContain(
      '<loc>https://webtomind.com/zh-CN/prompts/verified-zh-case</loc>'
    );
    expect(xml).toContain(
      '<loc>https://webtomind.com/en-US/prompts/verified-en-case</loc>'
    );
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="en-US" href="https://webtomind.com/en-US/prompts/verified-en-case" />'
    );
    expect(xml).toContain(
      '<loc>https://webtomind.com/zh-CN/blog/pindou-brand-color-code-conversion</loc>'
    );
    expect(xml).toContain(
      '<loc>https://webtomind.com/gta-6-art-style-prompts</loc>'
    );

    // Non-indexable, placeholder, member-only, and share-only pages never enter sitemap.xml.
    expect(xml).not.toContain('imported-placeholder-case');
    expect(xml).not.toContain('review-noindex-case');
    expect(xml).not.toContain('/create/prompts/share/');
    expect(xml).not.toContain('member-only-case');
  });

  it('caches canonical sitemap XML in the Worker across query params and skips caching 503 responses', async () => {
    const kvStore = new Map<string, string>();
    const kvPut = vi.fn(async (key: string, value: string) => {
      kvStore.set(key, value);
    });
    const kvGet = vi.fn(async (key: string) => kvStore.get(key) ?? null);
    const pendingWrites: Promise<unknown>[] = [];
    const context = {
      waitUntil: (promise: Promise<unknown>) => {
        pendingWrites.push(promise);
      }
    };
    const env = {
      ASSETS: {
        fetch: vi.fn(async () => new Response('not found', { status: 404 }))
      },
      WEBTOMIND_PUBLIC_CACHE: {
        get: kvGet,
        put: kvPut
      },
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'test-key'
    };

    // 1. Upstream failure returns 503 and is never cached.
    mocks.range.mockResolvedValueOnce({
      data: null,
      error: { message: 'temporary outage' }
    });
    const failed = await worker.fetch(
      new Request('https://webtomind.com/sitemap.xml?seo_audit=verify-0'),
      env as never,
      context as never
    );
    await Promise.all(pendingWrites.splice(0));
    expect(failed.status).toBe(503);
    expect(failed.headers.get('x-webtomind-sitemap-runtime')).toBe(
      'cloudflare-worker'
    );
    expect(kvPut).not.toHaveBeenCalled();

    // 2. First healthy request queries Supabase once and populates KV cache.
    mocks.range.mockResolvedValueOnce({
      data: [makeDbCase({ id: 'zh-1', slug: 'verified-zh-case' })],
      error: null
    });
    const first = await worker.fetch(
      new Request('https://webtomind.com/sitemap.xml?seo_audit=verify-1'),
      env as never,
      context as never
    );
    await Promise.all(pendingWrites.splice(0));
    expect(first.status).toBe(200);
    expect(first.headers.get('x-webtomind-sitemap-runtime')).toBe(
      'cloudflare-worker'
    );
    expect(first.headers.get('x-webtomind-kv-cache')).toBe('MISS');
    expect(await first.text()).toContain(
      '<loc>https://webtomind.com/zh-CN/prompts/verified-zh-case</loc>'
    );
    expect(kvPut).toHaveBeenCalledTimes(1);
    expect(mocks.range).toHaveBeenCalledTimes(2);

    // 3. Subsequent requests with different query params hit KV cache without touching Supabase.
    const second = await worker.fetch(
      new Request('https://webtomind.com/sitemap.xml?seo_audit=verify-2'),
      env as never,
      context as never
    );
    expect(second.status).toBe(200);
    expect(second.headers.get('x-webtomind-kv-cache')).toBe('HIT');
    expect(await second.text()).toContain(
      '<loc>https://webtomind.com/zh-CN/prompts/verified-zh-case</loc>'
    );
    expect(mocks.range).toHaveBeenCalledTimes(2);

    // 4. HEAD requests also reuse the cached sitemap and return an empty body.
    const head = await worker.fetch(
      new Request('https://webtomind.com/sitemap.xml?seo_audit=verify-3', {
        method: 'HEAD'
      }),
      env as never,
      context as never
    );
    expect(head.status).toBe(200);
    expect(head.headers.get('x-webtomind-sitemap-runtime')).toBe(
      'cloudflare-worker'
    );
    expect(head.headers.get('x-webtomind-kv-cache')).toBe('HIT');
    expect(await head.text()).toBe('');
    expect(mocks.range).toHaveBeenCalledTimes(2);
  });
});
