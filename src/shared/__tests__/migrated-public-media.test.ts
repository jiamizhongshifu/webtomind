import { describe, expect, it } from 'vitest';
import {
  buildMigratedPublicMediaKey,
  buildMigratedPublicMediaRoute,
  isAllowlistedMigratedPublicMediaKey,
  rewriteAllowlistedSupabasePublicMediaUrl
} from '../migrated-public-media';

describe('migrated public media helpers', () => {
  it('builds allowlisted migrated keys and same-origin routes', () => {
    expect(
      buildMigratedPublicMediaKey(
        'generated-images',
        'prompt-case-covers/cover.webp'
      )
    ).toBe('supabase-migrated/generated-images/prompt-case-covers/cover.webp');
    expect(
      buildMigratedPublicMediaRoute(
        'generated-images',
        'prompt-case-covers/cover.webp'
      )
    ).toBe(
      'https://webtomind.com/api/media/public?key=supabase-migrated%2Fgenerated-images%2Fprompt-case-covers%2Fcover.webp'
    );
  });

  it('rejects private buckets and unsafe paths', () => {
    expect(
      buildMigratedPublicMediaKey(
        'user-generated-images',
        'user-1/private.webp'
      )
    ).toBeNull();
    expect(
      buildMigratedPublicMediaKey('generated-images', '../escape.webp')
    ).toBeNull();
    expect(
      isAllowlistedMigratedPublicMediaKey(
        'supabase-migrated/user-generated-images/user-1/private.webp'
      )
    ).toBe(false);
    expect(
      isAllowlistedMigratedPublicMediaKey(
        'image-references/user-1/private.webp'
      )
    ).toBe(false);
  });

  it('rewrites public and render public Supabase URLs only', () => {
    expect(
      rewriteAllowlistedSupabasePublicMediaUrl(
        'https://example.supabase.co/storage/v1/object/public/generated-images/prompt-case-covers/a.webp'
      )
    ).toBe(
      'https://webtomind.com/api/media/public?key=supabase-migrated%2Fgenerated-images%2Fprompt-case-covers%2Fa.webp'
    );
    expect(
      rewriteAllowlistedSupabasePublicMediaUrl(
        'https://example.supabase.co/storage/v1/render/image/public/generated-images/prompt-case-covers/a.webp?width=640'
      )
    ).toBe(
      'https://webtomind.com/api/media/public?key=supabase-migrated%2Fgenerated-images%2Fprompt-case-covers%2Fa.webp'
    );
    expect(
      rewriteAllowlistedSupabasePublicMediaUrl(
        'https://example.supabase.co/storage/v1/object/sign/generated-images/prompt-case-covers/a.webp?token=abc'
      )
    ).toBeNull();
    expect(
      rewriteAllowlistedSupabasePublicMediaUrl(
        'https://example.supabase.co/storage/v1/object/public/user-generated-images/user-1/a.webp'
      )
    ).toBeNull();
  });
});
