import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import '../styles/prompt-quick-copy.css';

export interface QuickCopyPromptCardItem {
  id: string;
  title: string;
  model?: string;
  prompt: string;
}

interface PromptQuickCopyStripProps {
  heading: string;
  items: QuickCopyPromptCardItem[];
  isZh: boolean;
  className?: string;
}

async function copyPromptToClipboard(value: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below for non-secure local preview contexts.
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function PromptQuickCopyStrip({
  heading,
  items,
  isZh,
  className = ''
}: PromptQuickCopyStripProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = useCallback(async (item: QuickCopyPromptCardItem) => {
    const ok = await copyPromptToClipboard(item.prompt);
    if (!ok) return;
    setCopiedId(item.id);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopiedId((current) => (current === item.id ? null : current));
    }, 2000);
  }, []);

  if (items.length === 0) return null;

  return (
    <section
      className={`prompt-quick-copy ${className}`.trim()}
      aria-label={heading}
      data-testid="prompt-quick-copy-strip"
    >
      <div className="prompt-quick-copy__header">
        <h2>{heading}</h2>
        <span className="prompt-quick-copy__count">
          {isZh
            ? `${items.length} 条 · 免登录一键复制`
            : `${items.length} templates · No login required`}
        </span>
      </div>
      <div className="prompt-quick-copy__grid">
        {items.map((item) => {
          const isCopied = copiedId === item.id;
          return (
            <article key={item.id} className="prompt-quick-copy__card">
              <div className="prompt-quick-copy__card-head">
                <div className="prompt-quick-copy__meta">
                  <h3>{item.title}</h3>
                  {item.model ? (
                    <span className="prompt-quick-copy__model">
                      {item.model}
                    </span>
                  ) : null}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={isCopied ? 'secondary' : 'outline'}
                  className="prompt-quick-copy__btn"
                  leadingIcon={
                    isCopied ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )
                  }
                  onClick={() => void handleCopy(item)}
                  aria-label={
                    isZh ? `复制 ${item.title}` : `Copy ${item.title}`
                  }
                >
                  {isCopied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}
                </Button>
              </div>
              <p className="prompt-quick-copy__text">{item.prompt}</p>
            </article>
          );
        })}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {copiedId
          ? isZh
            ? '提示词已复制到剪贴板'
            : 'Prompt copied to clipboard'
          : ''}
      </span>
    </section>
  );
}
