import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePromptDraft } from '../usePromptDraft';

describe('shared image and video prompt drafts', () => {
  it('clears only the exact draft that was submitted', () => {
    const { result } = renderHook(() => usePromptDraft('草稿'));
    const submitted = result.current;
    act(() => result.current.setPrompt(''));
    act(() => result.current.setPrompt('草稿'));
    act(() => submitted.clearSubmitted());
    expect(result.current.prompt).toBe('草稿');
    act(() => result.current.clearSubmitted());
    expect(result.current.prompt).toBe('');
  });

  it('protects new edits from stale optimization and undo actions', () => {
    const { result } = renderHook(() => usePromptDraft('原稿'));
    const pending = result.current;
    act(() => result.current.replacePrompt('示例'));
    expect(result.current.undoReplacement).toBeDefined();
    act(() => result.current.setPrompt('手动改写'));
    act(() => pending.replacePrompt('过期的优化结果'));
    expect(result.current.prompt).toBe('手动改写');
    expect(result.current.undoReplacement).toBeUndefined();
  });
});
