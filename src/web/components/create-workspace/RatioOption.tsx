import { Check, Sparkles } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { ControlGlass } from './ControlGlass';

function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
  const grid = event.currentTarget.parentElement;
  if (!grid || event.altKey || event.ctrlKey || event.metaKey) return;
  const buttons = Array.from(grid.querySelectorAll('button'));
  const current = buttons.indexOf(event.currentTarget);
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const destinations: Record<string, number> = {
    ArrowLeft: current - 1,
    ArrowRight: current + 1,
    ArrowUp: current - columns,
    ArrowDown: current + columns,
    Home: 0,
    End: buttons.length - 1
  };
  if (typeof destinations[event.key] !== 'number') return;
  event.preventDefault();
  buttons[destinations[event.key]]?.focus();
}

export function RatioOption({
  value,
  label,
  selected,
  onSelect
}: {
  value: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const [w, h] = value.split(':').map(Number);
  const scale = 28 / Math.max(w, h);
  return (
    <button
      type="button"
      onClick={onSelect}
      onKeyDown={moveFocus}
      aria-pressed={selected}
      data-active={selected}
      data-initial-focus={selected || undefined}
      data-glass-host={selected ? '' : undefined}
    >
      {selected && <ControlGlass />}
      {selected && (
        <Check className="ratio-check" size={14} aria-hidden="true" />
      )}
      {w > 0 && h > 0 ? (
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
          <rect
            x={16 - (w * scale) / 2}
            y={16 - (h * scale) / 2}
            width={w * scale}
            height={h * scale}
            rx="2"
            fill="currentColor"
            fillOpacity=".08"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      ) : (
        <Sparkles size={23} aria-hidden="true" />
      )}
      {label}
    </button>
  );
}
