import { useCallback, useEffect, useMemo, useState } from 'react';

const PROMPT_CASE_FAVORITES_STORAGE_KEY = 'webtomind:prompt-case-favorites:v1';

export const PROMPT_CASE_FAVORITES_CHANGED_EVENT =
  'webtomind:prompt-case-favorites-changed';

function canUseBrowserStorage(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function readPromptCaseFavoriteIds(): string[] {
  if (!canUseBrowserStorage()) return [];
  try {
    const rawValue = window.localStorage.getItem(
      PROMPT_CASE_FAVORITES_STORAGE_KEY
    );
    const parsed = rawValue ? JSON.parse(rawValue) : [];
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

function writePromptCaseFavoriteIds(ids: string[]): string[] {
  const normalizedIds = Array.from(new Set(ids.map((id) => id.trim()))).filter(
    Boolean
  );
  if (!canUseBrowserStorage()) return normalizedIds;
  try {
    window.localStorage.setItem(
      PROMPT_CASE_FAVORITES_STORAGE_KEY,
      JSON.stringify(normalizedIds)
    );
    window.dispatchEvent(new Event(PROMPT_CASE_FAVORITES_CHANGED_EVENT));
  } catch {
    // Keep the current tab responsive even when storage is blocked or full.
  }
  return normalizedIds;
}

export function usePromptCaseFavorites() {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    readPromptCaseFavoriteIds()
  );

  useEffect(() => {
    const syncFavorites = () => setFavoriteIds(readPromptCaseFavoriteIds());
    window.addEventListener('storage', syncFavorites);
    window.addEventListener(PROMPT_CASE_FAVORITES_CHANGED_EVENT, syncFavorites);
    return () => {
      window.removeEventListener('storage', syncFavorites);
      window.removeEventListener(
        PROMPT_CASE_FAVORITES_CHANGED_EVENT,
        syncFavorites
      );
    };
  }, []);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const isFavorited = useCallback(
    (caseId?: string | null) => Boolean(caseId && favoriteIdSet.has(caseId)),
    [favoriteIdSet]
  );

  const [removed, setRemoved] = useState<{ id: string; index: number } | null>(
    null
  );

  const toggleFavorite = useCallback(
    (caseId?: string | null) => {
      if (!caseId) return;
      const index = favoriteIds.indexOf(caseId);
      setRemoved(index < 0 ? null : { id: caseId, index });
      const nextIds =
        index < 0
          ? [caseId, ...favoriteIds]
          : favoriteIds.filter((id) => id !== caseId);
      setFavoriteIds(writePromptCaseFavoriteIds(nextIds));
    },
    [favoriteIds]
  );

  const undoRemoval = () => {
    if (!removed || favoriteIdSet.has(removed.id)) return;
    const ids = [...favoriteIds];
    ids.splice(removed.index, 0, removed.id);
    setRemoved(null);
    setFavoriteIds(writePromptCaseFavoriteIds(ids));
  };

  return {
    favoriteIds,
    favoriteIdSet,
    isFavorited,
    toggleFavorite,
    removedId: removed && !favoriteIdSet.has(removed.id) ? removed.id : null,
    undoRemoval,
    dismissRemoval: () => setRemoved(null)
  };
}
