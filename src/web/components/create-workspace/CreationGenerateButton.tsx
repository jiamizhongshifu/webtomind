import { ControlGlass } from '@/web/components/create-workspace/ControlGlass';
import { TextTooltip } from '@/shared/ui/TooltipPrimitives';
import type { ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import './CreationGenerateButton.css';

interface CreationGenerateButtonProps {
  label: string;
  shortcutHint?: string;
  ariaLabel: string;
  busy?: boolean;
  disabled?: boolean;
  /**
   * 按钮左侧显示本次预计消耗的总积分。
   * 整颗按钮仍是一个可点击动作；积分信息由 ariaLabel 承载。
   */
  creditEstimate?: ReactNode;
  className?: string;
  surfaceClassName?: string;
  onClick: () => void;
}

function GenerateSparkleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none">
      <path
        d="M7.45284 2.71266C7.8276 1.76244 9.1724 1.76245 9.54716 2.71267L10.7085 5.65732C10.8229 5.94743 11.0526 6.17707 11.3427 6.29148L14.2873 7.45284C15.2376 7.8276 15.2376 9.1724 14.2873 9.54716L11.3427 10.7085C11.0526 10.8229 10.8229 11.0526 10.7085 11.3427L9.54716 14.2873C9.1724 15.2376 7.8276 15.2376 7.45284 14.2873L6.29148 11.3427C6.17707 11.0526 5.94743 10.8229 5.65732 10.7085L2.71266 9.54716C1.76244 9.1724 1.76245 7.8276 2.71267 7.45284L5.65732 6.29148C5.94743 6.17707 6.17707 5.94743 6.29148 5.65732L7.45284 2.71266Z"
        fill="currentColor"
      />
      <path
        d="M16.9245 13.3916C17.1305 12.8695 17.8695 12.8695 18.0755 13.3916L18.9761 15.6753C19.039 15.8348 19.1652 15.961 19.3247 16.0239L21.6084 16.9245C22.1305 17.1305 22.1305 17.8695 21.6084 18.0755L19.3247 18.9761C19.1652 19.039 19.039 19.1652 18.9761 19.3247L18.0755 21.6084C17.8695 22.1305 17.1305 22.1305 16.9245 21.6084L16.0239 19.3247C15.961 19.1652 15.8348 19.039 15.6753 18.9761L13.3916 18.0755C12.8695 17.8695 12.8695 17.1305 13.3916 16.9245L15.6753 16.0239C15.8348 15.961 15.961 15.8348 16.0239 15.6753L16.9245 13.3916Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function CreationGenerateButton({
  label,
  ariaLabel,
  shortcutHint,
  busy = false,
  disabled = false,
  creditEstimate,
  className = '',
  surfaceClassName = '',
  onClick
}: CreationGenerateButtonProps) {
  return (
    <TextTooltip text={!disabled && shortcutHint ? shortcutHint : label}>
      <button
        type="button"
        data-glass-host=""
        className={`studio-action creation-generate-button${creditEstimate ? ' has-estimate' : ''} ${className}`.trim()}
        disabled={disabled}
        aria-busy={busy}
        aria-keyshortcuts={shortcutHint ? 'Enter' : undefined}
        aria-label={ariaLabel}
        onClick={onClick}
      >
        <ControlGlass />
        {creditEstimate ? (
          <span
            className="creation-generate-button-estimate"
            aria-hidden="true"
          >
            {creditEstimate}
          </span>
        ) : null}
        <span
          className={`creation-generate-button-surface ${surfaceClassName}`.trim()}
          aria-hidden="true"
        >
          {busy ? (
            <LoaderCircle className="creator-spin-icon" />
          ) : (
            <GenerateSparkleIcon />
          )}
          <span className="creation-generate-button-label">{label}</span>
        </span>
      </button>
    </TextTooltip>
  );
}
