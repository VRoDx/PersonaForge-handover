import { useEffect, useRef, type ReactNode } from 'react';
import { Viewport } from '../three/viewport';

/** Mounts a three.js Viewport into a div and hands the instance to `onReady` (and null on teardown). */
export function ViewportHost({ onReady, children }: { onReady: (vp: Viewport | null) => void; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onReady);
  cb.current = onReady;
  useEffect(() => {
    if (!ref.current) return;
    let vp: Viewport;
    try { vp = new Viewport(ref.current); } catch (e) {
      ref.current.textContent = `WebGL is unavailable: ${e instanceof Error ? e.message : String(e)}`;
      return;
    }
    (window as unknown as { __vp?: Viewport }).__vp = vp;
    cb.current(vp);
    return () => { cb.current(null); vp.dispose(); };
  }, []);
  return <div className="vp" ref={ref} data-testid="viewport">{children}</div>;
}
