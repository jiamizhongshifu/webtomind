// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import sessionHandler from '../../api/image-sessions/index';
import { handleImageGenerateRequest } from '../../api/image/generate';

const database = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => database }));
vi.mock('../../api/utils/auth', () => ({
  getCorsHeadersForRequest: () => ({}),
  getUserIdFromRequest: async () => 'user-a',
  getSupabaseAdmin: () => database
}));
vi.mock('../../api/image/model-readiness', () => ({
  getImageModelReadiness: async () => 'ready',
  imageModelReadinessFailure: () => null
}));

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://example.test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function post(path: string, body: object) {
  return new Request('https://example.test/api/' + path, {
    method: 'POST',
    body: JSON.stringify(body)
  });
}

it.each([false, null])(
  'blocks ineligible or unverified image sessions before insert (%s)',
  async (data) => {
    database.rpc.mockResolvedValue({
      data,
      error: data === null ? { message: 'offline' } : null
    });
    const response = await sessionHandler(
      post('image-sessions', { firstPrompt: 'A sunset' })
    );
    expect(database.rpc).toHaveBeenCalledWith('has_paid_image_membership', {
      p_user_id: 'user-a'
    });
    expect(response.status).toBe(data === null ? 500 : 403);
    if (data === false)
      expect(await response.json()).toMatchObject({
        error: 'PAID_MEMBERSHIP_REQUIRED'
      });
    expect(database.from).not.toHaveBeenCalled();
  }
);

it.each(['image', 'video'])(
  'allows eligible %s sessions without gating video',
  async (mediaType) => {
    database.rpc.mockResolvedValue({ data: true });
    const insert = vi.fn(() => ({
      select: () => ({ single: async () => ({ data: { id: 'session' } }) })
    }));
    database.from.mockReturnValue({ insert });
    const response = await sessionHandler(
      post('image-sessions', { mediaType, firstPrompt: 'A sunset' })
    );
    expect(response.status).toBe(201);
    expect(database.rpc).toHaveBeenCalledTimes(mediaType === 'image' ? 1 : 0);
    expect(insert).toHaveBeenCalledOnce();
  }
);

for (const queued of [false, true]) {
  it.each([
    ['PAID_MEMBERSHIP_REQUIRED', 403],
    ['INSUFFICIENT_CREDITS', 402],
    ['INSUFFICIENT_MEDIA_CREDITS', 402],
    ['QUOTA_EXCEEDED', 429]
  ] as const)(
    `returns %s with status %i (async=${queued})`,
    async (error, status) => {
      database.rpc.mockResolvedValue({ data: { success: false, error } });
      const response = await handleImageGenerateRequest(
        post('image/generate', {
          prompt: 'A sunset over the sea',
          async: queued,
          model: 'gpt-image-2'
        })
      );
      const body = await response.json();
      expect(response.status, JSON.stringify(body)).toBe(status);
      expect(body).toMatchObject({ error, details: { error } });
      expect(body.message).toContain(
        status === 403 ? '付费会员' : status === 429 ? '上限' : '积分不足'
      );
      expect(database.from).not.toHaveBeenCalledWith('image_generation_tasks');
    }
  );
}
