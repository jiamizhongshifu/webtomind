import { AlertCircle, LoaderCircle, Plus, RefreshCw } from 'lucide-react';
import type { DiscoveryImage } from '@/services/create-workspace-v2-api';
import { Button, SearchField } from '@/shared/ui';
import { VisualMasonry } from './VisualMasonry';

interface MoodboardSuggestionsProps {
  images: DiscoveryImage[];
  query: string;
  isEnglish: boolean;
  loading: boolean;
  error?: string;
  busy: string;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onRefresh: () => void;
  onAdd: (image: DiscoveryImage) => void;
}

export function MoodboardSuggestions({
  images,
  query,
  isEnglish,
  loading,
  error = '',
  busy,
  onQueryChange,
  onSearch,
  onRefresh,
  onAdd
}: MoodboardSuggestionsProps) {
  const hasQuery = Boolean(query.trim());

  const handleClearSearch = () => {
    onQueryChange('');
    onRefresh();
  };

  return (
    <section className="moodboard-suggestions">
      <header>
        <h2>{isEnglish ? 'Add suggested images' : '添加推荐图片'}</h2>
        <div className="moodboard-suggestions-tools">
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={
              <RefreshCw className={loading ? 'creator-spin-icon' : undefined} />
            }
            disabled={loading}
            onClick={onRefresh}
          >
            {isEnglish ? 'Refresh' : '刷新'}
          </Button>
          <form
            className="moodboard-suggestions-search"
            onSubmit={(event) => {
              event.preventDefault();
              onSearch();
            }}
          >
            <SearchField
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onClear={handleClearSearch}
              clearLabel={isEnglish ? 'Clear search' : '清除搜索'}
              placeholder={
                isEnglish ? 'Search suggested images' : '搜索推荐图片'
              }
              aria-label={
                isEnglish ? 'Search suggested images' : '搜索推荐图片'
              }
            />
          </form>
        </div>
      </header>
      {loading && images.length === 0 ? (
        <div className="moodboard-suggestions-empty" aria-busy="true">
          <LoaderCircle className="creator-spin-icon" aria-hidden="true" />
          <span>
            {isEnglish ? 'Finding visual matches…' : '正在寻找视觉匹配素材…'}
          </span>
        </div>
      ) : error && images.length === 0 ? (
        <div className="moodboard-suggestions-empty" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{error}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            leadingIcon={<RefreshCw />}
            onClick={onRefresh}
          >
            {isEnglish ? 'Retry' : '重新加载'}
          </Button>
        </div>
      ) : images.length > 0 ? (
        <VisualMasonry
          className="moodboard-suggestions-grid"
          aria-label={isEnglish ? 'Suggested images' : '推荐图片'}
        >
          {images.map((image) => {
            const isAdding = busy === `source:${image.id}`;
            return (
              <button
                key={`${image.kind}:${image.id}`}
                type="button"
                disabled={Boolean(busy)}
                aria-busy={isAdding || undefined}
                aria-label={
                  isEnglish ? `Add ${image.title}` : `添加 ${image.title}`
                }
                onClick={() => onAdd(image)}
              >
                <img
                  src={image.imageUrl}
                  alt={image.title}
                  loading="lazy"
                  decoding="async"
                />
                <span aria-hidden="true">
                  {isAdding ? (
                    <LoaderCircle className="creator-spin-icon" />
                  ) : (
                    <Plus />
                  )}
                </span>
              </button>
            );
          })}
        </VisualMasonry>
      ) : (
        <div className="moodboard-suggestions-empty">
          <span>
            {isEnglish
              ? 'No matching suggestions. Try a broader visual keyword.'
              : '暂无匹配素材，可以尝试更宽泛的视觉关键词。'}
          </span>
          {hasQuery ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleClearSearch}
            >
              {isEnglish ? 'Clear search' : '清除搜索'}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
