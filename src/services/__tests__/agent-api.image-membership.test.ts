import { afterEach, expect, it, vi } from 'vitest';
import { enqueueVisualImageTask } from '../agent-api';
import { createImageSession } from '../create-workspace-v2-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('keeps the membership code even when a human-readable message is present', async () => {
  const error = 'PAID_MEMBERSHIP_REQUIRED';
  const message = '生图功能仅限付费会员';
  vi.stubGlobal('fetch', async () =>
    Response.json({ error, message }, { status: 403 })
  );
  await expect(createImageSession('a sunset')).rejects.toThrow(error);
  await expect(
    enqueueVisualImageTask({
      prompt: 'a sunset',
      model: 'gpt-image-2',
      quality: 'auto',
      aspectRatio: '1:1',
      assetIds: []
    })
  ).rejects.toMatchObject({
    status: 403,
    errorDetails: { code: error },
    message
  });
});
