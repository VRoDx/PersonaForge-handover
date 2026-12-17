import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './ui';

type Kind = 'success' | 'error' | 'info';
interface Toast { id: number; kind: Kind; message: string; ms: number }
interface Api { success: (m: string) => void; error: (m: string) => void; info: (m: string) => void }

const Ctx = createContext<Api>({ success: () => {}, error: () => {}, info: () => {} });
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback((kind: Kind, message: string) => {
    const id = ++seq.current;
    const ms = kind === 'error' ? 7000 : 4500;
    setItems((xs) => [...xs.slice(-3), { id, kind, message, ms }]);
    setTimeout(() => dismiss(id), ms);
  }, [dismiss]);
  const api = useMemo<Api>(() => ({ success: (m) => push('success', m), error: (m) => push('error', m), info: (m) => push('info', m) }), [push]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite" data-testid="toasts">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} style={{ ['--toast-ms' as string]: `${t.ms}ms` }}>
            <Icon name={t.kind === 'success' ? 'success' : t.kind === 'error' ? 'alert' : 'info'} />
            <span className="msg">{t.message}</span>
            <button type="button" className="icon-btn ghost small" aria-label="Dismiss" onClick={() => dismiss(t.id)}><Icon name="close" /></button>
            <span className="bar" />
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
