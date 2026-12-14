import { describe, expect, it, vi } from 'vitest';
import { getStaticSitemapPathsForTest } from '../../api/sitemap.xml';
import {
  getPromptCaseSitemapUrlForTest,
  loadPromptCaseSitemapRows,
  isPromptCaseEligibleForSitemap,
  selectPromptCaseRowsForSitemap,
  type PromptSitemapRow
} from '../../api/sitemap-render';
import {
  PROMPT_STYLE_GRID_ALIAS_PATHS,
  PROMPT_STYLE_GRID_CANONICAL_PATH,
  PROMPT_STYLE_GRID_DETAIL_PATHS
} from '../shared/prompt-style-grid-seo';

function makeIndexableRow(
  overrides: Partial<PromptSitemapRow> = {}
): PromptSitemapRow {
  return {
    id: 'indexable-case-1',
    slug: 'indexable-case-1',
    locale: 'zh-CN',
    is_published: true,
    deleted_at: null,
    members_only: false,
    title_zh: '可收录商业视觉案例',
    prompt_zh: '主体、构图、镜头与光线完整的公开 Prompt。',
    prompt_preview_zh: '可复用的公开商业图生成案例摘要。',
    commercial_intent: '电商主图与封面视觉复用案例。',
    model: 'gpt-image-2',
    media_type: 'image',
    image_url: 'https://cdn.example.com/case.webp',
    seo_status: 'indexable',
    seo_reviewed_at: '2026-08-06T00:00:00.000Z',
    seo_evidence: {
      source_verified: true,
      media_verified: true
    },
    ...overrides
  };
}

describe('sitemap URL policy', () => {
  it('pushes indexability filters to SQL and pages beyond the PostgREST cap without losing older cases', async () => {
    const rows = Array.from({ length: 1435 }, (_, i) => ({ id: String(i) }));
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      is: vi.fn(() => query),
      not: vi.fn(() => query),
      neq: vi.fn(() => query),
      order: vi.fn(() => query),
      range: vi.fn(async (from: number, to: number) => ({
        data: rows.slice(from, Math.min(to + 1, from + 1000)),
        error: null
      }))
    };
    const result = await loadPromptCaseSitemapRows(
      { from: () => query } as never,
      'id'
    );
    expect(result.error).toBeNull();
    expect(result.rows).toEqual(rows);
    expect(query.select).toHaveBeenCalledWith('id');
    expect(query.eq).toHaveBeenCalledWith('is_published', true);
    expect(query.is).toHaveBeenCalledWith('deleted_at', null);
    expect(query.eq).toHaveBeenCalledWith('seo_status', 'indexable');
    expect(query.eq).toHaveBeenCalledWith('members_only', false);
    expect(query.not).toHaveBeenCalledWith('slug', 'is', null);
    expect(query.neq).toHaveBeenCalledWith('slug', '');
    expect(query.range.mock.calls).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499]
    ]);
    expect(query.order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(query.order).toHaveBeenCalledWith('id', { ascending: true });
  });

  it('does not publish a partial result when a later sitemap page fails', async () => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      is: vi.fn(() => query),
      not: vi.fn(() => query),
      neq: vi.fn(() => query),
      order: vi.fn(() => query),
      range: vi
        .fn()
        .mockResolvedValueOnce({
          data: Array(500).fill({ id: 'case' }),
          error: null
        })
        .mockResolvedValueOnce({
          data: null,
          error: { message: 'page unavailable' }
        })
    };
    expect(
      await loadPromptCaseSitemapRows({ from: () => query } as never, 'id')
    ).toEqual({
      rows: [],
      error: { message: 'page unavailable' }
    });
  });

  it('keeps redirected prompt library routes out of the static sitemap', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain('/zh-CN/prompts');
    expect(paths).toContain('/zh-CN/blog/creator-workflow-30-min');
    expect(paths).toContain('/en-US/blog/creator-workflow-30-min');
    expect(paths).toContain('/zh-CN/blog/video-to-script-storyboard');
    expect(paths).toContain('/zh-CN/blog/wechat-publish-readiness-check');
    expect(paths).toContain('/zh-CN/blog/single-draft-multi-channel-repurpose');
    expect(paths).not.toContain('/zh-CN/blog/ai-workflow-sop');
    expect(paths).not.toContain('/en-US/create/prompts');
    expect(paths).not.toContain('/zh-CN/create/prompts');
    expect(paths).not.toContain('/ai-image-prompts');
    expect(paths).not.toContain('/ai-image-generator');
    expect(paths).not.toContain('/reference-image-to-prompt-generator');
    expect(paths).toContain('/en-US/prompts');
    expect(paths).toContain('/zh-CN/video-prompts');
    expect(paths).toContain(PROMPT_STYLE_GRID_CANONICAL_PATH);
    PROMPT_STYLE_GRID_DETAIL_PATHS.forEach((path) => {
      expect(paths).toContain(path);
    });
    PROMPT_STYLE_GRID_ALIAS_PATHS.forEach((path) => {
      expect(paths).not.toContain(path);
    });
    expect(paths).not.toContain('/ai-image-style-grid?template=portrait');
    expect(paths).toContain('/ai-image-prompt-generator');
    expect(paths).not.toContain('/ai-image-prompts-gallery');
    expect(paths).not.toContain('/free-ai-image-prompts-gallery');
    expect(paths).not.toContain('/free-gpt-image-2-prompts');
    expect(paths).not.toContain('/gpt-image-2-prompts-gallery');
    expect(paths).not.toContain('/nano-banana-prompts-gallery');
    expect(paths).not.toContain('/nano-banana-2-prompts');
    expect(paths).not.toContain('/nano-banana-pro-prompts');
    expect(paths).toContain('/mona-lisa-1-prompts');
    expect(paths).not.toContain('/mona-lisa-prompts');
    expect(paths).toContain('/gpt-image-2-5-prompts');
    expect(paths).toContain('/luna-lisa-alpha-prompts');
    expect(paths).toContain('/astra-prompts');
    expect(paths).not.toContain('/gpt-6-astra-prompts');
    expect(paths).toContain('/zh-CN/prompts/model/mona-lisa-1');
    expect(paths).toContain('/en-US/prompts/model/mona-lisa-1');
    expect(paths).toContain('/zh-CN/prompts/model/luna-lisa-alpha');
    expect(paths).toContain('/en-US/prompts/model/luna-lisa-alpha');
    expect(paths).toContain('/zh-CN/prompts/model/gpt-image-2-5');
    expect(paths).toContain('/en-US/prompts/model/gpt-image-2-5');
    expect(paths).toContain('/zh-CN/prompts/model/gpt-6-astra');
    expect(paths).toContain('/en-US/prompts/model/gpt-6-astra');
    expect(paths).not.toContain('/poster-design-prompts');
    expect(paths).not.toContain('/brand-identity-prompts');
    expect(paths).not.toContain('/3d-figurine-prompts');
    expect(paths).not.toContain('/clay-aesthetic-prompts');
    expect(paths).not.toContain('/boudoir-prompts');
    expect(paths).not.toContain('/glamour-prompts');
    expect(paths).not.toContain('/');
  });

  it('includes the public directory and six localized independent tools', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain('/zh-CN/apps');
    expect(paths).toContain('/en-US/apps');
    expect(paths).toContain('/zh-CN/tools/image-upscaler');
    expect(paths).toContain('/en-US/tools/image-upscaler');
    expect(paths).toContain('/zh-CN/tools/gpt-image-2-denoiser');
    expect(paths).toContain('/en-US/tools/gpt-image-2-denoiser');
    expect(paths).not.toContain('/zh-CN/create/apps/xiaohongshu-cover');
    expect(paths).not.toContain('/en-US/create/apps/xiaohongshu-cover');
  });

  it('includes localized image-to-prompt tutorial pages', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain('/zh-CN/blog/image-to-prompt-generator-workflow');
    expect(paths).toContain('/en-US/blog/image-to-prompt-generator-workflow');
    expect(paths).toContain('/zh-CN/blog/ai-image-prompt-examples-guide');
    expect(paths).toContain('/en-US/blog/ai-image-prompt-examples-guide');
    expect(paths).toContain('/zh-CN/blog/gpt-image-2-prompt-structure');
    expect(paths).toContain('/en-US/blog/gpt-image-2-prompt-structure');
    expect(paths).toContain('/zh-CN/blog/ai-product-photography-prompts-guide');
    expect(paths).toContain('/en-US/blog/ai-product-photography-prompts-guide');
    expect(paths).toContain('/zh-CN/blog/nsfw-prompts-guide');
    expect(paths).toContain('/en-US/blog/nsfw-prompts-guide');
  });

  it('includes AI dedicated card budget landing pages', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain('/zh-CN/blog/ai-zhuanshu-card');
    expect(paths).toContain('/en-US/blog/ai-zhuanshu-card');
    expect(paths).toContain('/zh-CN/blog/ai-tool-credit-budget');
    expect(paths).toContain('/en-US/blog/ai-tool-credit-budget');
  });

  it('includes the spacexai long-tail SEO landing pages', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain('/zh-CN/blog/spacexai-ai-workflow-guide');
    expect(paths).toContain('/en-US/blog/spacexai-ai-workflow-guide');
  });

  it('includes the DeepSeek Harness use-case and blog pages', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain(
      '/zh-CN/blog/deepseek-harness-agent-workflow-guide'
    );
    expect(paths).toContain(
      '/en-US/blog/deepseek-harness-agent-workflow-guide'
    );
    expect(paths).toContain('/zh-CN/blog/deepseek-harness-what-is-guide');
    expect(paths).toContain('/en-US/blog/deepseek-harness-what-is-guide');
  });

  it('keeps the unified blog hub and article details on blog URLs', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain('/zh-CN/blog');
    expect(paths).toContain('/en-US/blog');
    expect(paths).not.toContain('/zh-CN/use-cases');
    expect(paths).not.toContain('/en-US/use-cases');
    expect(paths).toContain('/zh-CN/blog/ai-zhuanshu-card');
    expect(paths).toContain('/en-US/blog/ai-zhuanshu-card');
    expect(paths).toContain(
      '/zh-CN/blog/deepseek-harness-agent-workflow-guide'
    );
  });

  it('includes crawlable conversion and utility SEO pages', () => {
    const paths = getStaticSitemapPathsForTest();

    expect(paths).toContain('/imagine-image-2-0-prompts');
    expect(paths).not.toContain('/grok-imagine-image-2-0-prompts');
    expect(paths).toContain('/zh-CN/prompts/model/grok-imagine');
    expect(paths).toContain('/en-US/prompts/model/grok-imagine');
    expect(paths).not.toContain('/pricing');
    expect(paths).toContain('/zh-CN/pricing');
    expect(paths).toContain('/en-US/pricing');
    expect(paths).toContain('/zh-CN/tools/comfyui-workflow-checker');
    expect(paths).toContain('/en-US/tools/comfyui-workflow-checker');
    expect(paths).toContain('/zh-CN/tools/pindou-pattern-maker');
    expect(paths).toContain('/en-US/tools/pindou-pattern-maker');
    expect(paths).toContain('/zh-CN/blog/pindou-brand-color-code-conversion');
    expect(paths).toContain('/en-US/blog/pindou-brand-color-code-conversion');
    expect(paths).toContain('/gta-6-art-style-prompts');
    expect(paths).not.toContain('/zh-CN/links');
    expect(paths).not.toContain('/en-US/links');
    expect(paths).not.toContain('/privacy');
    expect(paths).not.toContain('/terms');
    expect(paths).toContain('/zh-CN/privacy');
    expect(paths).toContain('/en-US/privacy');
    expect(paths).toContain('/zh-CN/terms');
    expect(paths).toContain('/en-US/terms');
  });

  it('shares the single strict SEO indexability gate and excludes noindex, placeholder, and share-only prompt cases', () => {
    expect(isPromptCaseEligibleForSitemap(makeIndexableRow())).toBe(true);
    expect(
      isPromptCaseEligibleForSitemap(
        makeIndexableRow({
          id: 'en-case',
          slug: 'en-indexable-case',
          locale: 'en-US'
        })
      )
    ).toBe(true);
    // Rows missing seo_status must never slip through a legacy fallback path.
    expect(
      isPromptCaseEligibleForSitemap({
        id: 'legacy-unreviewed',
        slug: 'legacy-unreviewed',
        locale: 'zh-CN',
        featured: true,
        image_url: 'https://example.com/case.webp',
        package_slug: 'ai-image-prompt-examples'
      })
    ).toBe(false);
    // Share-only cases without a slug render noindex and must stay out of sitemap.xml.
    expect(
      isPromptCaseEligibleForSitemap(
        makeIndexableRow({
          id: 'share-only-case',
          slug: ''
        })
      )
    ).toBe(false);
    expect(
      isPromptCaseEligibleForSitemap(
        makeIndexableRow({
          id: 'share-null-slug',
          slug: null
        })
      )
    ).toBe(false);
    expect(
      getPromptCaseSitemapUrlForTest({
        id: 'share-only-case',
        slug: '',
        locale: 'zh-CN'
      })
    ).toBe('');
    // Imported placeholder copy must stay out of sitemap.xml regardless of field.
    expect(
      isPromptCaseEligibleForSitemap(
        makeIndexableRow({
          slug: 'placeholder-commercial-intent',
          commercial_intent:
            'X/Twitter 图片生成案例导入，待人工整理为可复用 Prompt Case。'
        })
      )
    ).toBe(false);
    expect(
      isPromptCaseEligibleForSitemap(
        makeIndexableRow({
          slug: 'placeholder-prompt-preview',
          prompt_preview_zh:
            'X/Twitter 视频案例导入，待人工补全 Prompt 并整理为可复用 Prompt Case。'
        })
      )
    ).toBe(false);
    // Non-indexable review/draft/retired/member-only/unknown-model rows stay out.
    expect(
      isPromptCaseEligibleForSitemap(makeIndexableRow({ seo_status: 'review' }))
    ).toBe(false);
    expect(
      isPromptCaseEligibleForSitemap(makeIndexableRow({ seo_status: 'draft' }))
    ).toBe(false);
    expect(
      isPromptCaseEligibleForSitemap(makeIndexableRow({ members_only: true }))
    ).toBe(false);
    expect(
      isPromptCaseEligibleForSitemap(makeIndexableRow({ model: 'unknown' }))
    ).toBe(false);
    expect(
      isPromptCaseEligibleForSitemap(
        makeIndexableRow({
          image_url:
            'https://example.supabase.co/storage/v1/object/sign/a.webp?token=abc'
        })
      )
    ).toBe(false);

    const rows: PromptSitemapRow[] = Array.from({ length: 45 }, (_, index) =>
      makeIndexableRow({
        id: `zh-case-${index}`,
        slug: `zh-case-${index}`,
        locale: 'zh-CN',
        package_slug: 'ai-image-prompt-examples'
      })
    );
    expect(selectPromptCaseRowsForSitemap(rows)).toHaveLength(45);
    expect(
      selectPromptCaseRowsForSitemap([
        makeIndexableRow({
          id: 'share-only-case',
          slug: null
        })
      ])
    ).toHaveLength(0);
    expect(
      getPromptCaseSitemapUrlForTest({
        id: 'zh-case-0',
        slug: 'zh-case-0',
        locale: 'zh-CN'
      })
    ).toBe('https://webtomind.com/zh-CN/prompts/zh-case-0');
  });

  it('tops up verified video cases outside the image case cap', () => {
    const imageRows: PromptSitemapRow[] = Array.from(
      { length: 45 },
      (_, index) =>
        makeIndexableRow({
          id: `img-${index}`,
          slug: `img-${index}`,
          locale: 'zh-CN',
          package_slug: 'ai-image-prompt-examples',
          image_url: 'https://example.com/image.webp'
        })
    );
    const videoRows: PromptSitemapRow[] = Array.from(
      { length: 25 },
      (_, index) =>
        makeIndexableRow({
          id: `video-${index}`,
          slug: `video-${index}`,
          locale: 'zh-CN',
          package_slug: 'seedance-video-prompts',
          model: 'seedance-2-0',
          image_url: 'https://example.com/poster.webp',
          media_type: 'video',
          video_url: 'https://example.com/video.mp4',
          video_duration_seconds: 12,
          video_upload_date: '2026-08-06T00:00:00.000Z'
        })
    );
    const selected = selectPromptCaseRowsForSitemap([
      ...imageRows,
      ...videoRows
    ]);
    const selectedVideos = selected.filter((row) => row.media_type === 'video');

    expect(selected).toHaveLength(70);
    expect(selectedVideos).toHaveLength(25);
    expect(selectedVideos[0]?.slug).toBe('video-0');
  });

  it('does not silently drop eligible Chinese cases after the first thousand', () => {
    const rows = Array.from({ length: 1170 }, (_, index) =>
      makeIndexableRow({
        id: `long-tail-${index}`,
        slug: `long-tail-${index}`,
        locale: 'zh-CN'
      })
    );
    expect(selectPromptCaseRowsForSitemap(rows)).toHaveLength(1170);
  });

  it('excludes video rows without complete media metadata', () => {
    const imageRows: PromptSitemapRow[] = Array.from(
      { length: 45 },
      (_, index) =>
        makeIndexableRow({
          id: `img-${index}`,
          slug: `img-${index}`,
          locale: 'zh-CN',
          image_url: 'https://example.com/image.webp'
        })
    );
    const incompleteVideoRows: PromptSitemapRow[] = Array.from(
      { length: 5 },
      (_, index) =>
        makeIndexableRow({
          id: `video-incomplete-${index}`,
          slug: `video-incomplete-${index}`,
          locale: 'zh-CN',
          package_slug: 'seedance-video-prompts',
          model: 'seedance-2-0',
          image_url: 'https://example.com/poster.webp',
          media_type: 'video',
          video_url: 'https://example.com/video.mp4',
          video_duration_seconds: 0,
          video_upload_date: null
        })
    );

    expect(
      selectPromptCaseRowsForSitemap([...imageRows, ...incompleteVideoRows])
    ).toHaveLength(45);
  });

  it('applies the video top-up per locale independently', () => {
    const rows: PromptSitemapRow[] = [
      ...Array.from({ length: 45 }, (_, index) =>
        makeIndexableRow({
          id: `zh-img-${index}`,
          slug: `zh-img-${index}`,
          locale: 'zh-CN',
          image_url: 'https://example.com/image.webp'
        })
      ),
      ...Array.from({ length: 25 }, (_, index) =>
        makeIndexableRow({
          id: `zh-video-${index}`,
          slug: `zh-video-${index}`,
          locale: 'zh-CN',
          package_slug: 'seedance-video-prompts',
          model: 'seedance-2-0',
          image_url: 'https://example.com/poster.webp',
          media_type: 'video',
          video_url: 'https://example.com/video.mp4',
          video_duration_seconds: 12,
          video_upload_date: '2026-08-06T00:00:00.000Z'
        })
      ),
      ...Array.from({ length: 45 }, (_, index) =>
        makeIndexableRow({
          id: `en-img-${index}`,
          slug: `en-img-${index}`,
          locale: 'en-US',
          image_url: 'https://example.com/image.webp'
        })
      ),
      ...Array.from({ length: 25 }, (_, index) =>
        makeIndexableRow({
          id: `en-video-${index}`,
          slug: `en-video-${index}`,
          locale: 'en-US',
          package_slug: 'seedance-video-prompts',
          model: 'seedance-2-0',
          image_url: 'https://example.com/poster.webp',
          media_type: 'video',
          video_url: 'https://example.com/video.mp4',
          video_duration_seconds: 12,
          video_upload_date: '2026-08-06T00:00:00.000Z'
        })
      )
    ];

    const selected = selectPromptCaseRowsForSitemap(rows);
    expect(selected).toHaveLength(140);
    expect(
      selected.filter(
        (row) => row.locale === 'zh-CN' && row.media_type === 'video'
      )
    ).toHaveLength(25);
    expect(
      selected.filter(
        (row) => row.locale === 'en-US' && row.media_type === 'video'
      )
    ).toHaveLength(25);
  });

  it('requires editorial SEO evidence once the quality status exists', () => {
    const reviewedCase = makeIndexableRow({
      id: 'reviewed-case',
      slug: 'reviewed-case',
      title_zh: '已审核商品案例',
      prompt_preview_zh: '真实商品图生成案例。',
      image_url: 'https://cdn.example.com/reviewed.webp'
    });

    expect(isPromptCaseEligibleForSitemap(reviewedCase)).toBe(true);
    expect(
      isPromptCaseEligibleForSitemap({
        ...reviewedCase,
        seo_status: 'review'
      })
    ).toBe(false);
    expect(
      isPromptCaseEligibleForSitemap({
        ...reviewedCase,
        members_only: true
      })
    ).toBe(false);
  });
});
