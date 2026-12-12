import { useCallback, useState, type SetStateAction } from 'react';

type Draft = { text: string; previous?: string };

export function usePromptDraft(initialText: string) {
  const [draft, setDraft] = useState<Draft>(() => ({ text: initialText }));

  const setPrompt = useCallback((next: SetStateAction<string>) => {
    setDraft((current) => ({
      text: typeof next === 'function' ? next(current.text) : next
    }));
  }, []);

  // 以提交时的草稿为准，即使用户在等待期间重新输入了相同文字，也保留新稿。
  const clearSubmitted = useCallback(() => {
    setDraft((current) => (current === draft ? { text: '' } : current));
  }, [draft]);

  const replacePrompt = useCallback(
    (text: string) => {
      setDraft((current) =>
        current === draft && text !== current.text
          ? { text, previous: current.text }
          : current
      );
    },
    [draft]
  );

  const undo = useCallback(() => {
    setDraft((current) =>
      current.previous === undefined ? current : { text: current.previous }
    );
  }, []);

  return {
    prompt: draft.text,
    setPrompt,
    clearSubmitted,
    replacePrompt,
    undoReplacement: draft.previous === undefined ? undefined : undo
  };
}
