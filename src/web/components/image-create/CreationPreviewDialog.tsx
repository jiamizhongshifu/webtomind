import { useRef, type ReactNode, type TouchEvent } from 'react';
import { X } from 'lucide-react';
import { Button, useOverlayBehavior } from '@/shared/ui';
import { cn } from '@/lib/utils';

interface CreationPreviewDialogProps {
  title: ReactNode;
  positionLabel?: string;
  ariaLabel: string;
  closeLabel: string;
  closeDisabled?: boolean;
  actions?: ReactNode;
  favoriteAction?: ReactNode;
  media: ReactNode;
  details: ReactNode;
  className?: string;
  onSwipePrevious?: () => void;
  onSwipeNext?: () => void;
  onClose: () => void;
}

const SWIPE_THRESHOLD_PX = 56;
const SWIPE_IGNORE_SELECTOR =
  'pre, input, textarea, select, [data-no-swipe="true"], .creator-preview-recipe-row';

/**
 * 图像和视频共用的创作结果预览框架。
 *
 * 只负责弹窗 chrome、焦点/滚动行为、触摸手势和双栏布局；媒体渲染与业务动作由调用方注入。
 */
export function CreationPreviewDialog({
  title,
  positionLabel,
  ariaLabel,
  closeLabel,
  closeDisabled = false,
  actions,
  favoriteAction,
  media,
  details,
  className,
  onSwipePrevious,
  onSwipeNext,
  onClose
}: CreationPreviewDialogProps) {
  const previewModalRef = useOverlayBehavior<HTMLElement>({
    open: true,
    closeDisabled,
    onClose
  });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleClose = () => {
    if (closeDisabled) return;
    onClose();
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (
      (!onSwipePrevious && !onSwipeNext) ||
      event.touches.length !== 1 ||
      (event.target instanceof Element &&
        event.target.closest(SWIPE_IGNORE_SELECTOR))
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (
      Math.abs(deltaX) < SWIPE_THRESHOLD_PX ||
      Math.abs(deltaX) <= Math.abs(deltaY) * 1.4
    ) {
      return;
    }
    if (deltaX > 0) {
      onSwipePrevious?.();
    } else {
      onSwipeNext?.();
    }
  };

  return (
    <div
      className="creator-preview-backdrop"
      role="presentation"
      onMouseDown={handleClose}
    >
      <section
        ref={previewModalRef}
        className={cn(
          'creator-preview creator-history-preview-modal',
          className
        )}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="creator-preview-head">
          <span className="creator-preview-title-group">
            <span>{title}</span>
            {positionLabel ? (
              <small
                className="creator-preview-position"
                aria-live="polite"
                aria-atomic="true"
              >
                {positionLabel}
              </small>
            ) : null}
          </span>
          <div className="creator-preview-head-actions">
            {actions}
            {favoriteAction}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="creator-preview-close-button"
              aria-label={closeLabel}
              disabled={closeDisabled}
              onClick={handleClose}
            >
              <X data-icon="inline-start" />
            </Button>
          </div>
        </header>
        <div
          className="creator-preview-body"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {media}
          {details}
        </div>
      </section>
    </div>
  );
}
