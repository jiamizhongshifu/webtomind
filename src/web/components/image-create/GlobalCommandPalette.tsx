import { ControlGlass } from '@/web/components/create-workspace/ControlGlass';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOverlayBehavior } from '@/shared/ui/useOverlayBehavior';

const GlobalCommandPaletteDialog = lazy(() =>
  import('./GlobalCommandPaletteDialog').then((module) => ({
    default: module.GlobalCommandPaletteDialog
  }))
);

interface GlobalCommandPaletteProps {
  localePrefix: '' | '/zh-CN' | '/en-US';
}

export function GlobalCommandPalette({
  localePrefix
}: GlobalCommandPaletteProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const panelRef = useOverlayBehavior<HTMLDivElement>({ open, onClose: close });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.isComposing &&
        !event.defaultPrevented &&
        !event.repeat &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        if (!open && document.querySelector('[aria-modal="true"]')) return;
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      navigate(href);
    },
    [navigate]
  );

  return (
    <div className="global-command-palette" data-open={open ? 'true' : 'false'}>
      <button
        className="command-trigger studio-choice"
        data-glass-host=""
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Meta+k Control+k"
        aria-label={localePrefix === '/en-US' ? 'Search commands' : '搜索指令'}
        onClick={() => setOpen(true)}
      >
        <ControlGlass />
        <Search size={16} aria-hidden="true" />
        <span>{localePrefix === '/en-US' ? 'Commands' : '搜索指令'}</span>
        <kbd aria-hidden="true">
          {typeof navigator !== 'undefined' &&
          /Mac|iPhone|iPad/.test(navigator.platform)
            ? '⌘ K'
            : 'Ctrl K'}
        </kbd>
      </button>
      {open
        ? createPortal(
            <div
              className="global-command-palette-backdrop"
              onClick={() => setOpen(false)}
            >
              <div
                ref={panelRef}
                tabIndex={-1}
                className="global-command-palette-panel"
                onClick={(event) => event.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label={
                  localePrefix === '/en-US' ? 'Command menu' : '命令面板'
                }
              >
                <Suspense
                  fallback={
                    <div className="command-help" role="status">
                      {localePrefix === '/en-US' ? 'Loading…' : '正在加载…'}
                    </div>
                  }
                >
                  <GlobalCommandPaletteDialog
                    localePrefix={localePrefix}
                    onClose={close}
                    onNavigate={go}
                  />
                </Suspense>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
