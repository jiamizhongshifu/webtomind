import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactPlayer from 'react-player';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  PencilLine,
  RefreshCw
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';
import { formatDateTime } from '@/shared/dates';
import type { VisualVideoGenerationItem } from '@/services/agent-api';
import { ControlGlass } from '../create-workspace/ControlGlass';
import { CreationFavoriteButton } from './CreationFavoriteButton';
import { CreationPreviewDialog } from './CreationPreviewDialog';

function formatVideoBytes(value: number | null | undefined): string {
  if (!value || value <= 0) return '-';
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function getVideoFileExtension(value: string | null | undefined): string {
  if (!value) return 'mp4';
  try {
    const pathname = new URL(value).pathname;
    const match = pathname.match(/\.([a-z0-9]+)$/i);
    return match?.[1]?.toLowerCase() || 'mp4';
  } catch {
    const match = value.match(/\.([a-z0-9]+)(?:\?|#|$)/i);
    return match?.[1]?.toLowerCase() || 'mp4';
  }
}

export function VideoHistoryPreviewDialog({
  item,
  dateLocale,
  onReuse,
  onFavorite,
  favoriteLoading = false,
  canNavigate = false,
  currentIndex,
  totalCount,
  onPrevious,
  onNext,
  onClose
}: {
  item: VisualVideoGenerationItem;
  dateLocale: string;
  onReuse?: () => void;
  onFavorite?: () => void;
  favoriteLoading?: boolean;
  canNavigate?: boolean;
  currentIndex?: number;
  totalCount?: number;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
}) {
  const { i18n } = useTranslation();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle'
  );
  const [videoError, setVideoError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const copyTimerRef = useRef<number | null>(null);
  const isZh = i18n.language?.startsWith('zh');
  const copy = useMemo(
    () =>
      isZh
        ? {
            title: '视频详情',
            close: '关闭',
            prompt: '提示词',
            copyPrompt: '复制 Prompt',
            copied: '已复制',
            copyFailed: '复制失败',
            placeholder: '暂无提示词',
            model: '模型',
            time: '时间',
            ratio: '比例',
            duration: '时长',
            size: '文件',
            format: '格式',
            open: '新窗打开',
            download: '下载视频',
            reuse: '重新编辑',
            favorite: '加入收藏',
            unfavorite: '取消收藏',
            previous: '上一个视频',
            next: '下一个视频',
            videoLoadFailed: '视频暂时无法播放，可能是网络波动或链接已过期。',
            videoMissing: '当前记录没有可播放的视频地址。',
            retry: '重新加载'
          }
        : {
            title: 'Video detail',
            close: 'Close',
            prompt: 'Prompt',
            copyPrompt: 'Copy prompt',
            copied: 'Copied',
            copyFailed: 'Copy failed',
            placeholder: 'No prompt',
            model: 'Model',
            time: 'Time',
            ratio: 'Ratio',
            duration: 'Duration',
            size: 'File',
            format: 'Format',
            open: 'Open tab',
            download: 'Download video',
            reuse: 'Re-edit',
            favorite: 'Add to favorites',
            unfavorite: 'Remove favorite',
            previous: 'Previous video',
            next: 'Next video',
            videoLoadFailed:
              'Could not load this video. Check your connection or try again.',
            videoMissing: 'No playable video URL is available for this record.',
            retry: 'Reload'
          },
    [isZh]
  );
  const prompt = item.prompt?.trim() || '';
  const createdAt = item.createdAt
    ? formatDateTime(item.createdAt, dateLocale)
    : '-';
  const duration = item.duration ? `${item.duration}s` : '-';
  const extension = getVideoFileExtension(item.videoUrl);
  const hasVideoUrl = Boolean(item.videoUrl?.trim());
  const positionLabel =
    canNavigate &&
    typeof currentIndex === 'number' &&
    currentIndex >= 0 &&
    typeof totalCount === 'number' &&
    totalCount > 1
      ? `${currentIndex + 1} / ${totalCount}`
      : undefined;

  useEffect(() => {
    setCopyState('idle');
    setVideoError(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [item.generationId, item.videoUrl]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useHotkeys(
    'arrowleft,arrowright',
    (event) => {
      if (event.key === 'ArrowLeft') onPrevious?.();
      else onNext?.();
    },
    { enabled: canNavigate },
    [onNext, onPrevious]
  );

  const handleCopyPrompt = useCallback(async () => {
    if (!prompt) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(prompt);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle');
      copyTimerRef.current = null;
    }, 1800);
  }, [prompt]);

  const handleOpenVideo = useCallback(() => {
    if (!hasVideoUrl) return;
    window.open(item.videoUrl, '_blank', 'noopener,noreferrer');
  }, [hasVideoUrl, item.videoUrl]);

  const handleDownloadVideo = useCallback(() => {
    if (!hasVideoUrl) return;
    const link = document.createElement('a');
    link.href = item.videoUrl;
    link.download = `webtomind-video-${item.generationId || 'clip'}.${extension}`;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [extension, hasVideoUrl, item.generationId, item.videoUrl]);

  const handleRetryVideo = useCallback(() => {
    setVideoError(false);
    setRetryNonce((value) => value + 1);
  }, []);

  const actions = (
    <div className="creator-preview-actions creator-preview-head-action-row">
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="creator-preview-detail-link"
        disabled={!hasVideoUrl}
        onClick={handleOpenVideo}
      >
        <ExternalLink data-icon="inline-start" />
        <span>{copy.open}</span>
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="creator-preview-download"
        disabled={!hasVideoUrl}
        onClick={handleDownloadVideo}
      >
        <Download data-icon="inline-start" />
        <span>{copy.download}</span>
      </Button>
      {onReuse ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="creator-preview-reedit"
          underlay={<ControlGlass />}
          onClick={onReuse}
        >
          <PencilLine data-icon="inline-start" />
          <span>{copy.reuse}</span>
        </Button>
      ) : null}
    </div>
  );

  return (
    <CreationPreviewDialog
      title={copy.title}
      positionLabel={positionLabel}
      ariaLabel={copy.title}
      closeLabel={copy.close}
      className="create-video-preview-modal"
      actions={actions}
      favoriteAction={
        onFavorite ? (
          <CreationFavoriteButton
            favorite={Boolean(item.isFavorite)}
            loading={favoriteLoading}
            favoriteLabel={copy.favorite}
            unfavoriteLabel={copy.unfavorite}
            onClick={onFavorite}
          />
        ) : undefined
      }
      onSwipePrevious={canNavigate ? onPrevious : undefined}
      onSwipeNext={canNavigate ? onNext : undefined}
      onClose={onClose}
      media={
        <div className="creator-preview-image create-video-preview-player">
          {canNavigate && onPrevious && onNext && (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="creator-preview-nav prev"
                aria-label={copy.previous}
                onClick={(event) => {
                  event.stopPropagation();
                  onPrevious();
                }}
              >
                <ChevronLeft data-icon="inline-start" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="creator-preview-nav next"
                aria-label={copy.next}
                onClick={(event) => {
                  event.stopPropagation();
                  onNext();
                }}
              >
                <ChevronRight data-icon="inline-start" />
              </Button>
            </>
          )}
          {!hasVideoUrl || videoError ? (
            <div className="creator-preview-media-error" role="alert">
              <AlertCircle size={22} aria-hidden="true" />
              <p>{hasVideoUrl ? copy.videoLoadFailed : copy.videoMissing}</p>
              {hasVideoUrl ? (
                <div className="creator-preview-media-error-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleRetryVideo}
                  >
                    <RefreshCw data-icon="inline-start" />
                    <span>{copy.retry}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleOpenVideo}
                  >
                    <ExternalLink data-icon="inline-start" />
                    <span>{copy.open}</span>
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <ReactPlayer
              key={`${item.generationId || item.videoUrl}-${retryNonce}`}
              className="creator-video-player"
              src={item.videoUrl}
              light={item.posterUrl}
              controls
              playsInline
              width="100%"
              height="100%"
              onError={() => setVideoError(true)}
            />
          )}
        </div>
      }
      details={
        <aside className="creator-preview-side">
          <div className="creator-preview-prompt">
            <div className="creator-preview-prompt-head">
              <span>{copy.prompt}</span>
              {prompt ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopyPrompt}
                >
                  {copyState === 'copied' ? (
                    <Check data-icon="inline-start" />
                  ) : (
                    <Copy data-icon="inline-start" />
                  )}
                  {copyState === 'copied'
                    ? copy.copied
                    : copyState === 'failed'
                      ? copy.copyFailed
                      : copy.copyPrompt}
                </Button>
              ) : null}
            </div>
            <pre>{prompt || copy.placeholder}</pre>
          </div>

          <dl className="creator-preview-meta">
            <div>
              <dt>{copy.model}</dt>
              <dd>{item.modelLabel || item.model || '-'}</dd>
            </div>
            <div>
              <dt>{copy.time}</dt>
              <dd>{createdAt}</dd>
            </div>
            <div>
              <dt>{copy.ratio}</dt>
              <dd>{item.aspectRatio || '-'}</dd>
            </div>
            <div>
              <dt>{copy.duration}</dt>
              <dd>{duration}</dd>
            </div>
            <div>
              <dt>{copy.size}</dt>
              <dd>{formatVideoBytes(item.byteSize)}</dd>
            </div>
            <div>
              <dt>{copy.format}</dt>
              <dd>{extension}</dd>
            </div>
          </dl>
        </aside>
      }
    />
  );
}
