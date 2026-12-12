import { ControlGlass } from '@/web/components/create-workspace/ControlGlass';
import { useState, useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';

// The draft belongs to the input, not the 48-card library. The parent only
// receives a query when submitted; key this component by the URL query so
// browser back/forward restores the draft without a second render effect.
export function PromptLibrarySearch({
  isZh,
  query,
  favorites,
  onSearch
}: {
  isZh: boolean;
  query: string;
  favorites?: boolean;
  onSearch: (query: string) => void;
}) {
  const [draft, setDraft] = useState(query);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        document.querySelector('[aria-modal="true"]') ||
        (event.target instanceof Element &&
          event.target.closest(
            'input, textarea, select, [contenteditable], [role="textbox"]'
          ))
      )
        return;
      event.preventDefault();
      input.current?.select();
      input.current?.focus();
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
  return (
    <form
      className="prompt-browser-search-form"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(draft.trim());
      }}
    >
      <label className="sr-only" htmlFor="prompt-browser-search">
        {isZh ? '搜索提示词案例' : 'Search prompt cases'}
      </label>
      <input
        id="prompt-browser-search"
        ref={input}
        type="search"
        aria-keyshortcuts="/"
        enterKeyHint="search"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (draft !== query) setDraft(query);
          else event.currentTarget.blur();
        }}
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        placeholder={
          favorites
            ? isZh
              ? '在收藏中搜索'
              : 'Search saved cases'
            : isZh
              ? '搜索案例、模型、提示词'
              : 'Search cases, models, prompts'
        }
      />
      {draft || query ? (
        <button
          type="button"
          className="prompt-search-clear"
          aria-label={isZh ? '清除搜索' : 'Clear search'}
          onClick={() => {
            setDraft('');
            if (query) onSearch('');
            input.current?.focus();
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : (
        <kbd aria-hidden="true">/</kbd>
      )}
      <button type="submit" className="studio-action" data-glass-host="">
        <ControlGlass />
        <Search size={15} aria-hidden="true" />
        <span>{isZh ? '搜索' : 'Search'}</span>
      </button>
    </form>
  );
}
