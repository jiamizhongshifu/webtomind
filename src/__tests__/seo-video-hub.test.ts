import { describe, expect, it } from 'vitest';
import {
  injectPromptLibraryBootstrap,
  renderSeoPageHtmlWithStatus
} from '../../api/seo-page-render';

const baseHtml = `<html lang="en"><head>
  <title>old</title>
  <meta name="description" content="old" />
  <meta name="robots" content="index,follow" />
  <link rel="canonical" href="https://webtomind.com/" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="old" />
  <meta property="og:description" content="old" />
  <meta property="og:url" content="https://webtomind.com/" />
  <meta property="og:image" content="old" />
  <meta name="twitter:title" content="old" />
  <meta name="twitter:description" content="old" />
  <meta name="twitter:image" content="old" />
</head><body><div id="root"></div></body></html>`;

function videoItems(count: number) {
  const categories = ['product-video', 'camera-motion', 'story-video'];
  return Array.from({ length: count }, (_, index) => ({
    id: `video-${index}`,
    slug: `verified-video-${index}`,
    title: `已验证视频案例 ${index}`,
    model: 'seedance-2-0',
    category: categories[index % categories.length],
    mediaType: 'video',
    imageUrl: `https://cdn.example.com/video-${index}.webp`,
    posterUrl: `https://cdn.example.com/video-${index}.webp`,
    videoUrl: `https://cdn.example.com/video-${index}.mp4`,
    durationSeconds: 8,
    uploadDate: '2026-08-06T00:00:00.000Z'
  }));
}

describe('Chinese video prompt SEO hub', () => {
  it('indexes only after eight verified cases across three intents', () => {
    const rendered = renderSeoPageHtmlWithStatus(
      baseHtml,
      '/zh-CN/video-prompts',
      { promptLibraryBootstrap: { items: videoItems(8) } }
    );

    expect(rendered.status).toBe(200);
    expect(rendered.html).toContain(
      '<meta name="robots" content="index,follow,max-video-preview:-1" />'
    );
    expect(rendered.html).toContain(
      '<link rel="canonical" href="https://webtomind.com/zh-CN/video-prompts" />'
    );
    expect(rendered.html).toContain(
      'href="/zh-CN/video?source=video_hub_ssr"'
    );
    expect(rendered.html).toContain('<h1>AI 视频 Prompt 案例与分镜模板</h1>');
    expect(rendered.html).toContain('/zh-CN/prompts/verified-video-0');
    expect(rendered.html).not.toContain('hreflang="en-US"');
  });

  it('keeps a thin video hub out of the index', () => {
    const rendered = renderSeoPageHtmlWithStatus(
      baseHtml,
      '/zh-CN/video-prompts',
      { promptLibraryBootstrap: { items: videoItems(7) } }
    );

    expect(rendered.html).toContain(
      '<meta name="robots" content="noindex,follow" />'
    );
    expect(rendered.html).toContain('当前合格案例尚未达到公开索引门槛');
  });

  it('keeps unlocalized alias hreflang self-contained', () => {
    const rendered = renderSeoPageHtmlWithStatus(
      baseHtml,
      '/gpt-image-2-prompts'
    );
    expect(rendered.status).toBe(200);
    expect(rendered.html).toContain(
      'hreflang="en-US" href="https://webtomind.com/gpt-image-2-prompts"'
    );
    expect(rendered.html).toContain(
      'hreflang="x-default" href="https://webtomind.com/gpt-image-2-prompts"'
    );
    expect(rendered.html).not.toContain('hreflang="zh-CN"');
  });

  it('rewrites stale bootstrap snapshots to same-origin migrated media at render time', () => {
    const supabaseBase =
      'https://slixamjkvpoijrnbwzxi.supabase.co/storage/v1/object/public/generated-images/prompt-case-covers/2026/06/25/seedance';
    const privateBucketUrl =
      'https://slixamjkvpoijrnbwzxi.supabase.co/storage/v1/object/public/user-generated-images/user-1/a.webp';
    const signedUrl =
      'https://slixamjkvpoijrnbwzxi.supabase.co/storage/v1/object/sign/generated-images/prompt-case-covers/signed.webp?token=abc';
    const staleBootstrap = {
      items: [
        ...videoItems(8).map((item, index) => ({
          ...item,
          imageUrl: `${supabaseBase}-${index}.webp`,
          imageUrls: [`${supabaseBase}-${index}.webp`],
          posterUrl: `${supabaseBase}-${index}.webp`,
          videoUrl: `${supabaseBase}-${index}.mp4`,
          videoUrls: [`${supabaseBase}-${index}.mp4`]
        })),
        {
          id: 'private-and-signed',
          slug: 'private-and-signed',
          title: 'private',
          mediaType: 'image',
          imageUrl: privateBucketUrl,
          imageUrls: [privateBucketUrl, signedUrl]
        }
      ],
      queryEcho: { locale: 'zh-CN', label: 'video-motion', mediaType: 'video' }
    };

    const rendered = renderSeoPageHtmlWithStatus(
      baseHtml,
      '/zh-CN/video-prompts',
      { promptLibraryBootstrap: staleBootstrap }
    );
    const browserShell = injectPromptLibraryBootstrap(baseHtml, {
      promptLibraryBootstrap: staleBootstrap
    });

    for (const html of [rendered.html, browserShell]) {
      expect(html).toContain('id="webtomind-prompt-library-bootstrap"');
      expect(html).not.toContain(
        'supabase.co/storage/v1/object/public/generated-images/'
      );
      expect(html).toContain(
        '/api/media/public?key=supabase-migrated%2Fgenerated-images%2Fprompt-case-covers%2F2026%2F06%2F25%2Fseedance-0.webp'
      );
      expect(html).toContain(privateBucketUrl);
      expect(html).toContain(signedUrl.replace(/&/g, '&amp;'));
    }
    // Input snapshot object is not mutated.
    expect(staleBootstrap.items[0].imageUrl).toBe(`${supabaseBase}-0.webp`);
  });
});
