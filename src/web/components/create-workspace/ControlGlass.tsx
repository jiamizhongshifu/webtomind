import { lazy, Suspense } from 'react';
import './control-glass.css';

const GlassLayer = lazy(() => import('@/components/liquid-glass/glass-layer'));

export function ControlGlass({ clear = false }: { clear?: boolean }) {
  if (typeof WebGL2RenderingContext === 'undefined') return null;
  return (
    <Suspense fallback={null}>
      <GlassLayer material={clear ? 'clear' : 'tinted'} pull={false} />
    </Suspense>
  );
}
