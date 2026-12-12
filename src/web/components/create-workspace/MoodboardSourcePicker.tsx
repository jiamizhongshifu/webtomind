import { AlertCircle, Images, LoaderCircle, RefreshCw, Search } from 'lucide-react';
import type { DiscoveryImage } from '@/services/create-workspace-v2-api';
import { Button, Dialog, SearchField } from '@/shared/ui';

interface MoodboardSourcePickerProps {
  open: boolean;
  images: DiscoveryImage[];
  query: string;
  isEnglish: boolean;
  loading: boolean;
  error?: string;
  busyImageId?: string;
  personalOnly?: boolean;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onRetry?: () => void;
  onSelect: (image: DiscoveryImage) => void;
  onClose: () => void;
}

export function MoodboardSourcePicker({
  open,
  images,
  query,
  isEnglish,
  loading,
  error = '',
  busyImageId = '',
  personalOnly = false,
  onQueryChange,
  onSearch,
  onRetry,
  onSelect,
  onClose
}: MoodboardSourcePickerProps) {
  const visibleImages = personalOnly
    ? images.filter((image) => image.kind === 'gallery')
    : images;
  const hasQuery = Boolean(query.trim());

  const handleClearSearch = () => {
    onQueryChange('');
    onRetry?.();
  };

  return (
    <Dialog
      open={open}
      title={
        personalOnly
          ? isEnglish
            ? 'Choose from your assets'
            : '选择我的图片资产'
          : isEnglish
            ? 'Add visual references'
            : '添加视觉参考'
      }
      description={
        personalOnly
          ? isEnglish
            ? 'Choose an image from your own generation history. It will become the first reference in this moodboard.'
            : '从自己的生成记录中选择图片，它会成为这个情绪板的第一张参考图。'
          : isEnglish
            ? 'Search your own generations and the published prompt library. Selecting an image adds it to this moodboard.'
            : '搜索自己的生成记录和已发布的 Prompt 案例；选择图片后会直接加入当前情绪板。'
      }
      closeLabel={isEnglish ? 'Close source picker' : '关闭素材选择器'}
      className="moodboard-source-dialog"
      closeDisabled={Boolean(busyImageId)}
      onClose={onClose}
    >
      <form
        className="moodboard-source-toolbar"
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
            isEnglish
              ? 'Search your images'
              : personalOnly
                ? '搜索我的图片'
                : '搜索提示词、主体或视觉风格'
          }
          aria-label={isEnglish ? 'Search visual sources' : '搜索视觉素材'}
        />
        <Button
          type="submit"
          variant="secondary"
          leadingIcon={<Search />}
          disabled={loading}
        >
          {loading
            ? isEnglish
              ? 'Searching…'
              : '搜索中…'
            : isEnglish
              ? 'Search'
              : '搜索'}
        </Button>
      </form>
      {loading && visibleImages.length === 0 ? (
        <div className="moodboard-source-empty" aria-busy="true">
          <LoaderCircle className="creator-spin-icon" aria-hidden="true" />
          <span>{isEnglish ? 'Loading your images…' : '正在加载图片资产…'}</span>
        </div>
      ) : error && visibleImages.length === 0 ? (
        <div className="moodboard-source-empty" role="alert">
          <AlertCircle aria-hidden="true" />
          <strong>
            {isEnglish ? 'Could not load images' : '图片素材加载失败'}
          </strong>
          <span>{error}</span>
          {onRetry ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              leadingIcon={<RefreshCw />}
              onClick={onRetry}
            >
              {isEnglish ? 'Try again' : '重新加载'}
            </Button>
          ) : null}
        </div>
      ) : visibleImages.length > 0 ? (
        <div className="moodboard-source-grid">
          {visibleImages.map((image) => {
            const isAdding = busyImageId === image.id;
            return (
              <button
                key={`${image.kind}:${image.id}`}
                type="button"
                className="moodboard-source-card"
                disabled={Boolean(busyImageId)}
                aria-busy={isAdding || undefined}
                aria-label={
                  isEnglish ? `Choose ${image.title}` : `选择 ${image.title}`
                }
                onClick={() => onSelect(image)}
              >
                <img
                  src={image.imageUrl}
                  alt={image.title}
                  loading="lazy"
                  decoding="async"
                />
                {isAdding ? (
                  <span className="moodboard-source-card-busy" aria-hidden="true">
                    <LoaderCircle className="creator-spin-icon" />
                  </span>
                ) : null}
                <span>
                  <em>
                    {image.kind === 'prompt_case'
                      ? 'Prompt'
                      : isEnglish
                        ? 'Your gallery'
                        : '我的图库'}
                  </em>
                  <strong>{image.title}</strong>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="moodboard-source-empty">
          <Images />
          <strong>{isEnglish ? 'No matching images' : '没有匹配的图片'}</strong>
          <span>
            {hasQuery
              ? isEnglish
                ? 'Clear the search filter or try a broader visual keyword.'
                : '可以清除当前搜索词，或尝试更宽泛的关键词。'
              : isEnglish
                ? 'Try a broader keyword or upload a local reference instead.'
                : '可以尝试更宽泛的关键词，或直接上传本地参考图。'}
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
    </Dialog>
  );
}
